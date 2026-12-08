# M5 · 验收记录（安装路径策略 + 签名前清单补齐）

> 本文件是 **M5 轮**的真机验收记录。文中所有具体值（字节数 / SHA256 / 行数 / 计数）
> 都是**当场回读盘上产物**得到的，不是从摘要抄的。
> **日期**：2026-12-08 · **仓库**：`F:\soft\00selfmade\FluxMindmap` · **分支**：`main`

---

## 0. 本轮要解决的两件事

1. **补齐 `docs\m4-presigning-checklist.md` §11 的第 1/2/3 条**：
   ① 第三方许可证声明汇总并打进安装包；② `pnpm audit` / `cargo audit` 供应链扫描；
   ③ 离线/弱网机器的安装路径（`webviewInstallMode`）。
2. **用户硬需求（安装路径）**：软件默认安装路径设为 `D:\Program Files\fluxmindmap`；
   **D 盘不存在则改 C 盘**（`C:\Program Files\fluxmindmap`）；**目录不存在要新建**；
   **如原本已经安装，则覆盖安装在原路径**（不搬家）。

---

## 1. 产物读数（本轮交付）

| 项 | 实测读数 |
|---|---|
| 安装包路径 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` |
| 安装包大小 | **3,059,638 B**（2.92 MiB；M4 旧包 1,298,696 B） |
| 安装包 SHA256 | `5B44C95F14565951B710B3EFD20E46A42FE3B7534A337A6C084DCFC1549B0819` |
| 安装包 mtime | 2026-12-08 21:59:30 |
| 包内文件数 | **10**（含 `$TEMP\MicrosoftEdgeWebview2Setup.exe`、`THIRD-PARTY-NOTICES.txt`） |
| 安装出的 exe SHA256 | `F1C7BCCD0D7C7FB8742AEE546511E2D344FE47B7C19678C9C2DCB9FC9B37B9F7`（= 包内 payload，逐字节一致） |
| `THIRD-PARTY-NOTICES.txt` | 仓库根一份 **249,570 B / 4,609 行**；安装后落在 `<installDir>\THIRD-PARTY-NOTICES.txt`，同样 249,570 B |
| 自定义 NSIS 模板 | `src-tauri\nsis-template.nsi` **33,532 B** |
| 上游模板参考件 | `reports\nsis-template-upstream-ref.txt` **32,059 字符 / 978 行** |
| 模板差异行数 | **39**（全部落在 INSTALLDIR 一处 hunk + 4 行说明注释，见 §2.3） |

> **注**：包内 exe 与 `target\release\fluxmindmap.exe` **不是同一份字节**（沿用 M4 的既有事实，
> 打包流程在 makensis 取样后会二次改写 release 目录里的 exe）。
> 判定交付物一致性的唯一准绳仍是「安装出来的 exe == 安装包内那份」——本轮已用 7-Zip 抠包比对，PASS。

---

## 2. 安装路径策略

### 2.1 为什么不能靠配置项

Tauri v2 **没有** `installDir` / 默认安装路径这类配置项。两条「轻量注入」路线**实测否决**：

| 尝试 | 失败信息 | 结论 |
|---|---|---|
| 在 `installerHooks` 里重定义 `SetContext` 宏 | `!macro: macro named "SetContext" already exists!`（makensis 退出码 1） | NSIS 不允许宏重定义 |
| 在 `installerHooks` 里重定义 `RestorePreviousInstallLocation` 函数 | `Error: Function named "RestorePreviousInstallLocation" already exists.`（退出码 1） | NSIS 不允许函数重定义 |

⇒ **唯一可行路径 = 官方 `bundle.windows.nsis.template` 自定义 .nsi 模板**。

### 2.2 模板从哪来（离线、可复现）

上游 `tauri-v2.12.0` 的 `template.nsi` 在 GitHub 上取不到（实测 404），但 **Tauri CLI 是本地 napi 原生模块**：

- `node_modules\.pnpm\@tauri-apps+cli-win32-x64-msvc@2.12.0\node_modules\@tauri-apps\cli-win32-x64-msvc\cli.win32-x64-msvc.node`
- 16,130,560 B；模板以 **UTF-8 连续字符串**嵌入二进制。
- 提取边界：起点 = `Unicode true`（二进制偏移 **12,160,594**），
  终点 = 最后一个 `CreateOrUpdateDesktopShortcut` 之后的 `FunctionEnd`（偏移 12,193,630）。
- 提取长度 **33,036 字符**；落盘为 `reports\nsis-template-upstream-ref.txt`（LF 归一后 32,059 字符）。

### 2.3 本仓模板相对上游的差异（逐行比对，`Compare-Object` 差异 39 行）

**唯一功能性 hunk —— `.onInit` 里的默认安装目录**（上游原本按 installMode 取
`$PROGRAMFILES64\${PRODUCTNAME}` 或 `$LOCALAPPDATA\${PRODUCTNAME}`）：

```nsis
      ${If} $INSTDIR == "${PLACEHOLDER_INSTALL_DIR}"
      ; ---- FluxMindmap 安装路径策略（自定义 NSIS 模板）----
      ; 1) 已有安装 → 沿用上次安装路径，原地覆盖升级
      ; 2) 全新安装 → D:\Program Files\fluxmindmap；D 盘不存在 → C:\Program Files\fluxmindmap
      Call RestorePreviousInstallLocation
      ${If} $INSTDIR == "${PLACEHOLDER_INSTALL_DIR}"
        System::Call 'kernel32::GetLogicalDrives() i .r0'
        IntOp $1 $0 & 8
        ${If} $1 != 0
          StrCpy $INSTDIR "D:\Program Files\fluxmindmap"
        ${Else}
          StrCpy $INSTDIR "C:\Program Files\fluxmindmap"
        ${EndIf}
      ${EndIf}
    ${EndIf}
```

其余 4 行差异全是说明注释（`LicenseData` 编译期语义，见 §8），**无任何行为改动**。

### 2.4 三条语义怎么保证的

| 需求 | 实现 | 证据 |
|---|---|---|
| **已有安装 → 覆盖安装在原路径** | 先 `Call RestorePreviousInstallLocation`（上游自带函数，读注册表里上次安装目录）；此时 `$INSTDIR` 若已不是占位符，就沿用它 | 验收项 `s1-existing-install-stays-in-place`：`movedToFreshDir=false`，装完仍在 `%LOCALAPPDATA%\FluxMindmap` |
| **全新安装 → D 盘，D 盘不存在则 C 盘** | `GetLogicalDrives()` 位掩码 `& 8`（bit3 = D 盘）判定 | 验收项 `s2-fresh-install-lands-on-target-drive`：`actualDir = D:\Program Files\fluxmindmap`；`s2-fallback-to-c-when-no-d` 在无 D 盘机器上的行为由 `& 8` 逻辑保证，**本机有 D 盘，该分支未在真机上跑过**（见 §10） |
| **目录不存在要新建** | NSIS 的 `Section Install` 头一句 `SetOutPath $INSTDIR` 会自动建目录 | 验收项 `s2-fresh-install-lands-on-target-drive`：`dirExists=true`（全新装出来的目录） |

> **`installMode` 仍是 `currentUser`（未改）**：用户只要求改路径。
> 已知风险：`currentUser` 模式下 `C:\Program Files` 可能无写权限（会回落），
> 一行切换方式：`bundle.windows.nsis.installMode` 改成 `"perMachine"`（会触发 UAC）。
> 见 §10 未验证项。

---

## 3. 真机验收 13 项（`reports\m5-install-verify.ps1` → `reports\m5-install-verify.jsonl`，**13/13 通过，failed=0**）

| # | 项 | 判据 | 实测读数 | 结论 |
|---|---|---|---|---|
| 1 | `installer-exists` | 包存在 + 哈希 | 3,059,638 B，SHA256 `5B44C95F…B0819` | ✅ |
| 2 | `package-payload` | 包内清单 | 10 项；`webview2BootstrapperInPackage=true`、`thirdPartyNoticesInPackage=true` | ✅ |
| 3 | `s1-fixture-legacy-install` | 用 **M4 旧包备份**（`reports\m4-setup-legacy.exe`，1,298,696 B，SHA256 `F8B5B902…D96CD`，与 M4 清单 §0 完全一致）造「已有安装」现场 | 装到 `C:\Users\Duanyi\AppData\Local\FluxMindmap`，exit=0 | ✅ |
| 4 | `s1-existing-install-stays-in-place` | 新包**不搬家**，原地覆盖 | `movedToFreshDir=false`；after=`C:\Users\Duanyi\AppData\Local\FluxMindmap` | ✅ **用户需求「已安装则覆盖装在原路径」** |
| 5 | `s2-field-cleared` | 卸载后现场干净 | uninstall exit=0；`dirRemoved=true`；`recordedDirAfterClear=`（空） | ✅ |
| 6 | `s2-fresh-install-lands-on-target-drive` | 全新安装落 D 盘 | `actualDir = D:\Program Files\fluxmindmap` = `expectedDir`；`driveDExists=true`；`dirExists=true`；exe 存在 | ✅ **用户需求「默认 D 盘 + 新建目录」** |
| 7 | `s3-reinstall-same-path` | 卸载后重装仍是同一路径 | `dirBefore = dirAfter = D:\Program Files\fluxmindmap`；uninstall exit=0；reinstall exit=0 | ✅ |
| 8 | `installed-exe-matches-payload` | 安装出的 exe == 包内 payload | 两边 SHA256 均 `F1C7BCCD…B9F7` | ✅ |
| 9 | `third-party-notices-installed` | 声明随程序装到程序目录 | `D:\Program Files\fluxmindmap\THIRD-PARTY-NOTICES.txt` = 249,570 B | ✅ |
| 10 | `start-menu-shortcut` | 开始菜单快捷方式 | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\FluxMindmap.lnk` | ✅ |
| 11 | `uninstaller-present` | 卸载器在位 | `D:\Program Files\fluxmindmap\uninstall.exe` | ✅ |
| 12 | `registry-fmm-assoc` | `.fmm` 关联指向安装目录 | `HKCU\Software\Classes\.fmm` → `FluxMindmap Map` → open = `D:\Program Files\fluxmindmap\fluxmindmap.exe "%1"` | ✅ |
| 13 | `double-click-opens` | 双击 `.fmm` 真被打开 | 进程路径 = `D:\Program Files\fluxmindmap\fluxmindmap.exe`，窗口标题 `tmp-m5-open.fmm — FluxMindmap`，pid 170424 | ✅ |

> 第 3 项的夹具是**自造**的：用 M4 旧安装包真装一次来造「已有安装」现场，
> 而不是手写注册表键造假。旧包备份 `reports\m4-setup-legacy.exe` 的 SHA256 与 M4 清单记录**逐字一致**。

---

## 4. 像素证据（`reports\capture-m5-installer.ps1` → `reports\m5-installer-*.png`）

抓屏方式：`PrintWindow(hwnd, hdc, 2)`（**不抓桌面**，不依赖影刀虚拟桌面是否可见）；
位图尺寸按窗口 DPI 换算（本机 DPI 168 / scale 1.75，逻辑 477×391 → 位图 **835×684**）。

| 证据文件 | 读到的事实 |
|---|---|
| `reports\m5-installer-page0-welcome.png` | 欢迎页正常渲染 |
| `reports\m5-installer-page1-license.png` | **许可证页显示 MIT 全文**：`MIT License` / `Copyright (c) 2026 Kizemo` / `Permission is hereby granted, free of charge, …` |
| `reports\m5-installer-page2-dir.png` | **目录页默认路径 = `D:\Program Files\fluxmindmap`**（Destination Folder 输入框内文本，选中态）；页脚 `Nullsoft Install System v3.11` |

> 抓完三页后按 ESC 取消安装（`after-cancel|dirStillExists=False`），
> 随后**静默装回**（`INSTALL_EXIT=0`，`RECORDED_DIR=D:\Program Files\fluxmindmap`），
> 机器当前处于**已安装**状态。

---

## 5. 第三方声明（对应签名前清单 §4）

- 生成物：**仓库根 `THIRD-PARTY-NOTICES.txt`**，249,570 B / 4,609 行 / UTF-8 无 BOM。
- 内容：Windows 目标依赖树去重后的 **75 个 crate** 清单（名称 / 版本 / 许可标识 / 仓库地址）
  + **49 组去重后的许可证全文** + npm 侧 2 个 prod 包 + 内核 `vendor\mind-elixir`
  （MIT，Copyright (c) 2019 DjZhou，**vendor 目录零改动**）。
- 许可标识分布（实测）：`MIT OR Apache-2.0`×35、`MIT`×12、`Unicode-3.0`×11、
  `Apache-2.0 OR MIT`×7、`MPL-2.0`×2、`Unlicense OR MIT`×2、`Apache-2.0 AND MIT`×1、
  `BSD-3-Clause`×1、`BSD-3-Clause AND MIT`×1、`MIT/Apache-2.0`×1、`Unlicense/MIT`×1、
  **UNKNOWN×1**（`fluxmindmap` 本仓自身，不是第三方）。
- 接线：`tauri.conf.json` → `bundle.resources` = `{ "../THIRD-PARTY-NOTICES.txt": "THIRD-PARTY-NOTICES.txt" }`
  ⇒ 安装时落到 `<installDir>\THIRD-PARTY-NOTICES.txt`（实测 249,570 B），卸载时随目录一并删除。
- 证据：`reports\third-party-crates-windows.json`（75 条数组）、`reports\third-party-crates.json`、
  `reports\third-party-crates.txt`、`reports\pnpm-licenses-prod.json`。

> **为什么不把它当 NSIS 许可证页的内容**：NSIS 字符串上限 **8192 字节**，
> 249 KB 的声明塞不进 `LicenseData`。所以许可证页放仓库根的 MIT `LICENSE`（1,084 B），
> 第三方声明随程序安装。

---

## 6. 供应链扫描（对应签名前清单 §5）

| 扫描 | 命令 / 端点 | 实测结果 | 证据 |
|---|---|---|---|
| npm **prod** | `pnpm audit --registry https://registry.npmjs.org --prod --json` | `advisories={}`，info/low/moderate/high/critical **全 0**，`totalDependencies=2` | `reports\audit-pnpm-prod.json` |
| npm **全量** | 同上（不带 `--prod`） | 全 0，`totalDependencies=57`（其中 devDependencies=55） | `reports\audit-pnpm-full.json` |
| Rust **Windows 目标全树** | `cargo tree --offline --target x86_64-pc-windows-msvc -e normal,build` → **75 个 crate** → OSV `https://api.osv.dev/v1/querybatch`（40 个/批，全部成功） | **OSV_VULN_COUNT=0**、**OSV_BATCH_ERRORS=0** | `reports\osv-crates.json`、`reports\osv-summary.txt`、`reports\cargo-tree-windows.txt` |
| `cargo audit`（RustSec advisory-db） | `cargo audit --json` | **失败**：拉 advisory-db 时 GitHub 直连被重置 —— `couldn't fetch advisory database: git operation failed: Transport handshake failed … connection reset` | `reports\cargo-audit.json`（存的就是这段错误原文） |

> **`cargo audit` 永久不可用的原因与替代**：本机到 GitHub 的直连在 TLS 握手阶段被重置，
> advisory-db 克隆不下来，**不是「查了没漏洞」**。因此改用 **OSV API** 覆盖
> Windows 目标的全部 75 个 crate，结论等价且可复现（端点可达、返回 200、分批全部成功）。
> npm 侧同理：本机默认 registry 是 `https://registry.npmmirror.com`，该镜像**没有 audit 端点**
> （`ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`、退出码 1、stdout 空），
> 故单次 `--registry https://registry.npmjs.org` 覆盖（**不改用户全局配置**）。

---

## 7. WebView2 离线安装策略（对应签名前清单 §7）

| 项 | 实测 |
|---|---|
| 配置 | `bundle.windows.webviewInstallMode` = `{ "type": "embedBootstrapper", "silent": true }` |
| schema 合法枚举（实测） | `skip` / `downloadBootstrapper` / `embedBootstrapper` / `offlineInstaller`（**没有 `off`**，清单 §7 原文写的 `off` 是错的） |
| 生成的 installer.nsi | `!define INSTALLWEBVIEW2MODE "embedBootstrapper"`、`!define WEBVIEW2INSTALLERARGS "/silent"` |
| 包内 | 含 `$TEMP\MicrosoftEdgeWebview2Setup.exe`（bootstrapper），**包体 1.24 MiB → 2.92 MiB**，增量即此文件 |
| 行为 | 模板先查 WebView2 注册表，**运行时已存在则整段跳过**；本机已有 WebView2（pv 158.0.4370.61，HKLM `WOW6432Node\…\EdgeUpdate\Clients\{F3017226-…}`）⇒ 本机安装全程不联网 |
| 无运行时机器 | 走微软 CDN：`https://go.microsoft.com/fwlink/p/?LinkId=2124703`（实测下载 1 MB / 1.36 s） |
| 全离线变体（一行切换） | `webviewInstallMode.type` 改 `"offlineInstaller"`，CLI 会去 `https://go.microsoft.com/fwlink/?linkid=2124701` 取 `MicrosoftEdgeWebView2RuntimeInstallerX64.exe`（实测可达，5 MB / 2.3 s ≈ 2.2 MB/s，约 127 MB，约 1 分钟下完）。**本轮未切**，因为它会让包体涨到 ~130 MB |

---

## 8. 一次误判与纠正：NSIS 的 `LicenseData` 是**编译期**指令

**误判**：最初以为上游模板把构建机绝对路径交给 `LicenseData`（运行时指令）、
而该文件从未 `File` 进安装包 ⇒ 用户机器上许可证页会读到空文本，
于是往模板里加 `File "/oname=$PLUGINSDIR\license.txt" "${LICENSE}"`。

**两次构建失败把真相逼出来**：

| 尝试 | makensis 输出 | 根因 |
|---|---|---|
| `File` 放在顶层 | `Error: command File not valid outside Section or Function`（第 48 行，退出码 1） | NSIS 的 `File` **只允许出现在 Section 或 Function 内** |
| 挪进 `.onInit` 函数、许可证页改读 `$PLUGINSDIR\license.txt` | `LicenseData: open failed "$PLUGINSDIR\license.txt"` / `Error in macro MUI_PAGEDECLARATION_LICENSE`（第 174 行，退出码 1） | **`LicenseData` 由 makensis 在编译期执行**——它要把文件读进安装包文本表，编译期 `$PLUGINSDIR` 还不存在 |

⇒ **上游做法本来就是对的**：`LicenseData "${LICENSE}"` 用构建机绝对路径，makensis 编译时
就把 MIT 全文嵌进安装包。**两处改动全部回退**，最终模板相对上游只有 INSTALLDIR 一处 hunk。

**实测确认**：`reports\m5-installer-page1-license.png` 上**能读到 MIT 全文**
（`MIT License` / `Copyright (c) 2026 Kizemo` / `Permission is hereby granted…`）。

> 附带澄清：打包器写的 `license_file` 带 UTF-8 BOM（1,087 B vs 源 1,084 B）是**故意**的
> （NSIS 靠 BOM 识别 UTF-8），仓库 `LICENSE` 本身无 BOM。

---

## 9. 本轮工具坑（勿重试）

1. **`bundle.resources` 用 `[{src,target}]` 对象数组 → schema 报** `not valid under any of the schemas listed in the 'anyOf'`**。
   Tauri v2 只收**路径数组**或**源→目标映射**（`{"../X": "X"}`）。
2. **`bundle` 内的相对路径以 `src-tauri` 为基准**（不是仓库根）——M4 的 `installerHooks: "nsis-hooks.nsh"` 已经证明。
3. **NSIS `File` 不能出现在顶层**，只能出现在 Section / Function 内。
4. **NSIS `LicenseData` 是编译期指令**：编译期就要能读到那个文件，不能用运行期的 `$PLUGINSDIR`。
5. **NSIS 字符串上限 8192 字节** ⇒ 249 KB 的第三方声明不能当 `licenseFile`。
6. **NSIS 不允许宏重定义 / 函数重定义**（`SetContext`、`RestorePreviousInstallLocation` 都试过，均退出码 1）。
7. **`pnpm audit` 在 npmmirror 源报 `ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`**（退出码 1、stdout 空）——**不是漏洞**。
8. **`cargo audit` 在本机永久失败**：GitHub advisory-db 直连被 TLS 重置——**不是漏洞**。
9. **OSV `querybatch` 一次查 411 个包会超时**（90 s 不够），必须分批（40 个/批）。
10. **PowerShell `foreach (...) { } | Out-File` 是语法错**（语句不能直接接管道），管道要写进块内。
11. **本机 `Remove-Item` 被硬安全策略拦**；唯一可恢复删除路径是**顶层、只带字面目标**的
    `rm -- "<绝对路径>"`（必须单独成一条命令，混进别的语句会被拦成
    `Windows recoverable-delete plan requires the targets-only trash marker`）。
    注册表键删除用 `reg.exe delete 'HKCU\…' /f` 更稳。
12. **`cd` / `Set-Location` 进目录会被拦**；用 `git -C` / `pnpm -C` / `cargo --manifest-path`。
13. **PrintWindow 抓屏要按 `GetDpiForWindow` 换算位图尺寸**（本机 DPI 168 / scale 1.75），
    否则只截到窗口左上角一块（本轮第一版截图就是这个毛病，已修）。
14. **cargo 每个新 shell 都要设** `CARGO_HOME` / `RUSTUP_HOME` 并把 rustup toolchain 的 `bin` **前置**进 PATH。

---

## 10. 未验证 / 未做（**不得当成已验**）

1. **无 D 盘机器的回落分支未在真机上跑过**——本机有 D 盘，`& 8` 判定 C 盘回落只有代码级保证。
2. **`currentUser` 模式下标准用户写 `C:\Program Files` 可能无权限**（会回落）——
   未在非管理员账户上验证过；切换方式见 §2.4。
3. **离线/弱网机器的整段安装未实测**：`embedBootstrapper` 只保证「已装 WebView2 的机器可完全离线装」，
   「无 WebView2 且无网」的路径没跑过。
4. **代码签名仍未做**：本机无证书，交付仍是**未签名包**，SmartScreen 会提示「未知发布者」。
5. **多机 / 多版本 Windows 矩阵**：只在本机一台 Windows build 26300 上验过。
6. **真人手点**（系统打开/保存对话框、粘贴图片、拖入）、高 DPI 多显示器、几百节点大导图性能：未做。
7. **单实例**：未引入 `tauri-plugin-single-instance`，双击第二个 `.fmm` 会开第二个进程。
8. **无 git tag、无 GitHub Release、无 `tauri-updater` 自动更新通道**。
