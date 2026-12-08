# M4 · 签名前检查清单（pre-signing checklist）

> **用途**：给代码签名（Authenticode）之前逐条过的检查表。
> **判定原则**：每条要么给出**实测读数**，要么明确写「未做 / 待办」——不写「应该没问题」。
> **本轮实测日期**：2026-12-08（M4 首轮）／**2026-12-08 M5 轮补齐**。
> **被检产物**：`src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe`。
> **M5 轮更新说明**：§0 / §4 / §5 / §6 / §7 / §11 已按 M5 轮实测读数改写；
> M5 轮的完整验收记录见 `docs\m5-acceptance.md`，交接台账见 `docs\handoff-m5.md`。

---

## 0. 产物标识

| 项 | 实测读数（M5 轮最终包） |
|---|---|
| 安装包路径 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` |
| 安装包大小 | **3,059,638 B**（2.92 MiB） |
| 安装包 SHA256 | `5B44C95F14565951B710B3EFD20E46A42FE3B7534A337A6C084DCFC1549B0819` |
| 安装包 mtime | 2026-12-08 21:59:30 |
| 包内文件 | 10 项：`fluxmindmap.exe`、`uninstall.exe`、`THIRD-PARTY-NOTICES.txt`、`$TEMP\MicrosoftEdgeWebview2Setup.exe`、`$PLUGINSDIR\{System.dll, modern-wizard.bmp, nsDialogs.dll, nsis_tauri_utils.dll, StartMenu.dll, NSISdl.dll}` |
| 包内安装后的 exe SHA256 | `F1C7BCCD0D7C7FB8742AEE546511E2D344FE47B7C19678C9C2DCB9FC9B37B9F7` |
| 包内无 `.pdb` | ✅ 已确认（无调试符号泄漏） |
| 与 M4 旧包对比 | 旧包 1,298,696 B / SHA256 `F8B5B902412567B9D2DE9B75F0E20395264251EB9A25B5D3A1844399CE7D96CD`（备份在 `reports\m4-setup-legacy.exe`，M5 轮用作「已有安装」夹具） |

> **注**：`src-tauri\target\release\fluxmindmap.exe` 的 SHA256 与**包内 payload 不同但字节数相同**
> ——打包流程在 makensis 取样之后又改写了 release 目录里的 exe。
> 这是事实、不是缺陷。**判定交付物一致性的唯一准则是「安装出来的 exe == 安装包内那份」**，
> 见 `reports\m5-install-verify.ps1` 的 `installed-exe-matches-payload` 项（已用 7-Zip 抠包内 payload 比对，PASS）。

## 1. 版本号一致性

四处必须完全一致，否则升级链会断：

| 位置 | 实测 |
|---|---|
| `package.json` → `version` | 0.1.0 ✅ |
| `src-tauri\Cargo.toml` → `version` | 0.1.0 ✅ |
| `src-tauri\tauri.conf.json` → `version` | 0.1.0 ✅ |
| 安装后 exe → `FileVersion` / `ProductVersion` | 0.1.0 / 0.1.0 ✅ |

其余元数据：exe `CompanyName=kizemo`、`ProductName=FluxMindmap`（来自 Cargo.toml 的 authors/product）。
**待办（发布前）**：确认 `CompanyName` 用的是公司法定名称，而不是个人 ID。

## 2. 交付版洁净度（不能带调试后门）

| 检查 | 实测 | 结论 |
|---|---|---|
| 交付版是否监听 9222（CDP 调试端口） | 安装后的 exe 直接启动后 `Get-NetTCPConnection -LocalPort 9222` → 0 个监听 | ✅ 无调试端口 |
| 前端是否为 production 构建 | `vite build` 产物 `index-CpMBpEYs.js`(133,924 B) + `index-BO7lHTSy.css`(18,751 B)，无 sourcemap 文件 | ✅ |
| 是否依赖 dev server | 无（`frontendDist` 指向 `../dist`，交付包内嵌静态资源） | ✅ |
| 验收用的 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` | 只在回归脚本的**进程环境变量**里临时注入，不写进任何配置或代码 | ✅ 交付版不受影响 |

## 3. 源码 / 路径 / 密钥泄漏

在 `dist\assets\*` 里扫开发机绝对路径与本地地址：

```
Select-String -Path dist\assets\*.js -Pattern 'F:\soft','C:\Users','localhost:1420','127.0.0.1'
→ hits = 0
```

✅ 未泄漏。**未做**：对安装包整体做一次字符串扫描（`strings` 类）以确认没有 `.map` 源文件与 pdb 路径；
本轮只做了前端产物级扫描 + 包内文件清单核对（清单里没有 `.map`/`.pdb`）。

## 4. 许可证与第三方声明 ✅ **M5 轮已补齐**

| 项 | 实测 |
|---|---|
| 内核 `vendor\mind-elixir` | `LICENSE` = **MIT License, Copyright (c) 2019 DjZhou** |
| 前端运行时依赖 | `@tauri-apps/api@2.13.0`（Apache-2.0 OR MIT）、`@tauri-apps/plugin-dialog@2.9.0`（MIT OR Apache-2.0） |
| 内核代码改动 | **零改动**（vendor 目录原样保留，MIT 义务满足：保留版权声明与许可全文） |
| **第三方声明文件** | ✅ **已生成**：`THIRD-PARTY-NOTICES.txt`（仓库根），**249,570 B / 4,609 行 / UTF-8 无 BOM** |
| 声明内容 | Windows 目标依赖树去重后的 **75 个 crate** 清单（名称/版本/许可/仓库）+ **49 组去重许可证全文** + npm 2 个 prod 包 + mind-elixir（MIT） |
| **打进安装包** | ✅ `bundle.resources` = `{ "../THIRD-PARTY-NOTICES.txt": "THIRD-PARTY-NOTICES.txt" }`；实测安装后落在 `<installDir>\THIRD-PARTY-NOTICES.txt`，**249,570 B**；卸载时随目录一并删除 |
| **安装器许可证页** | ✅ 走 `bundle.licenseFile` = `../LICENSE`（MIT，1,084 B）。**像素证据**：`reports\m5-installer-page1-license.png` 上能读到 MIT 全文 |
| 证据文件 | `reports\third-party-crates-windows.json`（75 条）、`reports\third-party-crates.json`、`reports\third-party-crates.txt`、`reports\pnpm-licenses-prod.json` |

> **为什么第三方声明不放在许可证页**：NSIS 字符串上限 **8192 字节**，249 KB 塞不进去。
> 许可证页放 MIT `LICENSE`，第三方声明随程序安装到程序目录。

## 5. 依赖与供应链 ✅ **M5 轮已补齐**

| 项 | 实测 |
|---|---|
| Tauri CLI | **2.12.0（devDependency，已 pin 死版本）**——刻意降级，原因见 §9 |
| 打包器 NSIS | 本机缓存 NSIS **3.11**（`C:\Users\Duanyi\AppData\Local\tauri\NSIS`），makensis 全程**零联网** |
| Rust 工具链 | stable-x86_64-pc-windows-msvc（`RUSTUP_HOME=C:\Users\Duanyi\.rustup`） |
| `pnpm audit --prod` | ✅ **0 漏洞**（info/low/moderate/high/critical 全 0；prod 依赖 2 个）。证据 `reports\audit-pnpm-prod.json` |
| `pnpm audit`（全量） | ✅ **0 漏洞**（依赖 57 个，其中 devDependencies 55）。证据 `reports\audit-pnpm-full.json` |
| Rust 依赖树漏洞扫描 | ✅ **0 漏洞**。Windows 目标树 733 行 → 去重 **75 个 crate** → OSV `querybatch` 分批 40 个/批全部成功：**OSV_VULN_COUNT=0、OSV_BATCH_ERRORS=0**。证据 `reports\osv-crates.json`、`reports\osv-summary.txt`、`reports\cargo-tree-windows.txt` |
| `cargo audit` | ⚠️ **不可用**：拉 RustSec advisory-db 时 GitHub 直连被 TLS 重置（`Transport handshake failed … connection reset`）——**这不是「查了没漏洞」**。已用 OSV API 覆盖同一批 75 个 crate 代替。失败原文存 `reports\cargo-audit.json` |
| lockfile | `pnpm-lock.yaml` 已随 CLI 版本变更更新并入库 |

> **两个「源」问题要记**：① 本机默认 registry 是 `https://registry.npmmirror.com`，
> 该镜像**没有 audit 端点**（`ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`、退出码 1、stdout 空），
> 故单次 `--registry https://registry.npmjs.org` 覆盖（**不改用户全局配置**）；
> ② 本机到 GitHub 直连不通，RustSec 库拉不下来。

## 6. 安装器行为验收 ✅ **M5 轮重跑并扩充到 13 项**

脚本：`reports\m5-install-verify.ps1` → 读数：`reports\m5-install-verify.jsonl`（**13/13 通过，failed=0**）。

| 项 | 读数 | 结论 |
|---|---|---|
| 安装器存在 | 3,059,638 B / SHA256 `5B44C95F…B0819` | ✅ |
| 包内清单 | 10 项，含 WebView2 bootstrapper 与 `THIRD-PARTY-NOTICES.txt` | ✅ |
| 「已有安装」夹具 | 用 M4 旧包备份 `reports\m4-setup-legacy.exe` 真装一次造现场 | ✅ 夹具是自造的，不是手写注册表 |
| **已有安装 → 覆盖装在原路径** | `movedToFreshDir=false`，装完仍在 `C:\Users\Duanyi\AppData\Local\FluxMindmap` | ✅ |
| 卸载清场 | 退出码 0；目录消失；注册表安装目录键清空 | ✅ |
| **全新安装 → D 盘默认路径** | `actualDir = expectedDir = D:\Program Files\fluxmindmap`；`driveDExists=true`；`dirExists=true` | ✅ |
| 卸载后重装 → 同一路径 | `dirBefore = dirAfter = D:\Program Files\fluxmindmap` | ✅ |
| 安装出的 exe == 包内 payload | 两边 SHA256 均 `F1C7BCCD…B9F7` | ✅ |
| 第三方声明随程序安装 | `<installDir>\THIRD-PARTY-NOTICES.txt` = 249,570 B | ✅ |
| 开始菜单快捷方式 | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\FluxMindmap.lnk` | ✅ |
| 卸载器存在 | `<installDir>\uninstall.exe` | ✅ |
| `.fmm` 注册表关联 | `HKCU\Software\Classes\.fmm` → progId `FluxMindmap Map` → open = `<installDir>\fluxmindmap.exe "%1"` | ✅ |
| **双击 `.fmm` 真被打开** | 进程路径 = 安装目录 exe，窗口标题 = `tmp-m5-open.fmm — FluxMindmap`，pid 170424 | ✅ |

**安装路径策略的实现**（自定义 NSIS 模板 `src-tauri\nsis-template.nsi`）：
① 先 `Call RestorePreviousInstallLocation`（沿用上次安装路径 → 原地覆盖升级）；
② 仍是占位符（全新安装）→ `GetLogicalDrives() & 8` 判 D 盘，有则 `D:\Program Files\fluxmindmap`，
无则 `C:\Program Files\fluxmindmap`；③ 目录由 `SetOutPath $INSTDIR` 自动新建。
逐行比对上游模板，**差异只有这一处 hunk + 4 行注释**（见 `docs\m5-acceptance.md` §2.3）。

> `.fmm` 扩展名键在卸载后被清干净，是用 `src-tauri\nsis-hooks.nsh` 的 `NSIS_HOOK_POSTUNINSTALL` 补的。
> 上游 Tauri 的 `APP_UNASSOCIATE` 只删 progid 键、只还原扩展名默认值，**不会删扩展名键**。

## 7. WebView2 运行时策略 ✅ **M5 轮已实施**

| 项 | 实测 |
|---|---|
| `bundle.windows.webviewInstallMode` | **`{ "type": "embedBootstrapper", "silent": true }`**（已接线） |
| schema 合法枚举（实测） | `skip` / `downloadBootstrapper` / `embedBootstrapper` / `offlineInstaller`——**没有 `off`**（本文档旧版写的 `off` 是错的） |
| 生成的 installer.nsi | `!define INSTALLWEBVIEW2MODE "embedBootstrapper"`、`!define WEBVIEW2INSTALLERARGS "/silent"` |
| 包内是否含 bootstrapper | ✅ 含 `$TEMP\MicrosoftEdgeWebview2Setup.exe`；包体 1.24 MiB → **2.92 MiB** |
| 本机 WebView2 运行时 | 已存在（pv 158.0.4370.61）⇒ 安装时**整段跳过**，全程不联网 |
| 无运行时机器 | 走微软 CDN（`https://go.microsoft.com/fwlink/p/?LinkId=2124703`，实测 1 MB / 1.36 s） |
| 全离线变体（一行切换） | `webviewInstallMode.type` 改 `"offlineInstaller"`（微软链接实测可达，约 127 MB / 约 1 分钟）。本轮**未切**（包体会涨到 ~130 MB） |
| **未验** | 「无 WebView2 且无网」的整段安装未实测；已装 WebView2 的机器可完全离线安装这一点由模板的注册表判断保证 |

## 8. 签名本身（本项是当前唯一硬阻塞）

| 项 | 现状 |
|---|---|
| 代码签名证书 | **本机没有**。交付的是**未签名**安装包 |
| 后果 | 用户从网上下载时，SmartScreen 会弹「Windows 已保护你的电脑 / 未知发布者」，需点「更多信息 → 仍要运行」 |
| UAC 提示 | 静默安装实测**无 UAC 弹窗**（默认 `currentUser` 模式；装到 `D:\Program Files\fluxmindmap` 时由目录写权限决定，标准用户可能触发回落） |
| 签名要覆盖的对象 | ①安装包本体 `FluxMindmap_0.1.0_x64-setup.exe` ②包内 `fluxmindmap.exe` |
| Tauri 侧配置 | **未配置** `bundle.windows.certificateThumbprint` / `timestampUrl` / `digestAlgorithm` / `timestampAlgorithm` |

**拿到证书后的标准动作**：
1. 在 `tauri.conf.json` 填 `bundle.windows.certificateThumbprint` 等四项 → Tauri 会给包内二进制签名；
2. 对最终 setup.exe 再跑一次 `signtool sign /fd SHA256 /tr <timestampUrl> /td SHA256 /sha1 <thumb> setup.exe`；
3. 用 `signtool verify /pa /v setup.exe` 验证时间戳与链；
4. 回归跑一遍 `reports\m5-install-verify.ps1`（签名后文件哈希会变，验收脚本的 payload 比对仍成立）。

## 9. 构建环境的一处刻意降级（必读，影响复现）

| 项 | 值 | 原因 |
|---|---|---|
| `@tauri-apps/cli` | **2.12.0**（不是 2.13.0） | 2.13.0 要求 NSIS **3.13**，本机缓存只有 **3.11**；GitHub release 直连实测 ≈15 KB/s（20 s 只下了 308,434 B） |
| 本机 NSIS 缓存 | `C:\Users\Duanyi\AppData\Local\tauri\NSIS` = NSIS 3.11 | **刻意不覆盖**——同机其它项目（sigma-file-manager 等）依赖这份 3.11，顶掉会连累它们 |
| 打包是否联网 | **否**（makensis 直接用缓存 3.11） | 保持离线可复现 |
| 自定义 NSIS 模板 | `src-tauri\nsis-template.nsi`（入库版本管理） | Tauri v2 改默认安装路径**只有**自定义模板这一条路（钩子改不了 `.onInit` 之前的行为；宏/函数重定义被 NSIS 禁止）。模板从本地 CLI 二进制提取，**CLI 升级后需重新提取并重打本补丁** |

> **复现前提**：另一台机器要用 CLI 2.12.0 + NSIS 3.11（或让 2.13.0 能拿到 NSIS 3.13），
> 并按 `docs\m5-acceptance.md` §2.3 重打 INSTALLDIR 补丁。

## 10. 发布与回滚（尚未执行）

| 项 | 现状 |
|---|---|
| Git tag | **无** |
| GitHub Release | **无**（M1–M4 代码与文档均已推送；**尚未打 tag、未建 Release**） |
| 自动更新 | **未接入** `tauri-updater`（`bundle.createUpdaterArtifacts` 未开），客户端无更新通道 |
| 回滚方案 | 卸载器可完整卸载（目录 + 注册表关联全清）；回滚旧版本＝先卸载再装旧包 |

## 11. 本清单**未覆盖**的项（发布前需另开一轮）

1. ~~第三方许可证汇总与安装器内展示（§4）~~ —— ✅ **M5 轮已完成**（`THIRD-PARTY-NOTICES.txt` 249,570 B，随程序安装；许可证页像素证据 PASS）
2. ~~`pnpm audit` / `cargo audit` 供应链扫描（§5）~~ —— ✅ **M5 轮已完成**（npm 官方源 prod/全量均 0；Rust 侧改用 OSV API 覆盖 75 个 Windows 目标 crate，0 漏洞；`cargo audit` 因 GitHub 不通不可用，已记录）
3. ~~离线/弱网机器安装路径（§7）~~ —— ✅ **M5 轮已实施** `embedBootstrapper`（已装 WebView2 的机器可完全离线安装）；**残留**：无 WebView2 且无网的整段安装未实测
4. 代码签名与时间戳（§8）—— **仍待办，唯一硬阻塞**
5. GitHub Release 发布、tag、自动更新通道（§10）
6. 多台真机 / 多版本 Windows（Win10 1809+、Win11）矩阵验证——**本轮只在本机一台 Windows 上验过**
7. 大导图（几百节点以上）性能、高 DPI/多显示器适配、真人手点系统「打开/保存」对话框
8. **无 D 盘机器的 C 盘回落分支未在真机上跑过**（本机有 D 盘）；`currentUser` 模式下标准用户写 `C:\Program Files` 的权限问题未验
