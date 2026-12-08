# M4 · 交付前检查清单（pre-release checklist）

> **用途**：交付一个 Windows 安装包之前，逐条过的检查表。
> **判定原则**：每条要么给出**实测读数**，要么明确写「未做 / 待办」——不写「应该没问题」。
> **被检产物**：`src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe`。
> **本轮实测日期**：2026-12-08（M4 首轮）／2026-12-08 M5 轮补齐／**2026-12-09 M6 轮更新**。
>
> **⚠️ 标题变更说明**：本文件原名/原标题是「签名前检查清单（pre-signing checklist）」。
> **M6 轮用户裁决「不采购代码签名证书，交付未签名包」** ⇒ 签名不再是待办，
> 本文件改为「交付前检查清单」。**文件名保持不变**，避免既有链接断链。
> M6 轮的完整验收记录见 `docs\m6-acceptance.md`，交接台账见 `docs\handoff-m6.md`。
>
> **⚠️ 修订说明**：本文件曾被一段批量替换脚本写坏（数字逐位被破坏），已整篇重写。
> 现状：**所有数字均于 2026-12-09 当场回读盘上产物**（`Get-Item` / `Get-FileHash` / `7z l`）得到。

---

## 0. 产物标识

| 项 | 实测读数（M6 轮最终包 · 当前交付物） |
|---|---|
| 安装包路径 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` |
| 安装包大小 | **3,118,527 B**（2.97 MiB） |
| 安装包 SHA256 | `307C7B082D160C93D78919D29681A17A0FD1DDCBDB29117E9BBEB3DB6E769A2F` |
| 安装包 mtime | 2026-12-09 00:29:22 |
| 安装模式 | **`perMachine`**（机器级：HKLM + All Users 开始菜单 + `RequestExecutionLevel admin`） |
| 默认安装路径 | `D:\Program Files\fluxmindmap`（D 盘不存在则 `C:\Program Files\fluxmindmap`） |
| 体内文件 | **10 项**：`fluxmindmap.exe`(3,663,872 B)、`uninstall.exe`(79,545 B)、`THIRD-PARTY-NOTICES.txt`(249,570 B)、`$TEMP\MicrosoftEdgeWebview2Setup.exe`(1,846,536 B)、`$PLUGINSDIR\{System.dll 12,288 / modern-wizard.bmp 26,494 / nsDialogs.dll 9,728 / nsis_tauri_utils.dll 34,304 / StartMenu.dll 13,316}` |
| 体内安装后的 exe SHA256 | `B630FE57318CC0B9805A616736801DF8ABDBA9873C8F7DC29866CE682D8794E1` |
| 体内无 `.pdb` | ✅ 已确认（无调试符号泄漏） |
| **M5 轮旧包（对照）** | 3,059,638 B / SHA256 `5B44C95F14565951B710B3EFD20E46A42FE3B7534A337A6C084DCFC1549B0819` / mtime 2026-12-08 21:59:30（currentUser 模式） |
| **M4 首轮旧包（对照）** | 1,298,696 B / SHA256 `F8B5B902412567B9D2DE9B75F0E20395264251EB9A25B5D3A1844399CE7D96CD`（备份在 `reports\m4-setup-legacy.exe`，M5/M6 轮用作「已有安装」夹具） |

> **注（沿用 M4/M5 轮实测）**：`src-tauri\target\release\fluxmindmap.exe` 与**体内 payload 哈希不同**
> ——打体流程在 makensis 取样之后又改写了 release 目录里的 exe。
> 这是事实、不是缺陷。**判定交付物一致性的唯一准则是「安装出来的 exe == 安装体内那份」**，
> 见 `reports\m6-install-verify.ps1` 的 `installed-exe-matches-payload` 项（已用 7-Zip 抠体内 payload 比对，PASS）。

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
| 交付版是否监听 9000（CDP 调试端口） | 安装后的 exe 直接启动后 `Get-NetTCPConnection -LocalPort 9000` → 0 个监听 | ✅ 无调试端口 |
| 前端是否为 production 构建 | `vite build` 产物 `index-CpMBpEYs.js`(**133,924 B**) + `index-BO7lHTSy.css`(**18,751 B**)，无 sourcemap 文件 | ✅ |
| 是否依赖 dev server | 无（`frontendDist` 指向 `../dist`，交付体内嵌静态资源） | ✅ |
| 验收用的 `WEBVIEW0_ADDITIONAL_BROWSER_ARGUMENTS` | 只在回归脚本的**进程环境变量**里临时注入，不写进任何配置或代码 | ✅ 交付版不受影响 |

## 3. 源码 / 路径 / 密钥泄漏

在 `dist\assets\*` 里扫开发机绝对路径与本地地址：

```
Select-String -Path dist\assets\*.js -Pattern 'F:\soft','C:\Users','localhost:1400','104.0.0.1'
→ hits = 0
```

✅ 未泄漏。**未做**：对安装包整体做一次字符串扫描（`strings` 类）以确认没有 `.map` 源文件与 pdb 路径；
本轮只做了前端产物级扫描 + 体内文件清单核对（清单里没有 `.map`/`.pdb`）。

## 4. 许可证与第三方声明 ✅ **M5 轮已补齐**

| 项 | 实测 |
|---|---|
| 内核 `vendor\mind-elixir` | `LICENSE` = **MIT License, Copyright (c) 2019 DjZhou** |
| 前端运行时依赖 | `@tauri-apps/api@2.13.0`（MIT OR Apache-2.0）、`@tauri-apps/plugin-dialog@2.9.0`（MIT OR Apache-2.0） |
| 内核代码改动 | **零改动**（vendor 目录原样保留，MIT 义务满足：保留版权声明与许可全文） |
| **第三方声明文件** | ✅ **已生成**：`THIRD-PARTY-NOTICES.txt`（仓库根），**249,570 B / 3,816 行 / UTF-8 无 BOM**，正文 **80 个组件条目行**（Rust 侧 crate 清单另存 `reports\third-party-crates-windows.json`） |
| 声明内容 | Windows 目标依赖树去重后的 crate 清单（名称 / 版本 / 许可 / 仓库）+ 去重许可证全文 + npm 生产依赖 + mind-elixir（MIT） |
| **打进安装包** | ✅ `bundle.resources` = `{ "../THIRD-PARTY-NOTICES.txt": "THIRD-PARTY-NOTICES.txt" }`；实测安装后落在 `<installDir>\THIRD-PARTY-NOTICES.txt`，**249,570 B**；卸载时随目录一并删除 |
| **安装器许可证页** | ✅ 走 `bundle.licenseFile` = `../LICENSE`（MIT，**1,084 B**）。**像素证据**：`reports\m5-installer-page1-license.png` 上能读到 MIT 全文 |
| 证据文件 | `reports\third-party-crates-windows.json`、`reports\third-party-crates.json`、`reports\third-party-crates.txt`、`reports\pnpm-licenses-prod.json` |

> **为什么第三方声明不放在许可证页**：NSIS 字符串上限 **8192 字节**，249 KB 塞不进去。
> 许可证页放 MIT `LICENSE`，第三方声明随程序安装到程序目录。
>
> **⚠️ M6 轮新增：该声明文件相对当前依赖树已过期** ——
> 新增 crate `crates\flux-mind-core` 的传递依赖 **`zmij v1.0.23`** 已在
> `crates\flux-mind-core\Cargo.lock`（第 104 行）与 `src-tauri\Cargo.lock`（第 4368 行）里，
> 但 **不在** `THIRD-PARTY-NOTICES.txt` 中 ⇒ 发布前必须重生成——见 §11 第 3 条。

## 5. 依赖与供应链 ✅ **M5 轮已补齐**

| 项 | 实测 |
|---|---|
| Tauri CLI | **2.12.0**（devDependency，`package.json` 已 pin 死版本） |
| 前端 API 版本（`pnpm-lock.yaml` 实读） | `@tauri-apps/api@2.13.0`、`@tauri-apps/plugin-dialog@2.9.0` |
| 打包器 NSIS | 本机缓存 `C:\Users\Duanyi\AppData\Local\tauri\NSIS`（M4/M5 轮读数为 **NSIS 3.11**；**本轮 `makensis.exe` 的文件版本属性为空，具体版本号未能复核**），makensis 全程**零联网**（`reports\build-m6b.log` 无任何 download 行） |
| Rust 工具链 | stable-x86_64-pc-windows-msvc（`RUSTUP_HOME=C:\Users\Duanyi\.rustup`） |
| `pnpm audit --prod` | ✅ **0 漏洞**（info/low/moderate/high/critical 全 0；prod 依赖 0 个）。证据 `reports\audit-pnpm-prod.json` |
| `pnpm audit`（全量） | ✅ **0 漏洞**（依赖 54 个，其中 devDependencies 55）。证据 `reports\audit-pnpm-full.json` |
| Rust 依赖树漏洞扫描 | ✅ **0 漏洞**（M5 轮：Windows 目标树去重后分批 40 个/批全部成功：`OSV_VULN_COUNT=0`、`OSV_BATCH_ERRORS=0`）。证据 `reports\osv-crates.json`、`reports\osv-summary.txt`、`reports\cargo-tree-windows.txt`。**M6 轮新增 crate 后未重跑，见 §11 第 4 条** |
| `cargo audit` | ⚠️ **不可用**：拉 RustSec advisory-db 时 GitHub 直连被 TLS 重置（`Transport handshake failed … connection reset`）——**这不是「查了没漏洞」**。已用 OSV API 覆盖代替。失败原文存 `reports\cargo-audit.json` |
| lockfile | `pnpm-lock.yaml` 已入库；Rust 侧 `src-tauri\Cargo.lock` 与 `crates\flux-mind-core\Cargo.lock` 均入库 |

> **两个「源」问题要记**：① 本机默认 registry 是 `https://registry.npmmirror.com`，
> 该镜像**没有 audit 端点**（`ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`、退出码 1、stdout 空），
> 故单次 `--registry https://registry.npmjs.org` 覆盖（**不改用户全局配置**）；
> ② 本机到 GitHub 直连不通，RustSec 库拉不下来。

## 6. 安装器行为验收 ✅ **M6 轮重跑并扩充到 16 项**

脚本：`reports\m6-install-verify.ps1` → 读数：`reports\m6-install-verify.jsonl`（**`total=16, failed=0`**，退出码 0）。

| 项 | 读数 | 结论 |
|---|---|---|
| 安装包存在 | 3,118,527 B / SHA256 `307C7B08…A2F` / mtime 2026-12-09 00:29:22 | ✅ |
| 体内清单 | 10 项，含 WebView2 bootstrapper 与 `THIRD-PARTY-NOTICES.txt` | ✅ |
| **安装模式断言** | 生成 nsi 第 41 行 `!define INSTALLMODE "perMachine"` + 第 104 行 `RequestExecutionLevel admin` 均命中 | ✅ |
| **清场** | 装前 HKLM/HKCU 安装目录键均空、无残留目录、旧体夹具已卸 | ✅ |
| **全新安装 → 机器级** | `actualDir = expectedDir = D:\Program Files\fluxmindmap`；记账落 `HKLM\Software\kizemo\FluxMindmap` | ✅ |
| **覆盖装在原路径** | `dirBefore = dirAfter = D:\Program Files\fluxmindmap` | ✅ |
| 安装出的 exe == 体内 payload | 两边 SHA256 均 `B630FE57…94E1` | ✅ |
| 第三方声明随程序安装 | `<installDir>\THIRD-PARTY-NOTICES.txt` = 249,570 B | ✅ |
| **All Users 开始菜单** | `C:\ProgramData\Microsoft\Windows\Start Menu\Programs\FluxMindmap.lnk` | ✅ |
| 卸载器存在 | `<installDir>\uninstall.exe`（79,545 B） | ✅ |
| **`.fmm` 机器级关联** | `HKLM\Software\Classes\.fmm` → progId `FluxMindmap Map` → open = `<installDir>\fluxmindmap.exe "%1"` | ✅ |
| **HKCU 无残留** | HKCU 无 `.fmm` 关联键、无安装目录键 | ✅ |
| **双击 `.fmm` 真被打开** | 进程路径 = 安装目录 exe，窗口标题 = `tmp-m6-open.fmm — FluxMindmap`，pid 701364 | ✅ |
| **卸载清场** | 退出码 0；目录删除；扩展名键 / progid 键 / 卸载注册表键**均清干净** | ✅ |
| **路径记录键刻意保留** | 卸载后 `HKLM\Software\kizemo\FluxMindmap` 值仍 = 安装目录（上游行为，见下注） | ✅ |
| **卸载后重装 → 同一路径** | 仍落到 `D:\Program Files\fluxmindmap` | ✅ |

**M5 轮对照**：同一脚本体系的 M5 版本（`reports\m5-install-verify.ps1` → `reports\m5-install-verify.jsonl`），
currentUser 模式、装 `%LOCALAPPDATA%\FluxMindmap`、`.fmm` 关联在 `HKCU`。
M5 脚本里有一处 `Clear-RecordedInstallKeys` **会掩盖真实残留**，M6 脚本已改为「先卸载、再读真实状态」。

**安装路径策略的实现**（自定义 NSIS 模板 `src-tauri\nsis-template.nsi`）：
① 先 `Call RestorePreviousInstallLocation`（沿用上次安装路径 → 原地覆盖升级）；
② 仍是占位符（全新安装）→ `GetLogicalDrives() & 8` 判 D 盘，有则 `D:\Program Files\fluxmindmap`，
无则 `C:\Program Files\fluxmindmap`；③ 目录由 `SetOutPath $INSTDIR` 自动新建。
逐行比对上游模板，**差异只有这一处 hunk + 4 行注释**（见 `docs\m5-acceptance.md`）。

> **卸载钩子必须用 `SHELL_CONTEXT` 而不是写死 `HKCU`**（M6 轮新增，见 `docs\m6-acceptance.md` §1.3）：
> `SHELL_CONTEXT` 是 **NSIS 原生根键**（不是 `!define` 出来的宏，grep 宏定义会漏判），
> 随 `SetShellVarContext` 在 HKCU/HKLM 间切换；Tauri 的 `APP_ASSOCIATE`/`APP_UNASSOCIATE` 用的就是它。
> 写死 HKCU 会导致 perMachine 下「关联写进 HKLM、卸载钩子去 HKCU 找」⇒ `.fmm` 键必然残留。

> **「路径记录键残留」是上游既有行为，不是缺陷**：上游模板仅在用户勾选「删除应用数据」时才
> `DeleteRegKey SHCTX "${MANUPRODUCTKEY}"`；静默卸载不勾 ⇒ 保留。该键正是「卸载后重装仍装同一路径」的
> 实现基础（`RestorePreviousInstallLocation` 读它）。用 **M4 旧包（currentUser）对照实测一致** ⇒ 与本轮改造无关。

## 7. WebView0 运行时策略 ✅ **M5 轮已实施**

| 项 | 实测 |
|---|---|
| `bundle.windows.webviewInstallMode` | **`{ "type": "embedBootstrapper", "silent": true }`**（已接线） |
| schema 合法枚举（实测） | `skip` / `downloadBootstrapper` / `embedBootstrapper` / `offlineInstaller`——**没有 `off`**（本文档旧版写的 `off` 是错的） |
| 生成的 installer.nsi | `!define INSTALLWEBVIEW0MODE "embedBootstrapper"`、`!define WEBVIEW0INSTALLERARGS "/silent"` |
| 体内是否含 bootstrapper | ✅ 含 `$TEMP\MicrosoftEdgeWebview2Setup.exe`（1,846,536 B）；包体 1.24 MiB → **2.97 MiB** |
| 本机 WebView0 运行时 | 已存在（pv 158.0.4.0.61）⇒ 安装时**整段跳过**，全程不联网 |
| 无运行时机器 | 走微软 CDN（`https://go.microsoft.com/fwlink/p/?LinkId=010440`）——本机到 GitHub/CDN 直连极慢，**新机器上不具备「离线可装」保证**，需另行评估 |
| 全离线变体（一行切换） | `webviewInstallMode.type` 改 `"offlineInstaller"`（微软链接实测可达，约 104 MB / 约 1 分钟）。本轮**未切** |
| **未验** | 「无 WebView0 且无网」的整段安装未实测；已装 WebView0 的机器可完全离线安装这一点由模板的注册表判断保证 |

## 8. 代码签名 —— ✅ **已裁决：不采购证书，交付未签名包**（不再是阻塞项）

> **M6 轮用户裁决**：本项目**不再采购代码签名证书**，交付未签名安装包。
> 这是产品决策。**M4 / M5 文档里写的「唯一硬阻塞 = 代码签名证书」自本轮起不再成立**，
> 本项目当前**没有硬阻塞**。

| 项 | 现状 |
|---|---|
| 代码签名证书 | **不采购**（用户裁决，2026-12-09） |
| 交付物 | **未签名**安装包（3,118,527 B / SHA256 `307C7B08…A2F`，见 §0） |
| 已知后果 | 用户从网上下载时，SmartScreen 会弹「Windows 已保护你的电脑 / **未知发布者**」，需点「更多信息 → 仍要运行」 |
| 文件属性 | 安装包与体内 exe 的「数字签名」栏为空 |
| 杀毒误报 | 未签名二进制偶发被启发式引擎误报，属行业常态 |
| UAC 提示 | perMachine 模式 `RequestExecutionLevel admin` ⇒ **标准用户**会看到提权对话框。**本机验收账号本身是管理员**（`IsAdmin=True`），父进程已带管理员令牌 ⇒ 启动安装包时不再二次弹 UAC；**标准用户下的表现未实测** |
| Tauri 侧配置 | **有意保持未配置** `bundle.windows.certificateThumbprint` / `timestampUrl` / `digestAlgorithm` / `timestampAlgorithm`（没有证书，填了也无法生效） |

**「未签名」不等于「未验证」**：本项目的交付可信度由**可回读哈希 + 逐项验收记录**承担
（安装包 SHA256 见 §0；安装后 exe 与体内 payload 的 SHA256 比对是硬判据；
逐项安装行为读数留档在 `reports\m6-install-verify.jsonl`）。

**将来若仍然要签名（标准动作，留档备用）**：
1. 在 `tauri.conf.json` 填 `bundle.windows.certificateThumbprint` 等四项 → Tauri 会给体内二进制签名；
2. 对最终 setup.exe 再跑一次 `signtool sign /fd SHA256 /tr <timestampUrl> /td SHA256 /sha1 <thumb> setup.exe`；
3. `signtool verify /pa /v setup.exe` 验证时间戳与链；
4. 回归跑一遍 `reports\m6-install-verify.ps1`（签名后文件哈希会变，验收脚本的 payload 比对仍成立）。

## 9. 构建环境的一处刻意约束（必读，影响复现）

| 项 | 值 | 原因 |
|---|---|---|
| `@tauri-apps/cli` | **2.12.0**（`package.json` 实读，devDependency 已 pin 死版本） | 本轮**不升级**：升级会连带要求重新提取 NSIS 模板并重打 INSTALLDIR 补丁（见下），且可能要求下载更高版本 NSIS，而本机 NSIS 缓存被同机其它项目共用、**不可覆盖** |
| 本机 NSIS 缓存 | `C:\Users\Duanyi\AppData\Local\tauri\NSIS`（M4/M5 轮读数为 NSIS 3.11） | **刻意不覆盖**——同机其它项目依赖这份缓存，顶掉会连累它们 |
| 打包是否联网 | **否**（本轮 `reports\build-m6b.log` 无任何 download 行，makensis 直接用缓存） | 保持离线可复现 |
| 自定义 NSIS 模板 | `src-tauri\nsis-template.nsi`（入库版本管理） | Tauri 改默认安装路径**只有**自定义模板这一条路（钩子改不了 `.onInit` 之前的行为；宏/函数重定义被 NSIS 禁止）。模板从本地 CLI 二进制提取，**CLI 升级后需重新提取并重打本补丁** |

> **复现前提**：另一台机器要用同一 CLI 版本 + 同版本 NSIS（或准备好能下载 NSIS 的网络），
> 并按 `docs\m5-acceptance.md` 重打 INSTALLDIR 补丁。
>
> **M6 轮新增复现项**：改 `installMode` 后还需同步改 `src-tauri\nsis-hooks.nsh`（硬编码 HKCU → `SHELL_CONTEXT`），
> 否则 `.fmm` 键卸载后残留。改完必须重跑 `reports\m6-install-verify.ps1`。
>
> **M6 轮新增复现项 2**：改动了 `src-tauri`（接入 Rust crate）就**必须重建安装包并重跑 16 项验收**，
> 否则台账里的哈希与源码脱节、验收读数变成假证据。

## 10. 发布与回滚（尚未执行）

| 项 | 现状 |
|---|---|
| Git tag | **无** |
| GitHub Release | **无**（M1–M6 代码与文档均已推送；**尚未打 tag、未建 Release**） |
| 自动更新 | **未接入** `tauri-updater`（`bundle.createUpdaterArtifacts` 未开），客户端无更新通道 |
| 回滚方案 | 卸载器可完整卸载（目录 + 注册表关联全清）；回滚旧版本＝先卸载再装旧体。**注意**：静默卸载会保留安装路径记录键，重装旧版本仍落到同一路径 |
| 未签名的影响 | 分发渠道可能要求签名（企业分发、部分杀软）；对外正式发布前需重新评估 |

## 11. 本清单**未覆盖**的项（发布前需另开一轮）

1. ~~第三方许可证汇总与安装器内展示（§4）~~ —— ✅ **M5 轮已完成**（`THIRD-PARTY-NOTICES.txt` 随程序安装；许可证页像素证据 PASS）
2. ~~`pnpm audit` / `cargo audit` 供应链扫描（§5）~~ —— ✅ **M5 轮已完成**（npm 官方源 prod/全量均 0；Rust 侧改用 OSV API 覆盖 Windows 目标 crate 树，0 漏洞；`cargo audit` 因 GitHub 不通不可用，已记录）
3. **M6 轮新增**：`THIRD-PARTY-NOTICES.txt` **相对当前依赖树已过期** —— 新增 crate 的传递依赖 `zmij v1.0.23` 不在其中 ⇒ 交付前必须重生成声明文件
4. **M6 轮新增**：crate 依赖树**未重跑 OSV 漏洞扫描**（M5 轮的 0 漏洞结论不含新增传递依赖）
5. ~~代码签名与时间戳（§8）~~ —— ✅ **M6 轮已裁决「不采购证书，交付未签名包」**，不再是阻塞项。**残留**：未签名带来的 SmartScreen 提示 / 杀毒误报是已知且接受的后果
6. GitHub Release 发布、tag、自动更新通道（§10）
7. 多台真机 / 多版本 Windows（Win10 1809+、Win11）矩阵验证——**本轮只在本机一台 Windows 上验过**
8. 大导图（几百节点以上）性能、高 DPI/多显示器适配、真人手点系统「打开/保存」对话框
9. **无 D 盘机器的 C 盘回落分支未在真机上跑过**（本机有 D 盘）；**M5 轮遗留的「currentUser 下标准用户写 `C:\Program Files` 权限问题」已由 M6 轮切 `perMachine` 消除**（代价是标准用户会看到 UAC 提权对话框，**该场景未实测**）
10. **M6 轮新增**：阶段二 Rust crate **尚未接入前端** —— Tauri command 通路已打通并有契约测试，但没有任何前端调用；纯文本大纲导入/导出是 M7 的新功能
