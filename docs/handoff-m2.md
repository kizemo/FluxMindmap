# 交接文档 · FluxMindmap M2 收口

本文件自带全部背景 / 目标 / 进度 / 下一步，新会话**不需要**回翻派工书或历史会话。
交接用的那一句话 prompt 在回复正文里，本文件不重复它。

## 1. 背景与目标

- 用户要把 `F:\soft\02office\mind-elixir-core`（mind-elixir 6.0.3，MIT，零 runtime 依赖，**无 dist**）
  改造成 **Windows 桌面应用 FluxMindmap**，明确否定「在浏览器里做思维导图」的形态。
- 用户三条硬性要求：① 软件名 **FluxMindmap**；② 用 `F:\soft\00selfmade\FluxMindmap\logo.png` 做图标；
  ③ GitHub 仓库 `https://github.com/kizemo/FluxMindmap`。
- 权威技术方案与里程碑划分在 `F:\soft\00selfmade\FluxMindmap\docs\target-windows-app.md`：
  阶段一 = M1（Tauri 壳跑通）/ M2（文件读写 + 原生菜单 + 自动保存 + 最近文件）/ M3（导出 + 粘贴拖入 + 文件关联）/
  M4（打包、安装、签名前检查、真机验收）。**M4 结束 = 可交付的 v0.1。**
- M1 已收口（见 `docs\m1-acceptance.md`、`docs\handoff-m1.md`）。**M2 本轮收口。**

## 2. 项目坐标

- 仓库根：`F:\soft\00selfmade\FluxMindmap`（git 仓库，origin = `https://github.com/kizemo/FluxMindmap.git`，默认分支 `main`）
- 上游内核来源：`F:\soft\02office\mind-elixir-core`（只读参考，实际代码已 vendor 进本仓库 `vendor\mind-elixir\`）
- 交付 exe：`F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\fluxmindmap.exe`
  （3,502,592 B，2026-12-08 18:25:54，免安装双击即用，**交付版无调试端口**）
- M1 验收记录：`F:\soft\00selfmade\FluxMindmap\docs\m1-acceptance.md`
- M2 验收记录：`F:\soft\00selfmade\FluxMindmap\docs\m2-acceptance.md`
- 权威技术方案：`F:\soft\00selfmade\FluxMindmap\docs\target-windows-app.md`
- 内核解剖与人日估算：`F:\soft\00selfmade\FluxMindmap\docs\feasibility-rust-rewrite.md`

## 3. M2 当前状态（已验证）

M2 六项 CDP 验收 + M1 五项回归全部通过，证据在 `docs\m2-acceptance.md`，原始输出
`reports\m2-verify.jsonl`（6/6）与 `reports\m1-verify-rerun.jsonl`（5/5）。

| 项 | 判定 | 关键实测 |
|----|------|----------|
| 保存落盘 | PASS | 磁盘文件存在，根主题="FluxMindmap"，节点数=17 |
| 打开还原 | PASS | 界面根主题="M2 打开验证"，节点数=3 |
| 最近文件 | PASS | 条数=2，含打开项与保存项 |
| 脏标记 | PASS | 改字后 `dirty=true` |
| 自动保存 | PASS | 不手动保存，mtime 10:23:41.309Z → 10:24:00.116Z，文件主题已更新 |
| 快捷键 Ctrl+N | PASS | 根主题="新导图"，`dirty=true` |

原生菜单（Win32 `GetMenu` 探针，实测）：

```
文件 → 新建 Ctrl+N / 打开… Ctrl+O / 保存 Ctrl+S / 另存为… Ctrl+Shift+S / 最近文件 / 退出 Ctrl+Q
帮助 → 关于 FluxMindmap
```

### 本轮新增/改动（宿主侧，内核源码仍未动）

- `src-tauri\src\lib.rs`：4 个命令（`read_text_file` / `write_text_file` / `read_recent` / `push_recent`）、
  `build_menu()` 原生菜单、`on_menu_event` 把动作 id 以 `fm-menu` 事件发给前端。
  文件读写用标准库 `std::fs`，**没有**用 `tauri-plugin-fs`（原因见 §8 坑 5）。
- `src-tauri\Cargo.toml`：+ `tauri-plugin-dialog = "2"`。
- `src-tauri\capabilities\default.json`：+ `dialog:allow-open`、`dialog:allow-save`、
  `core:window:allow-set-title`、`core:event:default`。
- `package.json`：+ `@tauri-apps/api` 2.13.0、`@tauri-apps/plugin-dialog` 2.9.0。
- `src\main.ts`：打开/保存/另存为、新建、脏标记（`map.bus.addListener('operation'|'refresh')`）、
  30 秒自动保存、最近文件面板、`__fm` 测试钩子、前端快捷键（Ctrl+N/O/S、Ctrl+Shift+S）。
- `src\style.css`：提示条 `.fm-toast` 与最近文件面板 `#fm-recent` 样式。
- `reports\cdp-verify-m2.cjs`、`reports\probe-native-menu.ps1`、`reports\probe-menu-command.ps1`、
  `reports\probe-menu-accel.ps1`、`reports\cdp-verify-m2-accel.cjs`。

## 4. 文件地图

| 路径 | 作用 |
|---|---|
| `src\main.ts` | 应用入口：创建 MindElixir 实例 + M2 全部前端逻辑 |
| `src\style.css` | 全局样式（`#map` 尺寸是 M1 居中的关键，别动） |
| `src-tauri\src\lib.rs` | Rust 侧：命令、原生菜单、菜单事件分发 |
| `src-tauri\src\main.rs` | 只调 `fluxmindmap_lib::run()` |
| `src-tauri\tauri.conf.json` | 窗口、bundle、图标。**`additionalBrowserArgs` 只能在验证版临时加** |
| `src-tauri\capabilities\default.json` | 前端能调哪些后端能力的白名单 |
| `vendor\mind-elixir\src\` | 内核源码（未改） |
| `reports\` | 取证脚本与原始输出（`m1-verify.jsonl`、`m2-verify.jsonl`、`m2-menu.json` 等） |
| `docs\` | 本台账、验收记录、权威方案 |

## 5. 常用命令（都在仓库根执行）

```powershell
# 环境（cargo shim 缺失，必须显式设）
$toolbin = 'C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
$env:PATH = "$toolbin;C:\Users\Duanyi\.cargo\bin;" + $env:PATH
$env:CARGO_HOME = 'C:\Users\Duanyi\.cargo'
$env:RUSTUP_HOME = 'C:\Users\Duanyi\.rustup'

pnpm install
pnpm build                                   # vite 8 + oxc -> dist/
pnpm exec tauri icon logo.png                # 重新生成全套图标
pnpm exec tauri build --no-bundle            # 出 exe，不做 NSIS（约 1m30s，增量）

# 真机取证（三步：起进程 → 跑脚本 → 杀进程）
$exe = 'F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\fluxmindmap.exe'
$p = Start-Process -FilePath $exe -WorkingDirectory 'F:\soft\00selfmade\FluxMindmap' -PassThru
Start-Sleep -Seconds 12
node reports\cdp-verify-m2.cjs              # 需要带调试端口的构建
& reports\probe-native-menu.ps1             # 交付版也能跑
& reports\probe-menu-command.ps1
& reports\probe-menu-accel.ps1              # 真实键盘 Ctrl+N
Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Stop-Process -Force

# 提交与推送（远端默认分支是 main，不是 master）
git -C F:\soft\00selfmade\FluxMindmap add -A
git -C F:\soft\00selfmade\FluxMindmap commit -m "..."
git -C F:\soft\00selfmade\FluxMindmap -c 'credential.helper=' -c 'credential.helper=!gh auth git-credential' push origin HEAD:main
```

## 6. 已验证 / 推断 / 未验证

**已验证**

- M2 六项 + M1 五项回归全绿；原生菜单在 Win32 侧确认存在；菜单项 `WM_COMMAND` 可触发；
  真实键盘 `Ctrl+N` 在交付版生效。
- 交付版冒烟：进程存活、标题 `未命名 — FluxMindmap`、9222 未监听。
- 最近文件落盘：`%APPDATA%\com.kizemo.fluxmindmap\recent.json`。

**推断（未跑但有依据）**

- 系统「打开/保存」对话框本身可用（dialog 插件已注册、权限已放行；只是没法用 CDP 点原生窗口）。

**未验证**

- 真人手点完整链路（系统对话框选文件 → 打开 → 存盘）。
- 关闭窗口时的未保存提示（本轮没做）。
- 高 DPI / 多显示器；大导图（几百节点以上）读写与自动保存性能。
- NSIS 安装包；签名；自动更新。

## 7. 下一步建议（按优先级）

1. **M3 导出**：PNG（画布截图）/ SVG（把 `.map-canvas` 序列化成 svg）/ Markdown；
   再加图片粘贴/拖入、`.json` 文件关联（双击 .json 直接打开）。
2. **M4 交付化**：NSIS 安装包（需网络稳定）、签名前检查清单、真机全量验收。
3. **补上关闭前提示**：窗口关闭时若有未保存改动，弹「保存 / 不保存 / 取消」。
4. **阶段二（可选）**：用 `tools\ra\bin\rust-anything.exe` 摸内核数据逻辑，把约 1,470 行数据层搬到 Rust，
   预计省 1–2 人日。详见 `docs\feasibility-rust-rewrite.md`。
5. **GitHub Release**：仓库目前无 tag、无 release；发 exe 附件需另走 `gh release create`。

## 8. 本轮踩过的坑（工具层，下一轮直接绕开）

M1 的 13 条坑见 `docs\handoff-m1.md` §8，这里只列 M2 新增的：

1. **原生菜单的加速键在 WebView2 宿主里收不到。** 键盘焦点在 WebView2 子窗口，
   父窗口菜单拿不到 `WM_KEYDOWN`；WebView2 还会吞掉 Ctrl+N 这类浏览器级快捷键。
   实测交付版 `SendKeys` 发 Ctrl+N 标题纹丝不动。
   → **快捷键必须在前端 `keydown` 里再接一遍**，菜单项保留加速键仅作显示。
2. **菜单项点击可以用 `WM_COMMAND` 模拟取证**：`GetMenuItemID` 拿到菜单项 ID，
   `PostMessage(hwnd, WM_COMMAND, id, 0)` 即等价于点击，标题变化可判。
3. **判定路径前要两边都归一化斜杠**：Node 的 `path.join` 在 Windows 上把正斜杠归一化成反斜杠，
   拿正斜杠比反斜杠必然不等（第一轮「最近文件」假红就是这么来的）。
4. **打开文件用 `map.refresh(data)`，不能用 `map.init(data)`**：`init()` 在同一实例上二次调用
   会被 `pluginsInitialized` 直接挡掉；`refresh`（`vendor\mind-elixir\src\interact.ts:499`）
   才是内核的「整文档替换」入口。
5. **文件读写别用 `tauri-plugin-fs`**：它有路径作用域限制，用户在系统对话框里选的路径
   不在作用域内，写不进去。本项目用自定义 command 走标准库 `std::fs`。
   （`tauri-plugin-fs` 会被 dialog 插件间接依赖进来，但本项目不用它的 API。）
6. **dialog 插件要三处齐备**：Rust 侧 `.plugin(tauri_plugin_dialog::init())`、
   npm 侧 `@tauri-apps/plugin-dialog`、capabilities 里 `dialog:allow-open` / `dialog:allow-save`。
7. **改窗口标题要 capability**：`core:window:allow-set-title`，否则 `setTitle` 静默失败。
8. **SendKeys 前必须置前**：`ShowWindow(SW_RESTORE)` + `BringWindowToTop` + `SetForegroundWindow`，
   否则键发给了别的窗口。
9. **`pnpm exec tsc --noEmit` 在 vendor 里报既有错误**（`import.meta.env`、`?raw` 导入），
   `src/` 没有错；构建不跑 tsc，别把这个当阻塞。
10. **cargo 缓存 DB 损坏告警**（`failed to save last-use data` / `file is not a database`）
    不影响编译，忽略即可。

## 9. 注意

- 本项目**不要**读 `E:\Users\Duanyi\.minimax\.minimax\maintenance\task-state\LATEST.md`，
  那是别的项目的交接卡。判断"还有哪些没做完"只认本仓库 `docs\` 下的台账。
- 结论一律写进本仓库 `docs\`，指针用全路径。
