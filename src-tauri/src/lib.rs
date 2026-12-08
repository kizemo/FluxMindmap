use std::fs;
use std::path::PathBuf;

use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager};

/// 最近文件最多保留多少条。
const RECENT_MAX: usize = 10;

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

/// 写一个文本文件（保存导图用）。
#[tauri::command]
fn write_text_file(path: String, content: String) -> Result<(), String> {
    fs::write(&path, content).map_err(|e| format!("写入失败：{e}"))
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

/// 构建原生菜单。菜单项只负责把动作 id 抛给前端，具体的文件对话框与落盘在前端做。
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let new_item = MenuItem::with_id(app, "new", "新建", true, Some("CmdOrCtrl+N"))?;
    let open_item = MenuItem::with_id(app, "open", "打开…", true, Some("CmdOrCtrl+O"))?;
    let save_item = MenuItem::with_id(app, "save", "保存", true, Some("CmdOrCtrl+S"))?;
    let save_as_item = MenuItem::with_id(app, "save-as", "另存为…", true, Some("CmdOrCtrl+Shift+S"))?;
    let sep1 = PredefinedMenuItem::separator(app)?;
    let recent_item = MenuItem::with_id(app, "recent", "最近文件", true, None::<&str>)?;
    let sep2 = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, "quit", "退出", true, Some("CmdOrCtrl+Q"))?;

    let file_menu = Submenu::with_items(
        app,
        "文件",
        true,
        &[
            &new_item,
            &open_item,
            &save_item,
            &save_as_item,
            &sep1,
            &recent_item,
            &sep2,
            &quit_item,
        ],
    )?;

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
            read_recent,
            push_recent
        ])
        .setup(|app| {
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
