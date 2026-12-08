use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager};

// 阶段二 Rust 数据核心。crate 是纯数据层（不依赖 Tauri），
// 这一层只做 JSON 编解码与错误转字符串，command 签名保持薄。
use flux_mind_core::plaintext::{mind_elixir_to_plaintext, plaintext_to_mind_elixir};
use flux_mind_core::MindElixirData;

/// 最近文件最多保留多少条。
const RECENT_MAX: usize = 10;

/// 本应用自己的导图扩展名，外加从别的思维导图工具导入时常见的两种。
const MAP_EXTENSIONS: [&str; 3] = ["fmm", "json", "mind"];

/// 最近文件列表的落盘位置：%APPDATA%\com.kizemo.fluxmindmap\recent.json
fn recent_store_path(app: &AppHandle) -> PathBuf {
    let dir = app
        .path()
        .app_config_dir()
        .unwrap_or_else(|_| PathBuf::from("."));
    let _ = fs::create_dir_all(&dir);
    dir.join("recent.json")
}

fn read_recent_file(app: &AppHandle) -> Vec<String> {
    let path = recent_store_path(app);
    fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Vec<String>>(&raw).ok())
        .unwrap_or_default()
}

/// 读一个文本文件（打开导图用）。路径来自用户在系统对话框里选定的位置，
/// 所以不经过 tauri-plugin-fs 的作用域限制，直接用标准库。
#[tauri::command]
fn read_text_file(path: String) -> Result<String, String> {
    fs::read_to_string(&path).map_err(|e| format!("读取失败：{e}"))
}

/// 写一个文本文件（保存导图 / 导出 Markdown 用）。
#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| format!("写入失败：{e}"))
}

// ---------------------------------------------------------------------------
// base64：导出 PNG/SVG 要往磁盘写二进制，图片拖入要把文件读成 data URL。
// 故意不引 base64 crate——本机拉 crate 有不确定性，这段算法小而且完全可测。
// ---------------------------------------------------------------------------

const B64_ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

fn base64_encode(input: &[u8]) -> String {
    let mut out = String::with_capacity((input.len() + 2) / 3 * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = *chunk.get(1).unwrap_or(&0) as u32;
        let b2 = *chunk.get(2).unwrap_or(&0) as u32;
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(B64_ALPHABET[(triple >> 18) as usize & 0x3f] as char);
        out.push(B64_ALPHABET[(triple >> 12) as usize & 0x3f] as char);
        if chunk.len() > 1 {
            out.push(B64_ALPHABET[(triple >> 6) as usize & 0x3f] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(B64_ALPHABET[triple as usize & 0x3f] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn base64_decode(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity(input.len() / 4 * 3);
    let mut accumulator: u32 = 0;
    let mut bits: u32 = 0;

    for byte in input.bytes() {
        let value = match byte {
            b'A'..=b'Z' => byte - b'A',
            b'a'..=b'z' => byte - b'a' + 26,
            b'0'..=b'9' => byte - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            // 换行、空格、填充符都是合法输入，直接忽略。
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err(format!("非法的 base64 字符：{}", byte as char)),
        } as u32;

        accumulator = (accumulator << 6) | value;
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push((accumulator >> bits) as u8);
            accumulator &= (1 << bits) - 1;
        }
    }
    Ok(out)
}

/// 写二进制文件（导出 PNG/SVG 用）。内容以 base64 传进来，避免 JS 侧数字数组的巨大开销。
#[tauri::command]
fn write_binary_file(path: String, data_base64: String) -> Result<(), String> {
    let raw = base64_decode(&data_base64)?;
    fs::write(&path, raw).map_err(|e| format!("写入失败：{e}"))
}

/// 读二进制文件并返回 base64（图片拖入用）。
#[tauri::command]
fn read_binary_base64(path: String) -> Result<String, String> {
    let raw = fs::read(&path).map_err(|e| format!("读取失败：{e}"))?;
    Ok(base64_encode(&raw))
}

// ---------------------------------------------------------------------------
// 文件关联：双击 .fmm 启动时，路径在 argv 里。setup 阶段先存下来，前端启动后取走。
// ---------------------------------------------------------------------------

fn startup_slot() -> &'static Mutex<Option<String>> {
    static SLOT: OnceLock<Mutex<Option<String>>> = OnceLock::new();
    SLOT.get_or_init(|| Mutex::new(None))
}

fn looks_like_map_file(path: &str) -> bool {
    let lower = path.to_ascii_lowercase();
    MAP_EXTENSIONS
        .iter()
        .any(|ext| lower.ends_with(&format!(".{ext}")))
}

/// argv 里可能混着 Chromium 的开关（--flag），只认第一个看起来像导图文件的非开关参数。
fn first_map_argument<I: IntoIterator<Item = String>>(args: I) -> Option<String> {
    args.into_iter()
        .find(|arg| !arg.starts_with('-') && looks_like_map_file(arg))
}

/// 取走启动参数里的导图路径。只交出去一次，避免前端重复打开。
#[tauri::command]
fn take_startup_file() -> Option<String> {
    startup_slot().lock().ok().and_then(|mut slot| slot.take())
}

/// 取最近文件列表。
#[tauri::command]
fn read_recent(app: AppHandle) -> Vec<String> {
    read_recent_file(&app)
}

/// 把一个路径推到最近文件列表最前面（去重、截断），返回更新后的完整列表。
#[tauri::command]
fn push_recent(app: AppHandle, path: String) -> Result<Vec<String>, String> {
    let mut list = read_recent_file(&app);
    list.retain(|p| p != &path);
    list.insert(0, path);
    list.truncate(RECENT_MAX);

    let store = recent_store_path(&app);
    let json = serde_json::to_string_pretty(&list).map_err(|e| e.to_string())?;
    fs::write(&store, json).map_err(|e| format!("写入最近文件失败：{e}"))?;
    Ok(list)
}

// ---------------------------------------------------------------------------
// 阶段二 Rust 数据核心的 Tauri command 入口。
//
// 绑定形态（docs\target-windows-app.md §5）：Rust 数据核心 ←→ Tauri command。
// crate 本身是纯数据层、不依赖 Tauri；这一层负责 JSON 编解码与错误转字符串，
// 前端只需要 invoke，不用碰 Rust 类型。
//
// 注意：前端目前**还没有**调用这两个 command（纯文本大纲导入/导出是 M7 的新功能），
// 这里先把通路打通并锁住编解码契约。
// ---------------------------------------------------------------------------

/// 纯文本大纲 → 导图数据。返回 JSON 字符串（形状 = `map.getData()`），
/// 前端拿到后可以直接 `map.refresh(JSON.parse(json))`。
#[tauri::command]
fn fm_plaintext_to_map(text: String, root_name: String) -> Result<String, String> {
    let data = plaintext_to_mind_elixir(&text, &root_name).map_err(|e| e.to_string())?;
    serde_json::to_string(&data).map_err(|e| format!("序列化失败：{e}"))
}

/// 导图数据 → 纯文本大纲。输入是 `map.getData()` 的形状（`nodeData` + `arrows`）。
#[tauri::command]
fn fm_map_to_plaintext(data: serde_json::Value) -> Result<String, String> {
    let parsed: MindElixirData =
        serde_json::from_value(data).map_err(|e| format!("解析失败：{e}"))?;
    Ok(mind_elixir_to_plaintext(&parsed))
}

/// 构建原生菜单。菜单项只负责把动作 id 抛给前端，具体的文件对话框与落盘在前端做。
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let new_item = MenuItem::with_id(app, "new", "新建", true, Some("CmdOrCtrl+N"))?;
    let open_item = MenuItem::with_id(app, "open", "打开…", true, Some("CmdOrCtrl+O"))?;
    let save_item = MenuItem::with_id(app, "save", "保存", true, Some("CmdOrCtrl+S"))?;
    let save_as_item = MenuItem::with_id(app, "save-as", "另存为…", true, Some("CmdOrCtrl+Shift+S"))?;

    let export_png = MenuItem::with_id(app, "export-png", "导出为 PNG…", true, None::<&str>)?;
    let export_svg = MenuItem::with_id(app, "export-svg", "导出为 SVG…", true, None::<&str>)?;
    let export_md = MenuItem::with_id(app, "export-md", "导出为 Markdown…", true, None::<&str>)?;
    let export_menu = Submenu::with_items(app, "导出", true, &[&export_png, &export_svg, &export_md])?;

    let sep1 = PredefinedMenuItem::separator(app)?;
    let recent_item = MenuItem::with_id(app, "recent", "最近文件", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出", true, Some("CmdOrCtrl+Q"))?;

    // 数组里混了 MenuItem 与 Submenu，必须显式擦成 &dyn IsMenuItem 才能放进同一组。
    let file_items: Vec<&dyn IsMenuItem<tauri::Wry>> = vec![
        &new_item,
        &open_item,
        &save_item,
        &save_as_item,
        &export_menu,
        &sep1,
        &recent_item,
        &sep2,
        &quit_item,
    ];
    let file_menu = Submenu::with_items(app, "文件", true, &file_items)?;

    let about_item = MenuItem::with_id(app, "about", "关于 FluxMindmap", true, None::<&str>)?;
    let help_menu = Submenu::with_items(app, "帮助", true, &[&about_item])?;

    Menu::with_items(app, &[&file_menu, &help_menu])
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            read_text_file,
            write_text_file,
            write_binary_file,
            read_binary_base64,
            take_startup_file,
            read_recent,
            push_recent,
            fm_plaintext_to_map,
            fm_map_to_plaintext
        ])
        .setup(|app| {
            // 文件关联：安装器把 .fmm 交给本程序时，路径出现在 argv 里。
            if let Ok(mut slot) = startup_slot().lock() {
                *slot = first_map_argument(std::env::args().skip(1));
            }

            let handle = app.handle().clone();
            let menu = build_menu(&handle)?;
            handle.set_menu(menu)?;
            Ok(())
        })
        .on_menu_event(|app, event| {
            let id = event.id().as_ref().to_string();
            if id == "quit" {
                let _ = app.exit(0);
                return;
            }
            let _ = app.emit("fm-menu", id);
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_roundtrip_ascii() {
        assert_eq!(base64_encode(b"hello"), "aGVsbG8=");
        assert_eq!(base64_decode("aGVsbG8=").unwrap(), b"hello");
    }

    #[test]
    fn base64_roundtrip_all_lengths() {
        for len in 0..64usize {
            let raw: Vec<u8> = (0..len).map(|i| (i * 7 + 13) as u8).collect();
            let encoded = base64_encode(&raw);
            assert_eq!(base64_decode(&encoded).unwrap(), raw, "len={len}");
        }
    }

    #[test]
    fn base64_rejects_garbage() {
        assert!(base64_decode("这不是 base64").is_err());
    }

    #[test]
    fn startup_argument_picks_first_map_file() {
        let args = vec![
            "--remote-debugging-port=9222".to_string(),
            "C:\\tmp\\a.fmm".to_string(),
            "C:\\tmp\\b.json".to_string(),
        ];
        assert_eq!(
            first_map_argument(args).as_deref(),
            Some("C:\\tmp\\a.fmm")
        );
    }

    #[test]
    fn startup_argument_ignores_non_map_files() {
        let args = vec!["C:\\tmp\\notes.txt".to_string()];
        assert!(first_map_argument(args).is_none());
    }

    #[test]
    fn rust_core_plaintext_round_trip_through_the_command_boundary() {
        let json = fm_plaintext_to_map("- Root\n  - Child\n".into(), "Root".into()).unwrap();
        let value: serde_json::Value = serde_json::from_str(&json).unwrap();
        // 前端拿到的必须是 map.getData() 的形状：nodeData 是单个根节点。
        assert!(value.get("nodeData").is_some());
        assert_eq!(value["nodeData"]["topic"], "Root");
        assert_eq!(value["nodeData"]["children"][0]["topic"], "Child");

        let text = fm_map_to_plaintext(value).unwrap();
        assert_eq!(text, "- Root\n  - Child\n");
    }

    #[test]
    fn rust_core_rejects_empty_plaintext() {
        assert!(fm_plaintext_to_map("   \n".into(), "Root".into()).is_err());
    }
}