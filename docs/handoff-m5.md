# FluxMindmap · M5 交接台账

> 本文件是**自足**的：新会话只读这一份 + `docs\target-windows-app.md` 就能接手，
> 不需要回翻派工书或对话摘要。
> 文中所有具体值（字节数 / SHA256 / 节号 / 行数 / 计数）都是**当场回读盘上产物**得到的，不是从摘要抄的。
> **日期**：2026-12-08 · **仓库**：`F:\soft\00selfmade\FluxMindmap` · **分支**：`main`
> **上一棒**：`docs\handoff-m4.md`（M4 收口）——本文件接手。
> **本文件已由 `docs\handoff-m6.md`（M6 收口）接手** —— 新会话请读 `docs\handoff-m6.md`。

---

## 0. 一句话现状

**M0–M4 已完成；M5 轮把「签名前清单未覆盖项」补齐、把默认安装路径改成了用户指定的位置**：
安装包默认装到 `D:\Program Files\fluxmindmap`（D 盘不存在则 `C:\Program Files\fluxmindmap`，
目录自动新建；**原本已安装则覆盖安装在原路径、不搬家**），
第三方声明已随程序安装、npm 与 Rust 依赖树漏洞扫描均 0、WebView2 走 `embedBootstrapper`，
真机验收 **13/13 通过**；**唯一硬阻塞仍是本机没有代码签名证书**（交付未签名包）。

## 1. 项目是什么

FluxMindmap = 一个 Windows 桌面版思维导图应用。

- **壳**：Tauri 2（Rust）+ Vite + TypeScript 前端，WebView2 内核。
- **导图内核**：`vendor\mind-elixir` 6.0.3，**一行未改**（MIT，Copyright (c) 2019 DjZhou）。
- **文件格式**：`.fmm`（JSON，结构 = `map.getData()`；`nodeData` 是**单个根节点**，带 `children`）。
- **目标平台**：Windows 10/11 x64，单机桌面应用，无服务端、无账号、无网络依赖。

## 2. 目标与边界

- **阶段一目标**：一个真正能装在 Windows 上的、能编辑能保存能打开的思维导图应用（M0–M4 已达成）。
- **M5 轮目标（两件，均已完成）**：
  1. 补齐 `docs\m4-presigning-checklist.md` §11 第 1/2/3 条：
     第三方声明 + 打进安装包、`pnpm audit` / `cargo audit` 供应链扫描、离线安装路径 `webviewInstallMode`。
  2. **用户硬需求**：默认安装路径 = `D:/Program Files/fluxmindmap`；D 盘不存在则改 C 盘；
     目录不存在要新建；**如原本已经安装，则覆盖安装在原路径**。
- **明确不做**：阶段二「Rust 数据核心」是**可选**路线（`docs\feasibility-rust-rewrite.md`），
  需要用户拍板才启动；本轮**没有**动它。

## 3. 当前进度

| 里程碑 | 内容 | 状态 | 验收记录 |
|---|---|---|---|
| M0 | 环境：cargo 进 PATH、Tauri CLI、跑通空壳 | ✅ | — |
| M1 | Tauri 壳 + mind-elixir 渲染 / 拖动 / 双击改字 / 折叠 | ✅ | `docs\m1-acceptance.md` |
| M2 | 文件读写 + 原生菜单 + 自动保存 + 最近文件 | ✅ | `docs\m2-acceptance.md` |
| M3 | 导出 SVG/PNG/Markdown + 图片插入 + `.fmm` 文件关联 | ✅ | `docs\m3-acceptance.md` |
| M4 | 打包、安装、签名前检查、真机验收 | ✅ | `docs\m4-acceptance.md` |
| **M5** | **安装路径策略 + 签名前清单未覆盖项补齐** | ✅ | **`docs\m5-acceptance.md`** |

**M5 轮新增/改动的交付物**：

| 交付物 | 路径 | 读数 |
|---|---|---|
| 自定义 NSIS 模板 | `src-tauri\nsis-template.nsi` | 33,532 B |
| 打包配置 | `src-tauri\tauri.conf.json` | 加 `bundle.licenseFile`、`bundle.resources`、`bundle.windows.nsis.template`、`bundle.windows.webviewInstallMode` |
| 第三方声明 | `THIRD-PARTY-NOTICES.txt`（仓库根） | 249,570 B / 4,609 行 |
| 安装包 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` | 3,059,638 B / SHA256 `5B44C95F14565951B710B3EFD20E46A42FE3B7534A337A6C084DCFC1549B0819` / mtime 2026-12-08 21:59:30 |
| 真机验收脚本 + 读数 | `reports\m5-install-verify.ps1` / `reports\m5-install-verify.jsonl` | 13/13 通过 |
| 安装器页面抓屏脚本 + 证据 | `reports\capture-m5-installer.ps1` / `reports\m5-installer-page{0-welcome,1-license,2-dir}.png` | 三页均抓到（DPI 168 → 位图 835×684） |
| 供应链扫描证据 | `reports\audit-pnpm-{prod,full}.json`、`reports\osv-crates.json`、`reports\osv-summary.txt`、`reports\cargo-tree-windows.txt`、`reports\cargo-audit.json` | npm 0 / OSV 0 |
| 第三方声明证据 | `reports\third-party-crates-windows.json`（75 条）、`reports\third-party-crates.json`、`reports\third-party-crates.txt`、`reports\pnpm-licenses-prod.json` | — |
| 模板可信度证据 | `reports\nsis-template-upstream-ref.txt`（上游模板 32,059 字符）+ 逐行 diff（39 行，全在 INSTALLDIR hunk） | — |
| M4 旧包备份（S1 夹具） | `reports\m4-setup-legacy.exe` | 1,298,696 B / SHA256 `F8B5B902412567B9D2DE9B75F0E20395264251EB9A25B5D3A1844399CE7D96CD` |

**M5 轮的关键裁决**（详见 `docs\m5-acceptance.md`）：

- **改默认安装路径只能用官方 `bundle.windows.nsis.template`**：
  `installerHooks` 改不了 `.onInit` 之前的行为（钩子在页面之后才跑），
  而 NSIS **禁止宏重定义**（`SetContext`）与**禁止函数重定义**（`RestorePreviousInstallLocation`）——两条路实测均退出码 1。
- **模板来源**：上游 `tauri-v2.12.0` 的 `template.nsi` 在 GitHub 上 404，
  改从**本地 CLI 原生模块二进制**（16,130,560 B）里提取 UTF-8 连续字符串，
  边界 = `Unicode true`（偏移 12,160,594）→ 最后一个 `CreateOrUpdateDesktopShortcut` 后的 `FunctionEnd`（12,193,630），共 33,036 字符。
  **CLI 升级后必须重新提取并重打补丁。**
- **路径策略语义**：① 先 `Call RestorePreviousInstallLocation` → 已有安装沿用原路径（原地覆盖）；
  ② 仍是占位符 → `GetLogicalDrives() & 8` 判 D 盘，有则 `D:\Program Files\fluxmindmap`，无则 `C:\Program Files\fluxmindmap`；
  ③ 目录由 `SetOutPath $INSTDIR` 自动新建。
- **`installMode` 保持 `currentUser` 不动**（用户只要求改路径）。
- **供应链路线**：`pnpm audit` 改用 npmjs 官方源（单次 `--registry`，不动用户全局配置）；
  `cargo audit` 因 GitHub advisory-db 直连被重置而**永久不可用**，改用 **OSV API** 覆盖 Windows 目标全部 75 个 crate。
- **§7 选 `embedBootstrapper`**（不选 127 MB 的 `offlineInstaller`）：
  已装 WebView2 的机器可完全离线安装；将来做全离线变体只需改一个字段再重打包。

## 4. 关键实现决定（沿用，别推翻）

| 决定 | 理由 |
|---|---|
| 文件读写走**自定义 Tauri command + `std::fs`** | `tauri-plugin-fs` 有路径作用域限制，用户在系统对话框里选的路径不在作用域内 |
| 打开文件用内核的 `map.refresh(data)` | 内核自带的整文档替换入口，会清选中/退焦模式/重建全部节点 |
| 原生菜单的**加速键要在前端 `keydown` 再接一遍** | WebView2 宿主里父窗口菜单收不到 `WM_KEYDOWN`，WebView2 还会吞 Ctrl+N |
| base64 **自实现**，不引依赖 | 减少供应链面 |
| 插图用 `map.currentNode` 元素本身 | 绕开内核 API 的限制 |
| **不覆盖共享 NSIS 缓存**（`%LOCALAPPDATA%\tauri\NSIS` = NSIS 3.11） | 同机 sigma-file-manager 等项目依赖这份 3.11，顶掉会连累它们 |
| **Tauri CLI 降到 2.12.0**（不是 2.13.0） | 2.13 要 NSIS 3.13，本机只有 3.11；GitHub release 直连实测 ≈15 KB/s；降到 2.12 后打包**全程零下载** |
| **自定义 NSIS 模板入库版本管理** | Tauri v2 改默认安装路径只有这一条路；模板与补丁必须随仓库走，别只活在某台机器上 |
| 内核 `vendor\mind-elixir` 一行不改 | MIT 义务简单、升级成本可控 |
| `.fmm` **不注册 `.json`** | 注册 `.json` 会劫持系统所有 JSON 文件 |
| 第三方声明**随程序安装**而不是塞进许可证页 | NSIS 字符串上限 8192 字节，249 KB 塞不进去 |

## 5. 证据路径（全部在仓库内，可直接回读；根目录 `F:\soft\00selfmade\FluxMindmap\`）

| 内容 | 路径 |
|---|---|
| **M5 轮完整验收记录** | `docs\m5-acceptance.md` |
| **M5 轮交接台账（本文件）** | `docs\handoff-m5.md` |
| 签名前检查清单（已按 M5 更新） | `docs\m4-presigning-checklist.md` |
| M5 十三项安装验收读数 | `reports\m5-install-verify.jsonl`（`total=13, failed=0`） |
| M5 验收脚本 | `reports\m5-install-verify.ps1` |
| 安装器页面抓屏脚本 | `reports\capture-m5-installer.ps1` |
| 画面证据 | `reports\m5-installer-page0-welcome.png`、`reports\m5-installer-page1-license.png`、`reports\m5-installer-page2-dir.png`、抓屏日志 `reports\m5-installer-capture.log` |
| 上游模板参考件 + 差异 | `reports\nsis-template-upstream-ref.txt`（差异明细见 `docs\m5-acceptance.md` §2.3） |
| 第三方声明清单 | `reports\third-party-crates-windows.json`（75 条）、`reports\third-party-crates.json`、`reports\third-party-crates.txt` |
| npm 审计 | `reports\audit-pnpm-prod.json`、`reports\audit-pnpm-full.json`、`reports\pnpm-licenses-prod.json` |
| Rust 依赖与漏洞 | `reports\cargo-tree-windows.txt`（733 行）、`reports\osv-crates.json`、`reports\osv-summary.txt`（`OSV_VULN_COUNT=0`、`OSV_BATCH_ERRORS=0`）、`reports\cargo-audit.json`（失败原文） |
| 构建日志 | `reports\build-m5.log`、`build-m5b.log`、`build-m5c.log`、`build-m5d.log`（最终成功那次 = `build-m5d.log`） |
| 生成的安装器脚本（自检对象） | `src-tauri\target\release\nsis\x64\installer.nsi` |
| NSIS 卸载钩子 / 模板 | `src-tauri\nsis-hooks.nsh`、`src-tauri\nsis-template.nsi` |
| M4 九项安装验收读数 | `reports\m4-install-verify.jsonl`（`total=9, failed=0`） |
| M1/M2/M3 验收读数 | `reports\m1-verify.jsonl`、`reports\m2-verify.jsonl`、`reports\m3-verify.jsonl` |
| 里程碑与路线总台账 | `docs\target-windows-app.md`（§5 里程碑表已更新为 M0–M5 全绿，新增 §13 M5 收口） |
| 阶段二 Rust 核心可行性 | `docs\feasibility-rust-rewrite.md` |

## 6. 工具坑（本轮新增 + 沿用，都会再踩）

**M5 轮新增**：

1. **`bundle.resources` 用 `[{src,target}]` 对象数组 → schema 报** `not valid under any of the schemas listed in the 'anyOf'`。
   Tauri v2 只收**路径数组**或**源→目标映射**（`{"../X": "X"}`）。
2. **`bundle` 内的相对路径以 `src-tauri` 为基准**（不是仓库根）。
3. **NSIS `File` 不能出现在顶层**，只能出现在 Section / Function 内
   （`Error: command File not valid outside Section or Function`）。
4. **NSIS `LicenseData` 是【编译期】指令**——makensis 编译时就把文件读进安装包文本表，
   所以它必须指向**构建机上存在的文件**，不能用运行期的 `$PLUGINSDIR`
   （`LicenseData: open failed "$PLUGINSDIR\license.txt"` / `Error in macro MUI_PAGEDECLARATION_LICENSE`）。
   ⇒ **上游模板不需要任何许可证相关补丁。**
5. **NSIS 不允许宏重定义 / 函数重定义**（`SetContext`、`RestorePreviousInstallLocation` 都试过，均退出码 1）。
6. **NSIS 字符串上限 8192 字节**。
7. **`pnpm audit` 在 npmmirror 源报 `ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`**（退出码 1、stdout 空）——**不是漏洞**。
8. **`cargo audit` 在本机永久失败**（GitHub advisory-db 直连被 TLS 重置）——**不是漏洞**。
9. **OSV `querybatch` 一次查 411 个包会超时**（90 s 不够），必须分批（40 个/批）。
10. **可恢复删除的唯一路径是顶层、只带字面目标的 `rm -- "<绝对路径>"`**，
    且必须**单独成一条命令**（混进别的语句会被拦成
    `Windows recoverable-delete plan requires the targets-only trash marker`）。
    注册表键删除用 `reg.exe delete 'HKCU\…' /f`。
11. **PrintWindow 抓屏要按 `GetDpiForWindow` 换算位图尺寸**（本机 DPI 168 / scale 1.75，
    逻辑 477×391 → 位图 835×684），否则只截到窗口左上角一块。
12. **本机 `git push` 必须显式换 openssl 后端**：用户全局配的 `http.sslBackend=schannel`
    经本地代理 `127.0.0.1:7897`（verge-mihomo）握手必失败
    （`schannel: failed to receive handshake, SSL/TLS connection failed`，退出码 128）；
    加 `-c http.sslBackend=openssl` 后一次成功（TLSv1.3，证书校验 0）。
    而**直连**（`-c http.proxy= -c https.proxy=`）反而在 connect 阶段挂死。
    ⇒ 标准写法：`git -C <repo> -c http.sslBackend=openssl push origin main`；
    回读远端同理加 `-c http.sslBackend=openssl ls-remote`。
    ⚠ openssl 路线**偶发** `TLS connect error: error:0A000126:SSL routines::unexpected eof while reading`
    （= 代理侧断链，不是仓库问题）→ **重试一次通常即成功**；必要时同命令连试 3–5 次。
    证据：`reports/git-push-debug.log`（`GIT_CURL_VERBOSE=1` 抓的 CONNECT/TLS/POST 全过程）。

**沿用**：

13. **本机 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 对 WebView2 158 不生效**；
    要开 CDP 调试端口只能改 `tauri.conf.json` 加 `additionalBrowserArgs` 重新构建，
    而重新构建出来的二进制与交付包内那份**字节不同** ⇒ 等于拿另一个文件在验收。
    ⇒ 用「真实安装件 + PrintWindow 像素 + 画布哈希对比」取证。
14. **包内 exe ≠ `target\release\fluxmindmap.exe`**（字节数相同、内容不同）。
    判定交付物一致性只能拿**包内 payload** 比（7-Zip 抠出来求哈希）。
15. **NSIS 钩子必须挂 `POSTUNINSTALL`**（挂 `PREUNINSTALL` 的话，后面的 `APP_UNASSOCIATE` 会把键又建回来）。
16. **卸载钩子的判据要看「还原后的默认值」，不能只看「备份值」**（M4 坑，见 `docs\handoff-m4.md` §3）。
17. **夹具别写 `style.color`**（Latte 主题根节点是深底白字）。
18. **`cdp-eval.cjs` 会对返回值再 `JSON.stringify` 一次**，CDP 表达式必须返回对象。
19. **PowerShell 里的 `Remove-Item` 被本机硬安全策略拦**；`foreach (...) { } | Out-File` 是语法错（语句不能直接接管道）。
20. **cargo 没有 rustup shim**：每个新 shell 都要设 `CARGO_HOME=C:\Users\Duanyi\.cargo`、
    `RUSTUP_HOME=C:\Users\Duanyi\.rustup`，并把
    `C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin` **前置**进 PATH。
    全局 `C:\Users\Duanyi\.cargo\bin\tauri.exe` **已损坏**，Tauri CLI 一律走 `pnpm exec tauri`。
    cargo 的 `failed to save last-use data / file is not a database` 是缓存告警，不影响构建。
21. **别用 `Set-Location` 进目录**（会被安全策略拦）；用 `git -C` / `pnpm -C` / `cargo --manifest-path`。
22. **NSIS 缓存是共享的**：`%LOCALAPPDATA%\tauri\NSIS`（本机 = 3.11）。改版本前先想清楚会不会顶掉别人的。

## 7. 已验证 / 推断 / 未验证

### 已验证（本机实测，有逐字读数）

- **安装包默认路径策略三条语义全部成立**：
  已有安装 → `movedToFreshDir=false`（原地覆盖）；
  全新安装 → `D:\Program Files\fluxmindmap` 且目录自动新建；
  卸载后重装 → 仍是同一路径。
- **十三项真机验收全过**（`reports\m5-install-verify.jsonl`，`total=13, failed=0`）：
  包存在/哈希、包内 10 项、S1 夹具、原地覆盖、清场、D 盘落位、重装同路径、
  安装 exe == 包内 payload、第三方声明随装、开始菜单快捷方式、卸载器、
  `.fmm` 注册表关联（open = `D:\Program Files\fluxmindmap\fluxmindmap.exe "%1"`）、
  双击 `.fmm` 真被打开（窗口标题 `tmp-m5-open.fmm — FluxMindmap`，pid 170424）。
- **安装器三页像素证据**：欢迎页正常；**许可证页显示 MIT 全文**；
  **目录页默认路径 = `D:\Program Files\fluxmindmap`**。
- **npm 供应链 0 漏洞**（prod 与全量，官方源）；**Rust Windows 目标 75 个 crate 经 OSV 查 0 漏洞、0 批次错误**。
- **第三方声明**：仓库根 249,570 B / 4,609 行；安装后落在 `<installDir>` 且字节数一致；卸载随目录删除。
- **WebView2**：包内含 bootstrapper；`embedBootstrapper` + `"/silent"` 已进生成的 installer.nsi；
  本机 WebView2 已存在（pv 158.0.4370.61）⇒ 安装不联网。
- **模板可信度**：本仓模板 vs 上游模板逐行 diff = **39 行，全部在 INSTALLDIR 一处 hunk + 4 行注释**。

### 推断（有间接证据，但没直接量到）

- 「安装器里 `LicenseData` 是编译期读文件」——**已由两次 makensis 报错 + 许可证页像素证据证实**，不再是推断。
- 「C 盘回落分支可用」——`GetLogicalDrives() & 8` 的位掩码逻辑是标准做法，
  但**本机有 D 盘，该分支未在真机上跑过**（见未验证项）。

### 未验证 / 未做（**不得当成已验**）

1. **代码签名**：无证书，交付未签名包；SmartScreen 会提示「未知发布者」。
2. **无 D 盘机器的回落分支**未在真机上跑过；`currentUser` 模式下标准用户写 `C:\Program Files` 的权限问题未验。
3. **「无 WebView2 且无网」的整段安装**未实测（`embedBootstrapper` 只保证已装 WebView2 的机器可完全离线装）。
4. **多机 / 多版本 Windows 矩阵**（只在本机一台 build 26300 上验过）。
5. **真人手点**：系统「打开 / 保存」对话框、`Ctrl+V` 粘贴图片、资源管理器拖入。
6. **高 DPI 多显示器**、几百节点以上**大导图性能**。
7. **单实例**：未引入 `tauri-plugin-single-instance`，双击第二个 `.fmm` 会开第二个进程。
8. **CDP 功能回归未在安装版上跑**（原因见 §6.12）；M1/M2/M3 的功能回归沿用各自验收读数；
   本轮前端产物 hash 与 M3 一致、Rust 代码未改。
9. **NSIS 钩子的第三条分支**（`.fmm` 原本属于**别的程序**）只有代码推理，**未真机验证**。
10. **无 git tag、无 GitHub Release、无 `tauri-updater` 自动更新通道**。

## 8. 下阶段计划（按优先级）

1. **拿证书 → 签名**：`tauri.conf.json` 填 `bundle.windows.certificateThumbprint` 等四项 → Tauri 签包内二进制 →
   再用 `signtool` 签 setup.exe 本体 → `signtool verify /pa /v` 验时间戳 → **回归重跑 `reports\m5-install-verify.ps1`**。
2. **补两项真机验证**：① 无 D 盘（或禁用 D 盘）的机器上跑一遍，确认回落 `C:\Program Files\fluxmindmap`；
   ② 干净虚拟机上跑一遍无 WebView2 的安装路径。
3. **真人手测清单**（§7.5–7.6）：系统打开/保存对话框、粘贴图片、拖入、高 DPI 多屏、大导图。
4. **发布**：git tag + GitHub Release + `tauri-updater`（`bundle.createUpdaterArtifacts`）。
5. **可选**：单实例插件、MSIX/MSI 打包（若要 Store 或企业分发）。
6. **阶段二（Rust 数据核心）**——**需要用户拍板才启动**，见 `docs\feasibility-rust-rewrite.md`。

## 9. 待用户裁决

1. **是否采购代码签名证书**？不签的话对外分发时 SmartScreen 必拦（用户要点「更多信息 → 仍要运行」）。
2. **是否启动阶段二（Rust 数据核心）**？
3. （新增）**是否把默认安装路径从 `currentUser` 改成 `perMachine`**？
   现状是 `currentUser` + 自定义路径 `D:\Program Files\fluxmindmap`。
   标准用户写 `Program Files` 可能没权限而回落；改 `perMachine` 会触发 UAC 弹窗。
   用户只要求改路径，本轮**未动 installMode**，等裁决。

## 10. git 状态（本轮收口时）

```
分支：main
远端：origin/main —— M1–M5 均已推送；本轮收口时 origin/main == 本地 HEAD（`0  0`）
推送方式（本机唯一可行写法）：`git -C <repo> -c http.sslBackend=openssl push origin main`
                      —— schannel 后端经代理必失败、直连必挂死，见 §6 坑 12
推送核验（实测口径）：`git -C <repo> -c http.sslBackend=openssl ls-remote origin refs/heads/main`
                      返回的 sha 与本地 HEAD 一致；
                      `git rev-list --left-right --count origin/main...main` = `0  0`
                      —— 远端 head 具体 sha 以 `git ls-remote` 实时回读为准，不在本文件写死
                      （会随本文件自身提交而变）
本轮改动文件：
  A reports/git-push-debug.log               —— git push 的 GIT_CURL_VERBOSE 全过程取证
  M .gitignore                          —— 忽略 reports/tmp-m5-*
  M src-tauri/tauri.conf.json            —— 加 bundle.licenseFile / bundle.resources / nsis.template / webviewInstallMode
  A src-tauri/nsis-template.nsi          —— 自定义 NSIS 模板（上游 + INSTALLDIR 补丁）
  A THIRD-PARTY-NOTICES.txt              —— 第三方声明 249,570 B
  A reports/m5-install-verify.ps1 / .jsonl / m5-verify-run.log / m5-artifact-readings.txt
  A reports/capture-m5-installer.ps1 / m5-installer-capture.log / m5-installer-page*.png
  A reports/m4-setup-legacy.exe          —— S1 夹具（M4 旧安装包备份）
  A reports/audit-pnpm-prod.json / audit-pnpm-full.json / pnpm-licenses-prod.json
  A reports/cargo-audit.json / osv-crates.json / osv-summary.txt / cargo-tree-windows.txt
  A reports/third-party-crates*.json / third-party-crates.txt
  A reports/nsis-template-upstream-ref.txt
  A reports/build-m5*.log
  A docs/m5-acceptance.md / docs/handoff-m5.md
  M docs/m4-presigning-checklist.md      —— §0/§4/§5/§6/§7/§11 按 M5 更新
  M docs/target-windows-app.md           —— 里程碑表 + §13 M5 收口
  M docs/handoff-m4.md                   —— 顶部加「本文件已由 handoff-m5 接手」指针
```
