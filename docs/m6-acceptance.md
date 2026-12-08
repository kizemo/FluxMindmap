# M6 · 验收记录（installMode 改造 + 未签名交付裁决 + 阶段二 Rust 核心接线）

> **日期**：2026-12-09 · **仓库**：`F:\soft\00selfmade\FluxMindmap` · **分支**：`main`
> **上一棒**：`docs\handoff-m5.md`（M5 收口）——本文件接手。
> **本文件所有具体值（字节数 / SHA256 / 路径 / 计数）均为 2026-12-09 当场回读盘上产物得到**，不是从摘要抄的。
>
> **本轮执行的用户三条裁决**：
> 1. **不采购代码签名证书** → 交付未签名包（解除 M4/M5 的「唯一硬阻塞」）
> 2. **启动阶段二（Rust 数据核心）**
> 3. **`installMode` 从 `currentUser` 改成 `perMachine`**（关系到标准用户下 Program Files 的写权限）
>
> **⚠️ 修订说明**：本文件初版被一段批量替换脚本写坏（数字逐位被破坏），已整篇重写。
> 现状：**所有数字均由 `Get-Item` / `Get-FileHash` / `7z l` / `Select-String` 在盘上直接回读**，
> 并与 `reports\m6-install-verify.jsonl`（机器读数）逐项对齐。

---

## 0. 一句话结论

**三条裁决全部落地。** ① `installMode` 已切 `perMachine` 并真机复验 **16/16 通过**；
② 「代码签名证书」不再是阻塞项，交付物改为**已记录哈希的未签名包**；
③ 阶段二 Rust 数据核心 crate 已落盘 `crates\flux-mind-core\`，**并已接入 `src-tauri` 的 Tauri command 通路**，
crate 61 项单测 + 边界契约 2 项测试全绿、clippy 0 告警、rustfmt 零 diff。
M5 遗留的唯一硬阻塞**已解除**，本项目当前**没有硬阻塞**。

---

## 1. 裁决 3 · `installMode`：`currentUser` → `perMachine`

### 1.1 改了什么

| 文件 | 改动 |
|---|---|
| `src-tauri\tauri.conf.json` | `bundle.windows.nsis` 新增 `"installMode": "perMachine"` |
| `src-tauri\nsis-hooks.nsh` | **重写**：把硬编码的 `HKCU` 全部换成 NSIS 原生根键 `SHELL_CONTEXT` |

### 1.2 语义变化（实测读数）

| 项 | M5（currentUser） | M6（perMachine） |
|---|---|---|
| 安装路径记账键 | `HKCU\Software\kizemo\FluxMindmap` | **`HKLM\Software\kizemo\FluxMindmap`**（值 = `D:\Program Files\fluxmindmap`） |
| `.fmm` 扩展名关联 | `HKCU\Software\Classes\.fmm` | **`HKLM\Software\Classes\.fmm`**（默认 = `FluxMindmap Map`） |
| 开始菜单快捷方式 | `%APPDATA%\…\Programs\FluxMindmap.lnk`（仅当前用户） | **`C:\ProgramData\Microsoft\Windows\Start Menu\Programs\FluxMindmap.lnk`**（All Users 根） |
| 卸载器 | `<installDir>\uninstall.exe` | 同左（**79,545 B**） |
| 提权 | 不需要 | `RequestExecutionLevel admin` → **标准用户会看到 UAC 提权对话框** |
| 默认安装路径 | `D:\Program Files\fluxmindmap`（M5 定的自定义模板策略，未改） | 同左 |

### 1.3 为什么必须改 `nsis-hooks.nsh`（本轮最容易踩的坑）

Tauri 的 `APP_ASSOCIATE` / `APP_UNASSOCIATE` 宏用的是 **NSIS 原生根键 `SHELL_CONTEXT`**，
该根键随 `SetShellVarContext` 在 HKCU / HKLM 之间切换：`currentUser` → HKCU，`perMachine` → HKLM。

- 若卸载钩子**写死 `HKCU`**，perMachine 下就会出现「**关联写进 HKLM、卸载钩子去 HKCU 找**」
  ⇒ 卸载后 `.fmm` 扩展名键**必然残留**（这正是 M4 修过一次的缺陷，会在 perMachine 下复发）。
- 改成 `SHELL_CONTEXT` 后，同一份钩子在 `currentUser` / `perMachine` / 未来的 `both` 下都正确，
  以后再切模式不必再改钩子。

> **搜索陷阱**：`SHELL_CONTEXT` **不是 `!define` 出来的宏**，是 NSIS 编译器内建根键。
> 用 `!define` 过滤去 grep NSIS 脚本会把它**漏判成「不存在」** —— 本轮已记录该坑。

### 1.4 生成物证据（可回读）

`src-tauri\target\release\nsis\x64\installer.nsi`（本轮 `Select-String` 实读行号）：

- **第 41 行**：`!define INSTALLMODE "perMachine"`
- **第 104 行**：`RequestExecutionLevel admin`
- （第 107–108 行是 `currentUser` 分支：`RequestExecutionLevel user`；第 111–123 行是 `both` 分支的
  `MULTIUSER_INSTALLMODE_*` 宏与 `RestorePreviousInstallLocation` 函数）

验收脚本 `reports\m6-install-verify.ps1` 对前两点做了正则断言（`nsis-installmode-permachine` 项，PASS）。

### 1.5 产物标识（当前交付物 · 2026-12-09 00:29:22 重建后）

| 项 | 实测读数 |
|---|---|
| 安装包路径 | `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe` |
| 安装包大小 | **3,118,527 B**（2.97 MiB） |
| 安装包 SHA256 | `307C7B082D160C93D78919D29681A17A0FD1DDCBDB29117E9BBEB3DB6E769A2F` |
| 安装包 mtime | 2026-12-09 00:29:22 |
| 包内文件 | **10 项**（7-Zip `l -slt` 实读） |
| ├ `fluxmindmap.exe` | 3,663,872 B，SHA256 `B630FE57318CC0B9805A616736801DF8ABDBA9873C8F7DC29866CE682D8794E1` |
| ├ `uninstall.exe` | 79,545 B（安装后实测） |
| ├ `THIRD-PARTY-NOTICES.txt` | 249,570 B |
| ├ `$TEMP\MicrosoftEdgeWebview2Setup.exe` | 1,846,536 B |
| ├ `$PLUGINSDIR\System.dll` | 12,288 B |
| ├ `$PLUGINSDIR\modern-wizard.bmp` | 26,494 B |
| ├ `$PLUGINSDIR\nsDialogs.dll` | 9,728 B |
| ├ `$PLUGINSDIR\nsis_tauri_utils.dll` | 34,304 B |
| └ `$PLUGINSDIR\StartMenu.dll` | 13,316 B |
| 安装后 exe SHA256 | `B630FE57318CC0B9805A616736801DF8ABDBA9873C8F7DC29866CE682D8794E1`（**与包内 payload 逐字节一致**） |
| 包内无 `.pdb` / 无 sourcemap | ✅ |
| 前端产物 | `dist\assets\index-CpMBpEYs.js`(**133,924 B**) + `dist\assets\index-BO7lHTSy.css`(**18,751 B**)，与 M3 一致（Rust 侧改动不影响前端产物，属预期） |

> **M5 旧包对照**：`3,059,638 B` / SHA256 `5B44C95F14565951B710B3EFD20E46A42FE3B7534A337A6C084DCFC1549B0819`
> / mtime 2026-12-08 21:59:30（currentUser 模式），留档在 `docs\handoff-m5.md`。

---

## 2. 裁决 1 · 不采购签名证书 → 交付未签名包

### 2.1 裁决内容

**本项目不再采购代码签名证书，交付未签名安装包。** 这是产品决策，不是技术阻塞。
M4 / M5 文档里写的「唯一硬阻塞 = 代码签名证书」**自本轮起不再成立**。

### 2.2 已知且接受的后果

| 项 | 后果 |
|---|---|
| SmartScreen | 从网上下载时弹「Windows 已保护你的电脑 / **未知发布者**」，用户需点「更多信息 → 仍要运行」 |
| 文件属性 | 安装包与包内 exe 的「数字签名」栏为空 |
| 信誉 | 首次下载后若不解除阻止，Windows 可能标记「来自互联网」→ 需「解除阻止」 |
| UAC | perMachine 模式下**标准用户**会看到提权对话框（安装到 Program Files 的必要代价） |
| 杀毒误报 | 未签名二进制偶发被启发式引擎误报，属行业常态；可考虑后续做提交白名单 |

### 2.3 Tauri 侧配置现状（有意保持未配置）

`tauri.conf.json` 中 `bundle.windows.certificateThumbprint` / `timestampUrl` /
`digestAlgorithm` / `timestampAlgorithm` **一律不填** —— 没有证书，填了也无法生效。

### 2.4 「未签名」不等于「未验证」

本项目的交付可信度由**可回读哈希 + 逐项验收记录**承担，而不是由 Authenticode 承担：

- 安装包 SHA256 见 §1.5，验收脚本每跑一次都会重新计算并比对；
- 安装后 exe 与包内 payload 的 SHA256 比对是硬判据（`installed-exe-matches-payload`）；
- 逐项安装行为读数留档在 `reports\m6-install-verify.jsonl`（机器可读，`total=16, failed=0`）。

### 2.5 将来若仍然要签名（标准动作，留档备用）

1. `tauri.conf.json` 填 `bundle.windows.certificateThumbprint` 等四项 → Tauri 给包内二进制签名；
2. 对最终 `setup.exe` 再跑 `signtool sign /fd SHA256 /tr <timestampUrl> /td SHA256 /sha1 <thumb> setup.exe`；
3. `signtool verify /pa /v setup.exe` 验证时间戳与链；
4. 回归跑一遍 `reports\m6-install-verify.ps1`（签名后哈希会变，payload 比对判据仍成立）。

---

## 3. 裁决 2 · 阶段二 Rust 数据核心（启动并接线）

### 3.1 依据

- 路线形态：**形态 C（数据层 Rust 化 + 渲染层保留 JS）** —— `docs\feasibility-rust-rewrite.md` §5 判定；
- 绑定形态：**Tauri command**（不是 wasm / napi）—— `docs\target-windows-app.md` §5；
- 阶段二预算：约 10 人日（`docs\target-windows-app.md` §5）。

### 3.2 crate 结构（2026-12-09 回读盘上）

`crates\flux-mind-core\`（**独立 workspace**，`Cargo.toml` 带 `[workspace]` 空表，避免与 `src-tauri` 抢 target 目录锁）：

| 文件 | 字节 | 内容 |
|---|---|---|
| `Cargo.toml` | 464 | 独立 workspace + `serde` / `serde_json` 依赖（**只依赖这两个**，减少供应链面） |
| `Cargo.lock` | 2,672 | 依赖锁定（`serde v1.0.229` / `serde_json v1.0.157` / `serde_core v1.0.229` / `serde_derive v1.0.229` / `zmij v1.0.23` / `itoa v1.0.19` / `memchr v2.8.4`） |
| `src\lib.rs` | 2,153 | crate 入口，pub use 各模块 |
| `src\model.rs` | 18,935 | 数据模型：`NodeObj` / `NodeStyle` / `Tag` / `TagObj` / `NodeImage` / `Direction` / `Delta` / `ArrowStyle` / `Arrow` / `Summary` / `SummaryStyle` / `MindElixirData` / `Uid`；字段名与 mind-elixir JSON 兼容，`serde(rename)` 已处理 `hyperLink` / `branchColor` / `dangerouslySetInnerHTML` / `textDecoration`；根键 `nodeData` |
| `src\object_manipulation.rs` | 19,052 | 纯逻辑树操作：`get_node_by_id` / `find_path_by_id` / `insert_node` / `insert_parent_node` / `remove_node` / `move_node` / `is_descendant_or_self` / `NodePath` / `TreeError` / `InsertPosition` / `MovePosition`（按 **path** 而非 parent 指针寻址） |
| `src\plaintext.rs` | 45,111 | 纯文本互转：`plaintext_to_mind_elixir` / `plaintext_to_mind_elixir_with` / `mind_elixir_to_plaintext` / `escape_topic` / `unescape_topic` / `PlaintextError` |
| `BUILD-RESULTS.txt` | 8,984 | worker 落盘的验证记录（退出码汇总） |

### 3.3 边界约束（务必沿用）

- **内核 `vendor\mind-elixir` 一行不改**（MIT 义务）—— Rust 侧是**重实现**，不是替换内核；
- crate **只依赖 serde + serde_json**，必须能 `cargo --offline` 构建（本机无 RustSec 库直连，见 §6）；
- crate 是**独立 workspace**（`Cargo.toml` 带 `[workspace]` 空表），不与 `src-tauri` 抢 target 目录锁。

### 3.4 独立验证读数（2026-12-09 当场跑，非推断）

证据：`crates\flux-mind-core\BUILD-RESULTS.txt`（worker 落盘）与 `reports\rust-core-verify.log`（本会话独立复核）。

| 命令 | 结果 | 备注 |
|---|---|---|
| `cargo test --offline` | **61 passed; 0 failed**（另 **1** 个 doctest 通过） | 退出码 0 |
| `cargo build --offline --release` | **成功**（`Finished release profile`） | 退出码 0 |
| `cargo clippy --offline --all-targets` | **0 告警** | 退出码 0（`CLIPPY_EXIT=0`） |
| `cargo fmt --check` | ⚠️ **退出码 1，但不是格式问题** —— 见下 | `cargo-fmt=1` |
| `rustfmt --edition 2021 --check`（1.90.0 toolchain，四个源文件逐个） | **全部 exit=0，零 diff** | `rustfmt-1.90-check=0` |

> **`cargo fmt` 失败的真因**：**stable toolchain 的 `rustfmt.exe` 是坏镜像** ——
> 文件本身可读（`File.OpenRead` 成功），但 `CreateProcess` 报
> 「文件或目录损坏且无法读取（os error 1392）」，3/3 次全部失败。
> `cargo fmt` 会调 stable 的 rustfmt ⇒ 必然失败。
> **绕过办法**：直接用 `C:\Users\Duanyi\.rustup\toolchains\1.90.0-x86_64-pc-windows-msvc\bin\rustfmt.exe --edition 2021 --check <file>`，
> 逐个文件跑（该 toolchain 的 rustfmt 正常）。
> 这是**环境缺陷，不是代码缺陷**，但会一直误导「代码格式没过关」的结论，必须记。
>
> 另：`cargo` 偶尔打印 `failed to save last-use data / file is not a database`（Error code 26），
> 那是本地 registry 缓存告警，**不影响构建与测试结果**。

### 3.5 绑定形态落地（`target-windows-app.md` §5 规定的 **Tauri command**）

本轮把 crate 接进了 `src-tauri`，打通 command 通路：

| 改动 | 位置 |
|---|---|
| path 依赖 | `src-tauri\Cargo.toml` → `flux-mind-core = { path = "../crates/flux-mind-core" }` |
| 两个 Tauri command | `src-tauri\src\lib.rs` → `fm_plaintext_to_map` / `fm_map_to_plaintext`，已注册进 `invoke_handler` |
| 契约测试 | `src-tauri\src\lib.rs` → `rust_core_plaintext_round_trip_through_the_command_boundary` / `rust_core_rejects_empty_plaintext` |

| 命令 | 入参 | 出参 |
|---|---|---|
| `fm_plaintext_to_map(text, root_name)` | 纯文本大纲 + 根节点名 | `map.getData()` 形状的 JSON 字符串（前端可直接 `map.refresh`） |
| `fm_map_to_plaintext(data)` | `map.getData()` 形状的 JSON | 纯文本大纲字符串 |

`cargo test --offline`（`src-tauri`）→ **7 passed; 0 failed**（原 5 个 + 本轮新增 2 个）；
证据 `reports\tauri-core-wire-test.log`（`test result: ok. 7 passed; 0 failed`）。

> **前端目前还没有调用这两个 command** ——「纯文本大纲导入/导出」是**新功能，属 M7 范围**。
> 本轮只把**通路打通并用测试锁住编解码契约**，不改动任何用户可见行为。
> 「Rust 数据核心已启用」这种说法**目前不成立**，只能说「通路已打通、契约已用测试锁住」。

### 3.6 接线 ⇒ 必须重建 + 重跑验收（证据与源码一致）

改了 `src-tauri` 就不拿接线前的包冒充交付物：重建 → 新哈希 → 用新包重跑 16 项真机验收。
本文件 §1.5 与 §4 的全部读数均来自**重建后的新包**：

- 重建：`pnpm exec tauri build` → `Finished release profile in 2m 58s`，日志 `reports\build-m6b.log`
- 新包：**3,118,527 B** / SHA256 `307C7B08…A2F` / mtime 2026-12-09 00:29:22
- 新包重跑验收：**16/16 通过**（`reports\m6-install-verify.jsonl` 已更新为新读数）
- 前端产物未变（`index-CpMBpEYs.js` 133,924 B + `index-BO7lHTSy.css` 18,751 B）——Rust 侧改动不产生新的前端资产

---

## 4. 验收汇总（16/16 全过 · `total=16, failed=0`）

脚本：`reports\m6-install-verify.ps1` → 读数：`reports\m6-install-verify.jsonl`（机器可读），退出码 0。

| # | 判据 | 关键读数 |
|---|---|---|
| 1 | `installer-exists` | 3,118,527 B / SHA256 `307C7B08…A2F` / mtime 2026-12-09 00:29:22 |
| 2 | `package-payload` | 10 项；含 `$TEMP\MicrosoftEdgeWebview2Setup.exe` 与 `THIRD-PARTY-NOTICES.txt` |
| 3 | `nsis-installmode-permachine` | 生成 nsi 第 41 行 `!define INSTALLMODE "perMachine"` + 第 104 行 `RequestExecutionLevel admin` |
| 4 | `s0-field-cleared` | 清场后：HKLM/HKCU 安装目录键均空、无残留目录、旧体夹具已卸 |
| 5 | `s1-fresh-install-machine-scope` | `actualDir = expectedDir = D:\Program Files\fluxmindmap`；记账落在 `HKLM\Software\kizemo\FluxMindmap` |
| 6 | `s2-reinstall-same-path` | `dirBefore = dirAfter = D:\Program Files\fluxmindmap`（原地覆盖，不搬家） |
| 7 | `installed-exe-matches-payload` | 安装后与包内 payload SHA256 均 `B630FE57…94E1` |
| 8 | `third-party-notices-installed` | `<installDir>\THIRD-PARTY-NOTICES.txt` = 249,570 B |
| 9 | `start-menu-shortcut-all-users` | `C:\ProgramData\Microsoft\Windows\Start Menu\Programs\FluxMindmap.lnk`，**在 All Users 根** |
| 10 | `uninstaller-present` | `<installDir>\uninstall.exe`（79,545 B） |
| 11 | `registry-fmm-assoc-machine-scope` | `HKLM:\Software\Classes\.fmm` → progId `FluxMindmap Map` → open = `<installDir>\fluxmindmap.exe "%1"` |
| 12 | `hkcu-free-of-machine-scope-keys` | HKCU 无 `.fmm` 关联键、无安装目录键 |
| 13 | `double-click-opens` | 进程路径 = 安装目录 exe，窗口标题 `tmp-m6-open.fmm — FluxMindmap`，pid **701364** |
| 14 | `uninstall-clears-machine-scope` | 退出码 0；目录删除；扩展名键 / progid 键 / 卸载注册表键**均清干净** |
| 15 | `install-location-record-kept-for-reinstall` | 卸载后 `HKLM\Software\kizemo\FluxMindmap` 值仍 = `D:\Program Files\fluxmindmap`（**刻意保留**，见 §5.1） |
| 16 | `s5-reinstall-after-uninstall-same-path` | 卸载后再装，仍落到 `D:\Program Files\fluxmindmap` |

---

## 5. 已知缺陷与误判纠正

### 5.1 「卸载后安装路径记录键残留」是上游既有行为，不是缺陷

- **现象**：卸载后 `HKLM\Software\kizemo\FluxMindmap`（值 = 安装目录）仍存在。
- **对照实测**：用 **M4 旧包**（currentUser 模式）真装一次再卸载，`HKCU\Software\kizemo\FluxMindmap` 同样残留
  ⇒ **与本轮 perMachine 改造无关，是上游模板既有行为**。
- **根因**：上游模板仅在用户**勾选「删除应用数据」**时才 `DeleteRegKey SHCTX "${MANUPRODUCTKEY}"`；
  静默卸载（`/S`）不勾 ⇒ 保留。
- **为什么必须保留**：该键正是「卸载后重装仍装同一路径」的实现基础
  （`RestorePreviousInstallLocation` 读它）。删了它就会每次重装都回到默认路径。
- **处置**：M6 脚本把判据**拆成两项** —— `uninstall-clears-machine-scope`（关联类键 + 目录必须清干净）
  与 `install-location-record-kept-for-reinstall`（路径记录键**刻意保留**），并新增
  `s5-reinstall-after-uninstall-same-path` 验证它的实际用途。

### 5.2 M5 验收脚本的判据盲点（已修正）

`reports\m5-install-verify.ps1` 里有一处 `Clear-RecordedInstallKeys`，**手动删注册表键**
来让「卸载清场」判据通过 —— 这**掩盖了** §5.1 的真实残留。
M6 脚本已改为「**先卸载、再读真实状态**」，不手动清理，判据不再自证。

### 5.3 两份 M6 文档曾被批量替换脚本写坏（已重写）

初版 `docs\m6-acceptance.md` 与 `docs\m4-presigning-checklist.md` 被一段 PowerShell 批量 `.Replace()` 脚本
写坏（**嵌套数组字面量被展平 ⇒ `$kv[0]` 取到单个字符 ⇒ 逐字符乱替换**）。
两文件已**整篇重写**，所有数字改为盘上回读值。

> **坑（不要再踩）**：PowerShell 里 `@(@('a','b'),@('c','d'))` 会被展平成一维。
> 要批量替换文档，**用 `edit` 工具逐处替换或整篇 `write` 重写**，
> 不要写「数组 + 索引」的 `.Replace()` 脚本。

---

## 6. 未做 / 未验（**不得当成已验**）

1. **前端尚未切到 Rust 数据核心** —— crate 已接入 `src-tauri` 并打通 Tauri command 通路（§3.5），
   但 `fm_plaintext_to_map` / `fm_map_to_plaintext` **还没有任何前端调用**；
   用户可见行为与 M3–M5 完全一致，**纯文本大纲导入/导出是 M7 的新功能**。
2. **crate 缺的阶段一单元**（对照 `docs\feasibility-rust-rewrite.md` §5 阶段 1 的 8 个单元）：
   已完成 `types`→serde、`plaintextToMindElixir`、`mindElixirToPlaintext`、`objectManipulation` **4 个**；
   **未做**：`treePatch` 的 `diffTree` / `applyDataOps`、`pubsub`、`historyStack` **4 个**。
   ⇒ 阶段一完成度 **4/8**，且**没有做「与 JS 的逐字节对拍」**。
3. **第三方声明文件已过期（本轮新发现）** —— `THIRD-PARTY-NOTICES.txt`（249,570 B / 3,816 行）
   **不含 `zmij`**，而 `zmij v1.0.23` 已在 `crates\flux-mind-core\Cargo.lock`（第 104 行）与
   `src-tauri\Cargo.lock`（第 4368 行）里 ⇒ **声明与当前依赖树不一致，发布前必须重新生成**。
4. **crate 依赖树未重跑 OSV 漏洞扫描** —— M5 轮的 0 漏洞结论覆盖的是旧树，不含 `zmij` 等新增传递依赖。
5. **标准用户账号下的安装未实测** —— 本机验收账号本身是管理员（`IsAdmin=True`），父进程已带管理员令牌 ⇒
   启动安装包时**不再二次弹 UAC**；**标准用户**会看到提权对话框这一点**未在标准用户账号上验证**。
6. **无 D 盘机器的 C 盘回落分支未在真机上跑过**（本机有 D 盘）。
7. 「无 WebView2 且无网」的整段安装未实测。
8. 多台真机 / 多版本 Windows（Win10 1809+、Win11）矩阵验证未做。
9. 真人手点系统「打开/保存」对话框、高 DPI / 多显示器、大导图（几百节点以上）性能未验。
10. `git tag` / GitHub Release / 自动更新通道（`tauri-updater` 未接入）未做；
    `cargo audit` **永久不可用**（本机到 GitHub 直连被 TLS 重置），Rust 侧漏洞扫描沿用 **OSV API** 覆盖。

---

## 7. 证据路径（全部在仓库内，可直接回读；根目录 `F:\soft\00selfmade\FluxMindmap\`）

| 内容 | 路径 |
|---|---|
| **本文件（M6 验收记录）** | `docs\m6-acceptance.md` |
| **M6 交接台账** | `docs\handoff-m6.md` |
| M6 验收脚本 | `reports\m6-install-verify.ps1` |
| M6 验收读数（16/16） | `reports\m6-install-verify.jsonl`（`total=16, failed=0`） |
| M6 构建日志（重建后） | `reports\build-m6b.log` |
| Rust crate 独立验证日志 | `reports\rust-core-verify.log`、`crates\flux-mind-core\BUILD-RESULTS.txt` |
| Tauri command 边界契约测试日志 | `reports\tauri-core-wire-test.log`（`7 passed; 0 failed`） |
| 安装模式 / 提权证据（生成的 nsi） | `src-tauri\target\release\nsis\x64\installer.nsi`（第 41、104 行） |
| NSIS 卸载钩子（SHELL_CONTEXT） | `src-tauri\nsis-hooks.nsh` |
| 自定义 NSIS 模板 | `src-tauri\nsis-template.nsi` |
| 打包配置（installMode） | `src-tauri\tauri.conf.json` |
| Rust crate | `crates\flux-mind-core\`（`Cargo.toml` / `Cargo.lock` / `src\{lib,model,object_manipulation,plaintext}.rs`） |
| Tauri command 绑定 | `src-tauri\Cargo.toml`（path 依赖）、`src-tauri\src\lib.rs`（两个 command + 两个契约测试） |
| M4 旧包夹具（S1 造现场用） | `reports\m4-setup-legacy.exe`（1,298,696 B / SHA256 `F8B5B902412567B9D2DE9B75F0E20395264251EB9A25B5D3A1844399CE7D96CD`） |
| 上一棒台账 | `docs\handoff-m5.md`、`docs\m5-acceptance.md` |
