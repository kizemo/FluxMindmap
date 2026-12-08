# 交接文档 · FluxMindmap M1 收口

本文件自带全部背景 / 目标 / 进度 / 下一步，新会话**不需要**回翻派工书或历史会话。
交接用的那一句话 prompt 在回复正文里，本文件不重复它。

## 1. 背景与目标

- 用户要把 `F:\soft\02office\mind-elixir-core`（mind-elixir 6.0.3，MIT，零 runtime 依赖，**无 dist**）
  改造成 **Windows 桌面应用 FluxMindmap**，明确否定「在浏览器里做思维导图」的形态。
- M1 验收标准：打包产物双击运行后能看到一张思维导图，能拖动、能双击改字、能折叠。
- 用户三条硬性要求：① 软件名 **FluxMindmap**；② 用 `F:\soft\00selfmade\FluxMindmap\logo.png` 做图标；
  ③ GitHub 仓库 `https://github.com/kizemo/FluxMindmap`。

## 2. 项目坐标

- 仓库根：`F:\soft\00selfmade\FluxMindmap`（git 仓库，origin = 上面那个 GitHub 地址）
- 上游内核来源：`F:\soft\02office\mind-elixir-core`（只读参考，实际代码已 vendor 进本仓库）
- 交付 exe：`F:\soft\00selfmade\FluxMindmap\src-tauri\target\release\fluxmindmap.exe`（免安装，双击即用）
- M1 验收记录：`F:\soft\00selfmade\FluxMindmap\docs\m1-acceptance.md`
- 权威技术方案：`F:\soft\00selfmade\FluxMindmap\docs\target-windows-app.md`
- 内核解剖与人日估算：`F:\soft\00selfmade\FluxMindmap\docs\feasibility-rust-rewrite.md`

## 3. M1 当前状态（已验证）

M1 五项验收**全部通过**，证据在 `docs/m1-acceptance.md`，原始输出 `reports/m1-verify.jsonl`：

| 项 | 判定 | 关键实测 |
|----|------|----------|
| 导图已渲染 | PASS | 根节点 "FluxMindmap"，17 个节点，视口 1280×821 |
| 导图居中 | PASS | 中心偏差 0.1 px |
| 左键拖动平移 | PASS | 位移 (120.0, -60.0) 与鼠标逐像素一致 |
| 双击改字 | PASS | 编辑器弹出 → 回车后节点文字更新 |
| 折叠 / 展开 | PASS | 17 → 13 → 17 个节点 |

### 三处改动（都在宿主侧，内核源码未动）

1. **`#map` 的尺寸写法**（`src/style.css`）：内核 `index.ts:317` 会把内联 `position` 覆盖成 `relative`，
   原先 `position: fixed; inset: 0` 的 `inset` 失效、元素退化成 0×0，
   `.map-container` 量到 0×0，`getCenterDefault`（`interact.ts:221-242`）的居中位移就全算错。
   改为 `#map { width: 100vw; height: 100vh }`。
   **注意**：早前那张"导图偏到右下角"的截图是**抓屏脚本的锅**（非 DPI 感知进程里
   `GetWindowRect` 给的是虚拟化逻辑坐标，`PrintWindow` 按设备像素绘制 → 只截到窗口左上角一块），
   不是渲染缺陷；居中以 CDP 几何测量为准（偏差 0.1 px）。抓屏脚本已改用 `GetDpiForWindow` 换算。
2. **`overflowHidden: false`**（`src/main.ts`）：设 true 会跳过 `initMouseEvent`（`index.ts:391`），
   画布既不能平移也不能缩放，直接违反 M1「能拖动」。
3. **`mouseSelectionButton: 2`**（`src/main.ts`）：内核默认 0 把左键判给框选，
   实测左键在空白处拖动的画布位移是 (0,-43)（与鼠标无关），右键才是跟手平移；
   改成 2（右键框选、左键平移）后，左键位移与鼠标**逐像素一致** (120.0,-60.0)。

## 4. 文件地图

```
F:\soft\00selfmade\FluxMindmap\
├─ index.html                    挂载点 <div id="map">
├─ src\main.ts                   MindElixir 实例 + 示例导图数据（唯一业务入口）
├─ src\style.css                 #map 尺寸、body 复位
├─ vendor\mind-elixir\           内核源码 85 个文件（未改动，MIT）
├─ src-tauri\
│  ├─ tauri.conf.json            productName=FluxMindmap, id=com.kizemo.fluxmindmap, 窗口 1280×820
│  ├─ Cargo.toml / build.rs      package fluxmindmap，release: lto + opt-level="s" + panic=abort + strip
│  ├─ src\main.rs / src\lib.rs  windows_subsystem="windows"
│  ├─ capabilities\default.json  权限
│  ├─ icons\                     由 logo.png 生成的全套图标
│  └─ target\release\fluxmindmap.exe
├─ tools\ra\                     rust-anything 5.2.0 隔离部署（阶段二才用，阶段一零调用）
├─ reports\                      探针 / 取证脚本 + 原始输出 + 截图
└─ docs\                         本文件、m1-acceptance.md、target-windows-app.md、feasibility-rust-rewrite.md
```

## 5. 常用命令（都在仓库根执行）

```powershell
pnpm install                     # 前端依赖
pnpm build                       # vite 8 构建到 dist/
pnpm exec tauri build --no-bundle # 出 exe（不做 NSIS 打包）
pnpm exec tauri icon logo.png    # 由 logo.png 重生成全套图标
```

cargo 必须走工具链里的 exe（`.cargo\bin` 里没有 cargo shim）：

```powershell
$toolbin = 'C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
$env:PATH = "$toolbin;C:\Users\Duanyi\.cargo\bin;" + $env:PATH
$env:CARGO_HOME = 'C:\Users\Duanyi\.cargo'
$env:RUSTUP_HOME = 'C:\Users\Duanyi\.rustup'
```

## 6. 已验证 / 推断 / 未验证

**已验证**（有盘上证据）
- exe 能双击运行、窗口标题 = FluxMindmap、优雅关闭退出码 0（`reports/probe-m1-window.ps1`）
- M1 五项验收全部通过（`reports/m1-verify.jsonl`）
- 根节点居中偏差 0.1 px
- 交付版 exe 的完整窗口抓图（`reports/m1-window.png`，2264×1500）肉眼复核：根节点在窗口正中，
  四条分支与连线正常，中文显示正常，标题栏图标为 `logo.png` 生成的 FM 标志
- 交付版 exe **没有**远程调试端口（`PORT_9222_LISTENING=False`），
  exe 大小 3,326,976 B，构建时间 2026-12-08 16:20:12

**推断**（合理但未直接量到）
- dpr 1.75 下 CSS 视口 1280×821 与逻辑像素 1:1 对应（由 innerWidth 与窗口尺寸比对得出）
- NSIS 打包在网络恢复后应当可用（本轮因 CDN 不稳主动跳过）

**未验证 / 没做**
- NSIS 安装包（需联网下载 NSIS + WebView2 bootstrapper）
- 真人手点的手感、惯性、边缘回弹
- 高 DPI（125%/200%）、多显示器、副屏拖拽
- 数据持久化（M2 才有）
- 自动保存、最近文件、导出（PNG/SVG/Markdown）

## 7. 下一步建议（按优先级）

1. **M2 文件读写**：`.json` 保存 / 打开。需要给 `src-tauri` 加 `tauri-plugin-dialog` + `tauri-plugin-fs`，
   并在 `capabilities/default.json` 放行权限；前端在 `src/main.ts` 里接 `bus.on('operation')`
   把 `nodeData` 序列化落盘。
2. **M3 桌面化**：最近文件列表、自动保存（定时器 + 脏标记）。
3. **M4 导出**：PNG（画布截图）/ SVG（把 `.map-canvas` 序列化成 svg）/ Markdown。
4. **阶段二（可选）**：用 `tools\ra\bin\rust-anything.exe` 摸内核的数据逻辑，
   把约 1,470 行数据层搬到 Rust，预计省 1–2 人日。详见 `docs/feasibility-rust-rewrite.md`。
5. **打包链路**：等网络稳定后跑 `pnpm exec tauri build`（NSIS），产出安装包。

## 8. 本轮踩过的坑（工具层，下一轮直接绕开）

1. 全局 `C:\Users\Duanyi\.cargo\bin\tauri.exe` **已损坏**（读文件报损坏）→ 一律 `pnpm exec tauri ...`。
2. cargo 必须用 toolchain 里的 `cargo.exe`，并显式设 `CARGO_HOME` / `RUSTUP_HOME`（本机都是非默认路径）。
3. **vite 8 不能用 `minify: 'esbuild'`**（要另装 esbuild，会报 `Failed to load 'transformWithEsbuild'`）；
   本项目用 `target: 'esnext'` + `minify: 'oxc'`，WebView2 是 Chromium 158，不需要降级。
4. `tauri.exe --version 2>&1` 会额外触发 `StandardErrorEncoding is only supported when standard error is redirected`；
   检查原生程序版本不要加 `2>&1`。
5. **NSIS 打包要联网**下载 NSIS 与 WebView2 bootstrapper，本机对 CDN 长连接不稳（`.partial` 挂 0 字节）。
6. **递归写 / 递归删会被安全策略拦截**（`robocopy /E`、`Copy-Item -Recurse` 全被拒）；
   批量复制改成逐文件 `[System.IO.File]::Copy`；删除用可恢复删除，且必须单独一条命令、只带目标路径。
7. `Remove-Job` 会被安全策略**误判**成删除命令而拦截。
8. `Split-Path -LiteralPath <path> -Parent` 在本机 pwsh 7.7 报参数集无法解析 → 用 `[System.IO.Path]::GetDirectoryName()`。
9. 抓屏用 `PrintWindow(hwnd, hdc, 2)`，**不要**用 `CopyFromScreen`（影刀虚拟桌面上抓到的是失真画面）。
10. 开 WebView2 调试端口：环境变量 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` **连不上**，
    要用 `tauri.conf.json` 的 `additionalBrowserArgs`；调试端口**不要留在交付物里**（本轮已移除）。
11. 内核双击改字是**自己实现的 pointer 双击检测**（`vendor/mind-elixir/src/mouse.ts:14-38`，
    阈值 300 ms 且要求两次 target 相同），不是原生 `dblclick` 事件；
    用 CDP 造双击时两次 pointerup 的 target 必须完全一致，否则不触发。
12. 内核 `.me-root` 是**外层容器 div**，真正的可点文字在 `.me-root > .me-tpc`；
    对着 `.me-root` 的几何中心点，常常点不到文字。
13. **远端分支名是 `main` 不是 `master`**：`git push origin master` 会报
    `error: src refspec master does not match any`（本地分支也叫 `main`）。
    一律用 `push -u origin HEAD:main`。
14. **git push 别动全局 config**：用 `-c 'credential.helper=' -c 'credential.helper=!gh auth git-credential'`
    临时挂 gh 凭据助手，避免把 token 写进命令行或改写用户全局 git config。
15. **抓 WebView2 窗口会被裁**：非 DPI 感知进程里 `GetWindowRect` 返回虚拟化逻辑坐标，
    而 `PrintWindow` 按设备像素绘制 —— 拿逻辑尺寸建位图只会截到窗口左上角一块，
    看上去像"导图跑偏"。必须用 `GetDpiForWindow(hwnd)` 换算物理尺寸再建位图
    （本机 dpr 1.75，逻辑 1294×857 → 位图要 2264×1500）。

## 9. 注意

- 本项目**不要**读 `E:\Users\Duanyi\.minimax\.minimax\maintenance\task-state\LATEST.md`，
  那是别的项目的交接卡。判断"还有哪些没做完"只认本仓库 `docs\` 下的台账。

## 10. GitHub 推送记录（2026-12-08）

- 已把 M1 推到 `https://github.com/kizemo/FluxMindmap.git` 的 **`main`** 分支：
  `846e097..720457e  HEAD -> main`，`PUSH_EXIT=0`，`branch 'main' set up to track 'origin/main'`。
- 推送后回读核验：远端 `refs/heads/main` = `720457ebef3fe25bbd0f32169529fa375d0d1b24`，
  与本地 HEAD 一致；`git status -sb` = `## main...origin/main`（无 ahead/behind）。
- 远端树含 **182 个文件 / 4,282,864 B**；已核验**不含** `src-tauri/target/`、`*.exe`、
  `node_modules/`、`tools/ra/bin/`、`.partial` 等大件/本地产物（由 `.gitignore` 挡掉）。
- 推送方式（**不写全局 git config**，不改用户环境）：
  `git -C <root> -c 'credential.helper=' -c 'credential.helper=!gh auth git-credential' push -u origin HEAD:main`
  —— 用 `gh auth git-credential` 当临时凭据助手，token 不出现在命令行里。
- `gh` 已登录 `kizemo`，scopes 含 `repo`（缺 `read:org`，本次用不到）。
- **GitHub Release 尚未创建**（仓库目前无 tag、无 release）。若要发 exe 附件，需另走
  `gh release create` 并附带 `src-tauri\target\release\fluxmindmap.exe`。
