# M4 验收记录 · 打包 / 安装 / 真机验收

> **M4 = 打包、安装、签名前检查、真机验收**（计划 1.0 人日）。
> **一句话结论**：NSIS 安装包构建成功；九项真机安装验收全通过；**M3 遗留的「双击 `.fmm` 真能用 FluxMindmap 打开」已真机验证通过**；
> 过程中挖出并修掉 **2 个真缺陷**（卸载后 `.fmm` 注册表键残留、钩子第一版的状态依赖缺陷）。
> 签名前检查见 `docs/m4-presigning-checklist.md`——**唯一硬阻塞是本机没有代码签名证书**（当前交付未签名包）。

---

## 1. 被测产物

| 项 | 值 |
|---|---|
| 安装包 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` |
| 安装包大小 | 1,298,696 B（1.24 MiB） |
| 安装包 SHA256 | `F8B5B902412567B9D2DE9B75F0E20395264251EB9A25B5D3A1844399CE7D96CD` |
| 安装包 mtime | 2026-12-08 20:36:53 |
| 包类型 | NSIS-3 Unicode，LZMA solid；压缩后 1,245,266 B / 解压后 3,624,322 B |
| 包内文件 | `fluxmindmap.exe`(3,512,832 B)、`uninstall.exe`、`$PLUGINSDIR\{System.dll, modern-wizard.bmp, nsDialogs.dll, nsis_tauri_utils.dll, StartMenu.dll, NSISdl.dll}` |
| 包内 exe SHA256 | `B0C2D38EC48DA4373EF095CC2C70029443176FA34649651161460970C631E2B5` |
| `target\release\fluxmindmap.exe` SHA256 | `8F62072DB1C4938AF92BEB66E626B8229425C7F2929453CE9EAEC0DA68E37AB5` |
| 安装位置 | `C:\Users\Duanyi\AppData\Local\FluxMindmap`（currentUser 模式，无 UAC 弹窗） |
| 前端产物 | `index-CpMBpEYs.js` 133,924 B + `index-BO7lHTSy.css` 18,751 B（两次构建 hash 一致） |
| WebView2 | 158.0.4370.61（本机已装，安装过程未联网下载） |
| 窗口 | 2264×1499 逻辑像素，DPI 168 / scale 1.75 → 位图 3962×2623 |

> **⚠ 一条容易踩的坑**：包内 exe 与 `target\release\fluxmindmap.exe` **字节数相同但内容不同**
> （3,512,832 B vs 3,512,832 B，SHA256 不同）。打包流程在 makensis 取样之后又改写了 release 目录里的 exe。
> 所以**判定交付物一致性的唯一准则是「安装出来的 exe == 安装包内那份」**——
> 验收脚本用 7-Zip 抠出包内 payload 求哈希再比对（`installed-exe` 项），
> **不要**拿 `target\release` 里的 exe 当基准（第一版验收脚本就是栽在这里，判了假红）。

## 2. 九项真机安装验收（全通过）

脚本：`reports\m4-install-verify.ps1` → 读数：`reports\m4-install-verify.jsonl`（`total=9, failed=0`，退出码 0）。
判据全部取**系统真实状态**：文件是否存在、注册表写了什么、进程跑的是哪个 exe、窗口标题有没有目标文件名。

| # | 项 | 判据 | 实测读数 | 结论 |
|---|---|---|---|---|
| 1 | `installer-exists` | 安装包存在 | 1,298,006 B | ✅ |
| 2 | `install-exit` | 静默安装退出码 = 0 | 0，装到 `%LOCALAPPDATA%\FluxMindmap` | ✅ |
| 3 | `installed-exe` | 安装出的 exe **逐字节等于包内 payload** | installed = payload = `526E2019…E646A` | ✅ |
| 4 | `start-menu-shortcut` | 开始菜单有 .lnk | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\FluxMindmap.lnk` | ✅ |
| 5 | `uninstaller-present` | 卸载器存在 | `<installDir>\uninstall.exe` | ✅ |
| 6 | `registry-fmm-assoc` | `.fmm` → progId → open 命令指向安装目录且带 `%1` | `HKCU\Software\Classes\.fmm` → `FluxMindmap Map` → `"C:\Users\Duanyi\AppData\Local\FluxMindmap\fluxmindmap.exe" "%1"` | ✅ |
| 7 | **`double-click-opens`** | 双击 `.fmm`：**进程来自安装目录** 且 **窗口标题含目标文件名** | 进程 `C:\Users\Duanyi\AppData\Local\FluxMindmap\fluxmindmap.exe`，标题 `tmp-m4-open.fmm — FluxMindmap`，pid 302408 | ✅ **M3 遗留唯一真机未验项，通过** |
| 8 | `uninstall` | 退出码 0 + 安装目录消失 + **`.fmm` 扩展名键消失** + progid 键消失 | 全部满足 | ✅ |
| 9 | `reinstall` | 退出码 0 + exe 哈希与首次安装**完全一致** + 关联重新建立 | 哈希一致，progId 恢复为 `FluxMindmap Map` | ✅ |

### 2.1 两条不同起始状态的回归

验收脚本跑了两轮，覆盖钩子的两条分支：

- **RUN A（干净机）**：先卸干净并清掉 `.fmm` 残留 → 安装时备份值为空 → 卸载后默认值还原成空 → 键应整体删除；
- **RUN B（已在安装态上再装）**：安装时 `.fmm` 默认值已是 `FluxMindmap Map` → 备份值非空 → 卸载后默认值被还原成**我们自己的 progid** → 键仍应整体删除。

> RUN B 正是**第一版钩子判红的那条路径**（见 §3.2）。

## 3. 挖出并修掉的两个真缺陷

### 3.1 缺陷一：卸载后 `.fmm` 注册表键残留（上游行为，不是我们的 bug，但必须处理）

**现象**：卸载后 `HKCU\Software\Classes\.fmm` 键仍在（默认值被还原成空串），另含 `FluxMindmap Map_backup` 值；
progid 键 `FluxMindmap Map` 已被删。结果：`.fmm` 指向一个已不存在的程序，双击报「没有应用关联」。

**根因（上游源码取证，tag `tauri-v2.12.0`）**：
- `installer.nsi` 卸载段只 `!insertmacro APP_UNASSOCIATE "{{ext}}" "{{or association.name ext}}"`；
- `FileAssociation.nsh` 的 `APP_UNASSOCIATE` = ①把 `.ext` 默认值还原成备份值 `<FILECLASS>_backup` ②删 progid 键
  ——**从不删扩展名键本身**。

**修法**：`src-tauri\nsis-hooks.nsh` 定义 `NSIS_HOOK_POSTUNINSTALL`，在卸载**之后**补刀。
（钩子必须挂在 POSTUNINSTALL：挂早了，APP_UNASSOCIATE 还会把键重建回来。）
配置接线：`src-tauri\tauri.conf.json` → `bundle.windows.nsis.installerHooks = "nsis-hooks.nsh"`。

### 3.2 缺陷二：钩子第一版有**状态依赖**缺陷（自己写的坑，真机复现判红）

**第一版判据**：「备份值为空 ⇒ 删整个 `.fmm` 键；备份值非空 ⇒ 认为属于别的程序，只删备份值、保留键」。

**为什么错**：「装→卸→装→卸」时，第二次安装备份的是**上一个安装留下的默认值** `FluxMindmap Map`，
备份值非空 ⇒ 被误判成「这是别人的关联」⇒ 键残留 ⇒ 卸载后 `.fmm` 仍指向已卸载的程序。

**真机复现读数**：第二轮验收 9 项里 `uninstall` 判红（`assocKeyRemoved=false`），
其余 8 项仍绿 —— 说明「第一轮绿」是因为起点恰好是干净机，**判据没有鉴别力**。

**修法**：判据从「备份值」换成「**APP_UNASSOCIATE 还原后的默认值**」：
- 值为空 → 关联已无主 → 删整个键；
- 值为 `FluxMindmap Map` → 是我们自己留下的、程序已卸载 → 删整个键；
- 值为别的 progid → 属于别的程序 → 只删残留的备份值，保留还原后的归属。
（默认值读不到时用备份值兜底，两条判据同向。）

## 4. 画面证据：安装件真的把 `.fmm` 内容渲染出来了

> **为什么不用 CDP**（本机硬事实，见 `docs\handoff-m1.md` 坑 10）：
> `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 对本机 WebView2 158 **不生效**，
> 开调试端口只能改 `tauri.conf.json` 加 `additionalBrowserArgs` 重新构建，
> 而重新构建出来的二进制与交付安装包内那份字节不同 —— **等于是拿另一个文件在验收**。
> 所以改用「真实安装件 + 真实启动参数路径 + 真实像素」取证。

脚本：`reports\capture-m4-installed.ps1`（`PrintWindow` 抓像素，按窗口真实 DPI 换算位图，不依赖屏幕可见）。

| 抓取 | 标题 | 画布区 SHA256（裁掉标题栏与菜单栏） | 像素统计 |
|---|---|---|---|
| 带 `.fmm` 启动参数 | `tmp-m4-open.fmm — FluxMindmap` | `835C48A974699742F62BD2BC8911F64646324B6ACDA93376C79D8CD0CC90ABD7` | 非白占比 2.28%，204 种颜色 |
| 不带启动参数（对照） | `未命名 — FluxMindmap` | `D9CE37376A33FE70D0565E479E493716D167A23786C01429FE101A66C5C31705` | 非白占比 3.03%，208 种颜色 |

**判据（可判红）**：两份画布哈希**必须不同** ⇒ 画布内容由文件内容决定 ⇒ 文件真的被加载并渲染。
若两者相同 ⇒ 文件没被加载（应用忽略启动参数或解析失败）。
读数：两个哈希不同 ✅。

> **可复现性佐证**：钩子修复前后各构建了一个**独立安装包**（包内 exe 哈希不同），
> 两次抓图的画布哈希**完全相同**（`835C48A9…` / `D9CE3737…`）、PNG 字节数也相同（89,372 B / 177,274 B）
> ⇒ 渲染结果与打包批次无关。

**人工读图确认**（`reports\m4-install-window.png`）：根节点深色块显示 **「M4 Install Probe」**，
左子节点「**M4 打开验证**」、右子节点「**M4 安装验证**」，两条连线连接 —— 与夹具内容逐字一致。

> **⚠ 顺带修掉的一个判据缺陷**：第一版夹具是 `{nodeData:{root:{...}, style:{color:'#333333'}}}}`，
> 画面上节点是**空的**——因为 Latte 主题的根节点是**深底白字**，夹具显式写的深灰文字变成深底深字。
> 当时 `double-click-opens` 是**绿的**（只看窗口标题），是截图把它揪出来的。
> 现已把夹具改成 M2 验收里**确证能还原**的那份结构（单个根节点 + 两个子节点、**不写 style**），
> 并把验收从「标题判据」升级为「画布哈希对比 + 人工读图」。

## 5. 交付版洁净度

| 检查 | 实测 | 结论 |
|---|---|---|
| 安装版是否监听 9222（CDP 调试端口） | `Get-NetTCPConnection -LocalPort 9222` → **0 个监听** | ✅ 交付版无调试端口 |
| 前端是否 production 构建 | `vite build` 产物，无 sourcemap 文件 | ✅ |
| 产物里是否泄漏开发机绝对路径 | `dist\assets\*.js` 扫 `F:\soft` / `C:\Users` / `localhost:1420` / `127.0.0.1` → **0 命中** | ✅ |
| 包内是否含 `.pdb` | 无 | ✅ |
| 版本号四处一致 | package.json / Cargo.toml / tauri.conf.json / exe FileVersion+ProductVersion 全为 0.1.0 | ✅ |

## 6. 本轮**未做 / 未验证**（不得当作已验）

1. **代码签名**：本机无证书，交付的是未签名包；SmartScreen 会提示「未知发布者」。
2. **CDP 功能回归未在安装版上跑**：受 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 本机无效的限制（§4）。
   M1/M2/M3 的功能回归沿用各自验收读数；本轮前端产物 hash 与 M3 一致、Rust 代码未改。
3. **多机 / 多版本 Windows 矩阵**：只在本机一台 Windows（build 26300）上验过。
4. **离线/弱网机器安装**：包内无 WebView2 bootstrapper（走 `downloadBootstrapper`），无网机器会卡在安装阶段。
5. **真人手点**：系统「打开/保存」对话框、`Ctrl+V` 粘贴图片、资源管理器拖入，均未真人手测。
6. **高 DPI / 多显示器**：本机 DPI 168 / scale 1.75 下抓图正常，**未测多显示器**。
7. **大导图性能**：几百节点以上未测。
8. **单实例**：未引入 `tauri-plugin-single-instance`，双击第二个 `.fmm` 会开**第二个进程**（Windows 上常见行为，但未做单实例收敛）。
9. **依赖漏洞扫描**：`pnpm audit` / `cargo audit` 未跑。
10. **第三方声明**：无 `THIRD-PARTY-NOTICES`（内核 MIT 已保留 `vendor\mind-elixir\LICENSE`）。
11. **发布**：无 git tag、无 GitHub Release、无自动更新通道。

## 7. 复现步骤

```powershell
# 0) 构建前置（cargo 无 rustup shim，必须设这两个环境变量并前置 PATH）
$toolbin = 'C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
$env:PATH = "$toolbin;C:\Users\Duanyi\.cargo\bin;" + $env:PATH
$env:CARGO_HOME = 'C:\Users\Duanyi\.cargo'
$env:RUSTUP_HOME = 'C:\Users\Duanyi\.rustup'

# 1) 打包（用本机缓存的 NSIS 3.11，全程零下载）
pnpm -C 'F:\soft\00selfmade\FluxMindmap' exec tauri build

# 2) 九项真机安装验收
& pwsh -NoProfile -File 'F:\soft\00selfmade\FluxMindmap\reports\m4-install-verify.ps1'

# 3) 画面取证（安装件 + 真实启动参数路径）
& pwsh -NoProfile -File 'F:\soft\00selfmade\FluxMindmap\reports\capture-m4-installed.ps1' -Label with-file
& pwsh -NoProfile -File 'F:\soft\00selfmade\FluxMindmap\reports\capture-m4-installed.ps1' -Label no-file `
     -Out 'F:\soft\00selfmade\FluxMindmap\reports\m4-install-window-nofile.png'
```
