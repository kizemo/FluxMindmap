# FluxMindmap · M6 交接台账

> 本文件是**自足**的：新会话只读这一份 + `docs\target-windows-app.md` 就能接手，
> 不需要回翻派工书或对话摘要。
> 文中所有具体值（字节数 / SHA256 / 节号 / 行数 / 计数）都是**当场回读盘上产物**得到的，不是从摘要抄的。
> **日期**：2026-12-09 · **仓库**：`F:\soft\00selfmade\FluxMindmap` · **分支**：`main`
> **上一棒**：`docs\handoff-m5.md`（M5 收口）——本文件接手。

---

## 0. 一句话现状

**M0–M5 已完成；M6 轮把「M5 唯一的硬阻塞」拆掉了，并正式启动阶段二。**
① 安装模式从 `currentUser` 改成 **`perMachine`**（机器级安装、HKLM 记账、All Users 开始菜单）；
② **不采购代码签名证书 → 交付未签名包**（用户裁决，SmartScreen「未知发布者」是已知且接受的后果）；
③ **阶段二 Rust 数据核心已启动**：`crates\flux-mind-core` 落盘并全绿（**61 测试 + 1 doctest 全过**、
clippy 0 告警、rustfmt 0 diff），且已通过 **Tauri command 通路**接入 `src-tauri`（`cargo test` 7/7 过）。
真机安装验收 **16/16 通过**。**本项目当前没有硬阻塞。**

---

## 1. 项目是什么

FluxMindmap = 一个 Windows 桌面版思维导图应用。

- **壳**：Tauri 2（Rust）+ Vite + TypeScript 前端，WebView2 内核。
- **导图内核**：`vendor\mind-elixir` 6.0.3，**一行未改**（MIT，Copyright (c) 2019 DjZhou）。
- **文件格式**：`.fmm`（JSON，结构 = `map.getData()`；`nodeData` 是**单个根节点**，带 `children`）。
- **目标平台**：Windows 10/11 x64，单机桌面应用，无服务端、无账号、无网络依赖。
- **阶段二**：Rust 数据核心（`crates\flux-mind-core`）与 JS 内核**并存**——Rust 侧是**重实现**，
  不是替换内核；前端尚未切换（见 §8）。

## 2. 目标与边界

- **阶段一目标（已达成）**：一个真正能装在 Windows 上的、能编辑能保存能打开的思维导图应用。
- **M6 轮目标（用户三条裁决，全部完成）**：
  1. **不采购代码签名证书** → 交付未签名包，解除 M4/M5 的「唯一硬阻塞」。
  2. **启动阶段二（Rust 数据核心）** —— 形态 C（数据层 Rust 化 + 渲染层保留 JS），
     绑定形态 = **Tauri command**（`docs\target-windows-app.md` §5，不是 wasm/napi）。
  3. **`installMode`：`currentUser` → `perMachine`** —— 解决标准用户写 `D:\Program Files` 的权限问题。
- **明确不做（不在本轮）**：前端切换到 Rust 数据核心（纯文本大纲导入/导出是**新功能**，属 M7）；
  布局层 Rust 化（阶段 3，可选）；代码签名。

## 3. 当前进度

| 里程碑 | 内容 | 状态 | 验收记录 |
|---|---|---|---|
| M0 | 环境：cargo 进 PATH、Tauri CLI、跑通空壳 | ✅ | — |
| M1 | Tauri 壳 + mind-elixir 渲染 / 拖动 / 双击改字 / 折叠 | ✅ | `docs\m1-acceptance.md` |
| M2 | 文件读写 + 原生菜单 + 自动保存 + 最近文件 | ✅ | `docs\m2-acceptance.md` |
| M3 | 导出 SVG/PNG/Markdown + 图片插入 + `.fmm` 文件关联 | ✅ | `docs\m3-acceptance.md` |
| M4 | 打包、安装、签名前检查、真机验收 | ✅ | `docs\m4-acceptance.md` |
| M5 | 安装路径策略 + 签名前清单未覆盖项补齐 | ✅ | `docs\m5-acceptance.md` |
| **M6** | **installMode → perMachine + 未签名交付裁决 + 阶段二 Rust 核心启动** | ✅ | **`docs\m6-acceptance.md`** |

**M6 轮新增/改动的交付物**：

| 交付物 | 路径 | 读数 |
|---|---|---|
| **Rust 数据核心 crate** | `crates\flux-mind-core\` | 独立 workspace；`Cargo.toml` 464 B / `Cargo.lock` 2,672 B / `src\lib.rs` 2,153 B / `src\model.rs` 18,935 B / `src\object_manipulation.rs` 19,052 B / `src\plaintext.rs` 45,111 B |
| crate 验证证据 | `crates\flux-mind-core\BUILD-RESULTS.txt` | 8,984 B；`SUMMARY exit codes: test=0 build-release=0 clippy=0 cargo-fmt=1 rustfmt-1.90-check=0` |
| crate 独立复核日志 | `reports\rust-core-verify.log` | test / build-release / fmt / clippy 全文 |
| 接线后的 src-tauri 测试 | `reports\tauri-core-wire-test.log` | `7 passed; 0 failed` |
| 打包配置 | `src-tauri\tauri.conf.json` | 加 `bundle.windows.nsis.installMode = "perMachine"` |
| NSIS 卸载钩子（重写） | `src-tauri\nsis-hooks.nsh` | 硬编码 `HKCU` → NSIS 原生根键 `SHELL_CONTEXT` |
| src-tauri 接线 | `src-tauri\Cargo.toml` / `src-tauri\src\lib.rs` / `src-tauri\Cargo.lock` | path 依赖 + 2 个 Tauri command + 2 个契约测试 |
| 验收脚本 + 读数 | `reports\m6-install-verify.ps1` / `reports\m6-install-verify.jsonl` | **16/16 通过（`total=16, failed=0`）** |
| 构建日志 | `reports\build-m6.log`（首次）、`reports\build-m6b.log`（接线后重建） | — |
| M6 文档 | `docs\m6-acceptance.md` / `docs\handoff-m6.md` | 本轮新增 |
| 交付前清单（改写） | `docs\m4-presigning-checklist.md` | 标题与 §8 按「不签名」裁决改写；§0/§6 按 M6 读数更新 |
| 里程碑台账 | `docs\target-windows-app.md` | 新增 §14 M6 收口 |

**M6 轮当前交付物标识**（接线后重建的包）：

| 项 | 实测读数 |
|---|---|
| 安装包路径 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` |
| 安装包大小 | 3,118,527 B |
| 安装包 SHA256 | `307C7B082D160C93D78919D29681A17A0FD1DDCBDB29117E9BBEB3DB6E769A2F` |
| 安装包 mtime | 2026-12-09 00:29:22 |
| 包内 exe SHA256 = 安装后 exe SHA256 | `B630FE57318CC0B9805A616736801DF8ABDBA9873C8F7DC29866CE682D8794E1` |

> **包内 exe ≠ `src-tauri\target\release\fluxmindmap.exe`**（字节数相同、内容不同）——
> 打包器在 makensis 取样后改写了 release 目录里的 exe。
> 判定交付物一致性的唯一准则是「安装出来的 exe == 安装包内那份」，见 `reports\m6-install-verify.ps1`
> 的 `installed-exe-matches-payload`（用 7-Zip 抠包内 payload 求哈希）。

**M6 轮的关键裁决**（详见 `docs\m6-acceptance.md`）：

- **「签名」不再是阻塞项** —— 用户裁决不采购证书，`tauri.conf.json` 里有意**不填**
  `certificateThumbprint` / `timestampUrl` / `digestAlgorithm` / `timestampAlgorithm`。
  「未签名」不等于「未验证」：交付可信度由**可回读哈希 + 逐项验收读数**承担。
- **卸载钩子必须用 `SHELL_CONTEXT`** —— 它是 NSIS **原生根键**（不是 `!define` 宏），
  随 `SetShellVarContext` 在 HKCU/HKLM 间切换；Tauri 的 `APP_ASSOCIATE`/`APP_UNASSOCIATE` 用的就是它。
  写死 HKCU ⇒ perMachine 下「关联写进 HKLM、卸载钩子去 HKCU 找」⇒ `.fmm` 键必然残留。
- **「卸载后安装路径记录键残留」是上游既有行为，不是缺陷** —— 用 M4 旧包（currentUser）对照实测一致；
  该键正是「卸载后重装仍装同一路径」的实现基础（`RestorePreviousInstallLocation` 读它）。
  M6 脚本把判据拆成 `uninstall-clears-machine-scope`（关联类键+目录必须清干净）与
  `install-location-record-kept-for-reinstall`（路径记录键**刻意保留**）。
- **crate 是独立 workspace** —— `crates\flux-mind-core\Cargo.toml` 带 `[workspace]` 空表，
  避免与 `src-tauri` 抢 target 目录锁。
- **crate 只依赖 serde + serde_json** —— 减少供应链面，且必须能 `cargo --offline` 构建。
- **前端本轮不切** —— 只打通 command 通路并用测试锁住编解码契约，**不改任何用户可见行为**。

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
| **阶段二形态 C**：数据层 Rust 化 + 渲染层保留 JS | `docs\feasibility-rust-rewrite.md` §3 判定 |
| **绑定形态 = Tauri command**（不是 wasm / napi） | `docs\target-windows-app.md` §5；crate 不依赖 Tauri，编解码由 command 层负责 |
| **crate 地址节点用 path 而非 parent 指针** | JS 实现用循环 parent 指针，序列化模型里不能有环 |
| **前端不切 Rust 数据核心**（本轮） | 切过去要么改 4 处既有数据层调用（风险高），要么新增纯文本导入/导出功能（新功能）。两者都属 M7 |

## 5. 证据路径（全部在仓库内，可直接回读；根目录 `F:\soft\00selfmade\FluxMindmap\`）

| 内容 | 路径 |
|---|---|
| **M6 轮完整验收记录** | `docs\m6-acceptance.md` |
| **M6 轮交接台账（本文件）** | `docs\handoff-m6.md` |
| 交付前检查清单（已按 M6 改写） | `docs\m4-presigning-checklist.md` |
| M6 十六项安装验收读数 | `reports\m6-install-verify.jsonl`（`total=16, failed=0`） |
| M6 验收脚本 | `reports\m6-install-verify.ps1` |
| M6 构建日志 | `reports\build-m6.log`、`reports\build-m6b.log` |
| Rust crate 验证证据 | `crates\flux-mind-core\BUILD-RESULTS.txt`、`reports\rust-core-verify.log`、`reports\tauri-core-wire-test.log` |
| Rust crate 源码 | `crates\flux-mind-core\src\{lib,model,object_manipulation,plaintext}.rs` |
| 安装模式 / 提权证据（生成的 nsi） | `src-tauri\target\release\nsis\x64\installer.nsi`（第 41 行 `!define INSTALLMODE "perMachine"`、第 104 行 `RequestExecutionLevel admin`） |
| NSIS 卸载钩子（SHELL_CONTEXT） | `src-tauri\nsis-hooks.nsh` |
| 自定义 NSIS 模板 | `src-tauri\nsis-template.nsi` |
| M5 十三项安装验收读数（对照） | `reports\m5-install-verify.jsonl`（`total=13, failed=0`） |
| M4 旧包备份（S1 夹具） | `reports\m4-setup-legacy.exe`（1,298,696 B / SHA256 `F8B5B902412567B9D2DE9B75F0E20395264251EB9A25B5D3A1844399CE7D96CD`） |
| 供应链扫描证据 | `reports\audit-pnpm-{prod,full}.json`、`reports\osv-crates.json`、`reports\osv-summary.txt`、`reports\cargo-tree-windows.txt`、`reports\cargo-audit.json` |
| 第三方声明清单 | `reports\third-party-crates-windows.json`（75 条）、`reports\third-party-crates.json`、`reports\third-party-crates.txt` |
| M1/M2/M3 验收读数 | `reports\m1-verify.jsonl`、`reports\m2-verify.jsonl`、`reports\m3-verify.jsonl` |
| 里程碑与路线总台账 | `docs\target-windows-app.md`（§5 里程碑表 + §14 M6 收口） |
| 阶段二依据 | `docs\feasibility-rust-rewrite.md`（§3 形态判定、§5 阶段 0–3、§6 决策门 G1/G2/G3） |

## 6. 工具坑（本轮新增 + 沿用，都会再踩）

**M6 轮新增**：

1. **stable toolchain 的 `rustfmt.exe` 是坏镜像** —— 文件能读（`File.OpenRead` 成功），
   但 `CreateProcess` 报「文件或目录损坏且无法读取（os error 1392）」，**3/3 次全败**。
   `cargo fmt` 会调 stable 的 rustfmt ⇒ **必然失败（退出码 1），但这与源码格式无关**。
   **绕过**：直接用 `C:\Users\Duanyi\.rustup\toolchains\1.90.0-x86_64-pc-windows-msvc\bin\rustfmt.exe
   --edition 2021 --check <file>` 逐文件跑（该 toolchain 的 rustfmt 1.8.0-stable 正常）。
   ⚠ 别把这个失败当成「代码格式没过关」。
2. **`SHELL_CONTEXT` 是 NSIS 原生根键，不是 `!define` 宏** —— 用 `!define` 过滤 grep NSIS 脚本
   会把它漏判成「不存在」，从而得出错误结论。
3. **perMachine 必须同步改 `src-tauri\nsis-hooks.nsh`** —— 否则「关联写 HKLM、钩子找 HKCU」，
   `.fmm` 键卸载后必然残留（M4 修过的缺陷会在新模式下复发）。
4. **M5 验收脚本用 `Clear-RecordedInstallKeys` 手动删注册表键**，掩盖了「卸载后路径记录键残留」的真实状态
   —— 是判据盲点。M6 脚本改成「先卸载、再读真实状态」，不手动清理。
5. **改了 `src-tauri` 就必须重建 + 重跑真机验收** —— 否则「验收读数」与「源码」脱节，
   台账里的哈希就变成了假证据。本轮因此重打安装包并重跑 16 项。
6. **crate 的 `cargo test` 与 `src-tauri` 的 `cargo test` 是两套 target 目录**
   （crate 自带 `[workspace]`）—— 跑哪个要带对 `--manifest-path`。
7. **`cargo` 的 `failed to save last-use data / file is not a database` 是缓存告警**，
   不影响构建；但若 `cargo fmt` 也报 1392，先怀疑 rustfmt.exe 本体（坑 1），不要怀疑源码。
8. **删 `$CARGO_HOME\.global-cache` 会被本机安全策略拦**（bash delete-like 判定）——
   想修缓存就别走删除这条路（改用别的 toolchain 即可）。

**沿用**：

9. **NSIS `LicenseData` 是【编译期】指令** —— makensis 编译时读文件，必须指向构建机上存在的文件，
   不能用运行期的 `$PLUGINSDIR`。⇒ **上游模板不需要任何许可证相关补丁。**
10. **NSIS 不允许宏重定义 / 函数重定义**（`SetContext`、`RestorePreviousInstallLocation` 都试过，均退出码 1）。
11. **NSIS 字符串上限 8192 字节**。
12. **`pnpm audit` 在 npmmirror 源报 `ERR_PNPM_AUDIT_ENDPOINT_NOT_EXISTS`**（退出码 1、stdout 空）——**不是漏洞**。
13. **`cargo audit` 在本机永久失败**（GitHub advisory-db 直连被 TLS 重置）——**不是漏洞**。
14. **OSV `querybatch` 一次查 411 个包会超时**（90 s 不够），必须分批（40 个/批）。
15. **可恢复删除的唯一路径是顶层、只带字面目标的 `rm -- "<绝对路径>"`**，
    且必须**单独成一条命令**。注册表键删除用 `reg.exe delete 'HKCU\…' /f`。
16. **PrintWindow 抓屏要按 `GetDpiForWindow` 换算位图尺寸**（本机 DPI 168 / scale 1.75，
    逻辑 477×391 → 位图 835×684）。
17. **本机 `git push` 必须显式换 openssl 后端**：用户全局配的 `http.sslBackend=schannel`
    → 经本地代理 `127.0.0.1:7897`（verge-mihomo）握手必失败（退出码 128）；
    加 `-c http.sslBackend=openssl` 后成功。**直连反而会挂死。**
    ⇒ 标准写法：`git -C <repo> -c http.sslBackend=openssl push origin main`；
    核验同理加 `-c http.sslBackend=openssl ls-remote`。
    ⚠ openssl 路线**偶发** `TLS connect error: … unexpected eof while reading`（代理侧断链）→ **重试通常即成功**。
18. **本机 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 对 WebView2 158 不生效**；
    要开 CDP 调试端口只能改 `tauri.conf.json` 加 `additionalBrowserArgs` 重新构建，
    而重新构建出来的二进制与交付包内那份**字节不同** ⇒ 等于拿另一个文件在验收。
    ⇒ 用「真实安装件 + PrintWindow 像素 + 画布哈希对比」取证。
19. **包内 exe ≠ `target\release\fluxmindmap.exe`**（字节数相同、内容不同）。
    判定交付物一致性只能拿**包内 payload** 比（7-Zip 抠出来求哈希）。
20. **NSIS 钩子必须挂 `POSTUNINSTALL`**（挂 `PREUNINSTALL` 的话，后面的 `APP_UNASSOCIATE` 会把键又建回来）。
21. **卸载钩子的判据要看「还原后的默认值」，不能只看「备份值」**（M4 坑，见 `docs\handoff-m4.md` §3）。
22. **cargo 没有 rustup shim**：每个新 shell 都要设 `CARGO_HOME=C:\Users\Duanyi\.cargo`、
    `RUSTUP_HOME=C:\Users\Duanyi\.rustup`，并把
    `C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin` **前置**进 PATH。
    全局 `C:\Users\Duanyi\.cargo\bin\tauri.exe` **已损坏**，Tauri CLI 一律走 `pnpm exec tauri`。
23. **别用 `Set-Location` 进目录**（会被安全策略拦）；用 `git -C` / `pnpm -C` / `cargo --manifest-path`。
24. **NSIS 缓存是共享的**：`%LOCALAPPDATA%\tauri\NSIS`（本机 = 3.11）。改版本前先想清楚会不会顶掉别人的。
25. **PowerShell 嵌套数组字面量会被展平** —— `@(@('a','b'),@('c','d'))` 变一维，
    于是 `$kv[0]` 取到的是**单个字符**而不是待替换串 ⇒ 批量替换脚本会把文档逐字符乱改。
    本轮因此写坏过 `docs\m6-acceptance.md` 与 `docs\m4-presigning-checklist.md`（已按盘上读数整篇重写）。
    ⇒ **改 markdown 用 `edit` 工具逐处替换或整篇 `write` 重写，不要写「数组 + 索引」的 `.Replace()` 脚本。**

## 7. 已验证 / 推断 / 未验证

### 已验证（本机实测，有逐字读数）

- **十六项真机安装验收全过**（`reports\m6-install-verify.jsonl`，`total=16, failed=0`）：
  装前清场、机器级全新安装落 `D:\Program Files\fluxmindmap`、记账在 `HKLM\Software\kizemo\FluxMindmap`、
  覆盖装在原路径、安装出的 exe == 包内 payload（两边 SHA256 相同）、
  第三方声明随程序安装（249,570 B）、**All Users** 开始菜单快捷方式（`C:\ProgramData\…`）、卸载器存在、
  `HKLM\Software\Classes\.fmm` 关联（open = `<installDir>\fluxmindmap.exe "%1"`）、
  **HKCU 无残留**、**双击 `.fmm` 真被打开**（窗口标题 `tmp-m6-open.fmm — FluxMindmap`）、
  卸载清场（关联类键 + 目录全清）、路径记录键**刻意保留**、卸载后重装仍装同一路径。
- **生成物证据**：生成的 `installer.nsi` 里 `!define INSTALLMODE "perMachine"` 与
  `RequestExecutionLevel admin` 均命中（脚本正则断言）。
- **Rust crate 全绿**：`cargo test --offline` → **61 passed; 0 failed**（+ 1 doctest）；
  `cargo build --offline --release` → 成功；`cargo clippy --offline --all-targets` → **0 告警**；
  `rustfmt --edition 2021 --check`（1.90.0 toolchain）四个源文件 → **全部 exit=0、零 diff**。
- **接线后 src-tauri 测试 7/7 过**（含新增的 `rust_core_plaintext_round_trip_through_the_command_boundary`
  与 `rust_core_rejects_empty_plaintext`）。
- **crate 与 mind-elixir JSON 兼容**：`model.rs` 的 `serde(rename)` 已处理
  `hyperLink` / `branchColor` / `dangerouslySetInnerHTML` / `textDecoration`；
  `MindElixirData` 的根键是 `nodeData`（= `map.getData()` 的形状）。
- **「卸载后安装路径记录键残留」是上游行为**：用 **M4 旧包（currentUser）** 对照实测一致。

### 推断（有间接证据，但没直接量到）

- 「标准用户运行安装包会看到 UAC 提权对话框」——`RequestExecutionLevel admin` 是模板生成的，
  但**本机验收账号本身是管理员**（`IsAdmin=True`），父进程已带管理员令牌 ⇒ 启动时不再二次弹 UAC。
  ⇒ **标准用户下的表现未实测**（见未验证项）。
- 「crate 的 `plaintext` 语义与 mind-elixir 完全一致」——**只由 crate 内部测试保证**，
  **没有与 JS 实现做过逐字节对拍**（对拍基建尚未建）。

### 未验证 / 未做（**不得当成已验**）

1. **前端尚未切到 Rust 数据核心** —— command 通路已通、契约已被测试锁住，但**没有任何前端调用**；
   用户可见行为与 M3–M5 完全一致。
2. **阶段一单元完成度 4/8** —— 已做 `types`→serde、`plaintextToMindElixir`、`mindElixirToPlaintext`、
   `objectManipulation`；**未做** `treePatch` 的 `diffTree` / `applyDataOps`、`pubsub`、`historyStack`。
3. **没有做「逐字节对拍」** —— `rust-anything` 的 `gate` 工具链本机未装（需 `npm i -g rust-anything` + Go + 网络）。
4. **crate 依赖树未重跑 OSV 漏洞扫描**；**第三方声明 `THIRD-PARTY-NOTICES.txt` 已相对当前依赖树过期**
   —— 新增传递依赖 **`zmij v1.0.23`** 已在 `crates\flux-mind-core\Cargo.lock`（第 104 行）与
   `src-tauri\Cargo.lock`（第 4368 行）里，但**不在**声明文件中 ⇒ 交付前必须重生成。
5. **标准用户账号下的安装未实测**（UAC 提权路径）。
6. **无 D 盘机器的 C 盘回落分支未在真机上跑过**（本机有 D 盘）。
7. 「无 WebView2 且无网」的整段安装未实测。
8. 多机 / 多版本 Windows 矩阵验证未做（只在本机一台 Windows 上验过）。
9. 真人手点：系统「打开 / 保存」对话框、`Ctrl+V` 粘贴图片、资源管理器拖入。
10. 高 DPI 多显示器、几百节点以上**大导图性能**。
11. **单实例**：未引入 `tauri-plugin-single-instance`，双击第二个 `.fmm` 会开第二个进程。
12. **无 git tag、无 GitHub Release、无 `tauri-updater` 自动更新通道**。
13. **NSIS 钩子的第三条分支**（`.fmm` 原本属于**别的程序**）只有代码推理，**未真机验证**。
14. **CDP 功能回归未在安装版上跑**（原因见 §6 坑 18）。

## 8. 下阶段计划（按优先级）

1. **M7 = 阶段二继续：补齐 crate 缺的 4 个阶段一单元** —— `treePatch` 的 `diffTree` / `applyDataOps`
   （最难的一块）、`pubsub`、`historyStack`。参照 `docs\feasibility-rust-rewrite.md` §5 阶段 1。
2. **先建「对拍基建」再写代码** —— 两条路：① 装 `rust-anything` + Go 跑它自带的 `gate`
   （逐字节对拍 + fmt + clippy + test + unsafe + stub 全绿才放行）；② 自建轻量 harness：
   `node` 跑 `vendor\mind-elixir` 的 `mindElixirToPlaintext` / `plaintextToMindElixir`，
   与 crate 的同名函数在**同一批输入**上逐字节比对（**优先做这个**，不依赖网络）。
3. **前端接入（二选一，需用户拍板）** ——
   A. **新功能**：纯文本大纲导入 / 导出，走已接好的 `fm_plaintext_to_map` / `fm_map_to_plaintext`；
   B. **替换既有数据层调用**：把前端 4 处数据层调用换成 Rust binding（风险更高，要先有对拍网兜底）。
4. **补 crate 依赖树的 OSV 漏洞扫描 + 重生成 `THIRD-PARTY-NOTICES.txt`**（两者都随 crate 变更而过期了）。
5. **真机补测**：① 标准用户账号下跑一遍安装（验 UAC 提权路径）；② 无 D 盘（或禁用 D 盘）的机器上跑一遍，
   确认回落 `C:\Program Files\fluxmindmap`；③ 干净虚拟机上跑无 WebView2 的安装路径。
6. **发布**：git tag + GitHub Release + `tauri-updater`（`bundle.createUpdaterArtifacts`）。
   ⚠ 未签名包对外分发会被 SmartScreen 拦（已知且接受，但发 Release 前要让用户知情）。
7. **可选**：单实例插件、MSIX/MSI 打包（若要 Store 或企业分发）。
8. **签名（仅当用户改主意）**：见 `docs\m4-presigning-checklist.md` §8.4 的标准动作。

## 9. 待用户裁决

1. **前端接入走 A（新功能：纯文本导入/导出）还是 B（替换既有 4 处数据层调用）？**
   本轮只把通路打通，没有替用户选。
2. **是否现在就发 git tag + GitHub Release？** 未签名包对外分发会被 SmartScreen 拦（已知且接受）。
3. **crate 缺的 `treePatch`（diff/apply）要不要做？** 它是阶段一最难的一块（估 4 人日），
   而它的收益取决于「前端是否真的把数据层换成 Rust」——若只做新功能（路线 A），`treePatch` 可以后置。

## 10. git 状态（本轮收口时）

```
分支：main
本轮提交：47bf692f9ec000559324abb60d5dfb8d61881ed2
        「M6: installMode 改 perMachine + 未签名交付裁决 + 阶段二 Rust 核心接入 Tauri command 通路」
        25 files changed, 4413 insertions(+), 101 deletions(-)
推送结果：✅ 已推送 origin/main（8d4bb0c..47bf692）；ls-remote 回读 refs/heads/main = 47bf692…（与本地 HEAD 一致）
推送方式（本机唯一可行写法）：git -C <repo> -c http.sslBackend=openssl push origin main
                      —— schannel 后端经代理必失败、直连必挂死，见 §6 坑 17
推送核验：git -C <repo> -c http.sslBackend=openssl ls-remote origin refs/heads/main
                      返回的 sha 与本地 HEAD 一致即算推送成功
                      —— 远端 head 具体 sha 以 ls-remote 实时回读为准，不在本文件写死
本轮改动文件：
  M .gitignore                          —— 忽略 reports/tmp-m6-* 与 crates/*/target/
  M src-tauri/tauri.conf.json            —— bundle.windows.nsis.installMode = "perMachine"
  M src-tauri/nsis-hooks.nsh             —— 硬编码 HKCU → SHELL_CONTEXT（重写）
  M src-tauri/Cargo.toml                 —— 加 path 依赖 flux-mind-core
  M src-tauri/Cargo.lock                 —— 加 flux-mind-core
  M src-tauri/src/lib.rs                 —— 加 fm_plaintext_to_map / fm_map_to_plaintext + 2 个契约测试
  A crates/flux-mind-core/Cargo.toml     —— 独立 workspace + serde / serde_json
  A crates/flux-mind-core/Cargo.lock
  A crates/flux-mind-core/src/lib.rs
  A crates/flux-mind-core/src/model.rs
  A crates/flux-mind-core/src/object_manipulation.rs
  A crates/flux-mind-core/src/plaintext.rs
  A crates/flux-mind-core/BUILD-RESULTS.txt
  A reports/m6-install-verify.ps1 / .jsonl
  A reports/build-m6.log / build-m6b.log
  A reports/rust-core-verify.log / tauri-core-wire-test.log
  A docs/m6-acceptance.md / docs/handoff-m6.md
  M docs/m4-presigning-checklist.md      —— 标题/§0/§6/§8/§11 按 M6 改写
  M docs/target-windows-app.md           —— 里程碑表 + §14 M6 收口
  M docs/handoff-m5.md                   —— 顶部加「本文件已由 handoff-m6 接手」指针
```
