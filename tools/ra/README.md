# rust-anything · 项目内隔离部署

> **这是按需查阅的文档，不是常驻上下文的一部分。** 只在进入「阶段二 · 把数据核心搬进 Rust」时才需要读它。

## 一句话判断

| 阶段 | 需要 rust-anything 吗 | 原因 |
|---|---|---|
| **阶段一 · Tauri 壳 + 复用 mind-elixir** | ❌ **不需要** | 写的是全新的系统集成代码（文件/菜单/托盘），**没有可对拍的旧实现**。工具的核心能力全部用不上 |
| **阶段二 · 把 1,470 行数据逻辑搬进 Rust** | ✅ **需要** | 有 `treePatch` / 纯文本互转等既有 JS 实现可对拍，用它生成夹具 + 做门禁，约省 1–2 人日 |

**结论：现在装好放着，阶段一期间完全不调用，零成本。** 用 `cargo test` 就够了。

## 安装状态

- 二进制：`tools/ra/bin/rust-anything.exe`（**项目内隔离**，未装到 `~/.cargo/bin`）
- 体积：42,487,296 B
- 版本：5.2.0
- 安装方式：`tools\ra\install.cmd`（可重复执行，幂等）
- 调用方式：`tools\ra\ra.cmd <args>`（自动定位二进制，不依赖 PATH）
- 上游文档：`tools\ra\README-upstream-5.2.0.md`（20 KB 全文落地，离线可查，不用再翻 CDN）

### 装完跑过的检查（2026-12-08）

| 检查 | 命令 | 结果 |
|---|---|---|
| 二进制落地 | `Get-ChildItem tools\ra\bin` | `rust-anything.exe` 42,487,296 B |
| 能跑起来 | `tools\ra\ra.cmd --version` | `rust-anything 5.2.0`，`EXIT=0` |
| 命令表可读 | `tools\ra\ra.cmd --help` | 30 个顶层命令全部正常列出 |
| 编译无错 | `cargo install ... --root tools\ra --locked` | `Finished release profile (optimized) target(s) in 3m 19s` |

**未做**：没有跑 `selftest`（那是工具自己的自检，会往临时目录植入故意写错的端口，第一次真正移植时再跑才有意义）；没有跑任何针对 mind-elixir 的 `analyze`/`record`。

**已清理**：npm 试验目录 `tools\ra\_npm\` 已可恢复删除（其 README 另存为 `README-upstream-5.2.0.md`，内容未丢）。

## 安装踩坑记录（2026-12-08 实测，别重复踩）

1. **npm 装上没二进制。** `npm i rust-anything@5.2.0` 只有 JS 转发脚本；真正的二进制在 optionalDependencies `rust-anything-win32-x64`，而**这个包从未发布**（registry 404）。只有 `darwin-x64 / darwin-arm64 / linux-x64 / linux-arm64` 发布了。→ **Windows 只能走 cargo**。
2. **npm 主包必须能解析到平台包才可用**，其 `bin/rust-anything.js` 找不到就直接 `exit 1`，不会自己去下载。
3. **5.2.0 要求 rustc ≥ 1.97**。用 1.90.0 装会被 cargo 直接拒绝（报 "requires rustc 1.97 or newer"），不是编译错误。
4. **本机 stable 工具链的 std 曾经是坏的**（不是 rust-anything 的问题）：
   - 症状：`error: only metadata stub found for rlib dependency rustc_std_workspace_core`、`can't find crate for std`、`cannot resolve a prelude import`，一次报几百条。
   - 判据：**连 `fn main(){println!("ok");}` 都编不过**（用 toolchain 里的 rustc.exe 直接编，与 cargo 无关）。1.90.0 同法编译正常 → 说明坏在 stable 这一套。
   - 修复：`rustup component remove rust-std` + `component add rust-std --toolchain stable`，**并设 `RUSTUP_DIST_SERVER=https://rsproxy.cn`**。
   - 为什么必须走镜像：`static.rust-lang.org` HEAD 是 200，但真实下载 `.partial` 卡在 **0 字节、4 分钟不动**（公司网络对 CDN 长连接有问题）。换 rsproxy 后秒下、`EXIT=0`。
   - 修完复测：hello world 编译 `RUSTC_EXIT=0`。
5. **修好 std 后还会卡一步：build script 找不到 `rustc`。**
   - 症状：`error: failed to run custom build command for rustversion ... Error: failed to run rustc --version: program not found`。
   - 原因：本机 `.cargo\bin` 里**没有 `cargo.exe` / `rustc.exe` 这两个 rustup shim**，`rustc` 不在 PATH 上；`rustversion` 这类 build script 会去 shell 调 `rustc`。
   - 修复：调用 cargo 前把工具链 bin 目录加进 PATH。`install.cmd` 里已写成 `set "PATH=%TOOLBIN%;%PATH%"`。

## 三件**不要**做的事

1. **不要**运行 `rust-anything setup`
   → 它会往 Claude Code / Codex / Cursor / Gemini CLI / OpenCode 的配置目录写 skill 与规则文件。本项目用的是 MiniMax Code，写了毫无用处，纯污染。
2. **不要**注册 `rust-anything mcp`
   → 会往工具列表塞一批常驻工具，每次会话都占 token。
3. **不要** `cargo install rust-anything`（不带 `--root`）
   → 会装到全局 `~/.cargo/bin`，其他项目也会看到。

## 阶段二真正会用的命令

实测命令表（`ra.cmd --help`）与本项目的关系：

| 命令 | 用途 | 本项目 |
|---|---|---|
| `analyze` | 扫 JS 源码，给出移植地图与顺序 | ✅ 阶段二第一步 |
| `bridge` | 按签名脚手架出 Rust crate + `port.rs` | ✅ 用它的 crate 骨架；Tauri 直接当 lib 调，**不用**它的 napi/pyo3 绑定产物 |
| `record` | 记录原实现的行为夹具 | ✅ 对 `diffTree` / `applyDataOps` / 纯文本互转 |
| `diff` | 用录制的算例回放 Rust 端口 | ✅ 逐字节对拍 |
| `gate` | 门禁：对拍 + fmt + clippy + test + unsafe + stub | ✅ 完成定义 |
| `bench` | 计时对比（README 明写 Rust 不自动更快） | ⭕ 需要证性能时才跑 |
| `fuzz` | 新种子生成输入找差异 | ⭕ 纯函数用得上 |
| `refresh` | 从 `port.rs` 签名重生成绑定与语言包装 | ⭕ 签名变了才用 |

**明确不用**（跑了只是浪费）：
`setup`（会往别的 IDE 写配置）、`mcp`（常驻工具占 token）、`go`（一步到底的自动化，本项目需要人工判断边界）、
`app` / `shadow`（整应用前门与并排影子模块，Tauri 场景不适用）、`enable` / `disable`（把原 JS 重绑到 Rust，我们要的是直接替换，不是双跑）、
`package` / `report`（发布包装与 PR 报告）、`new` / `spec`（新建 Rust 应用）、`clean` / `log` / `map` / `obligations` / `doctor` / `rules` / `profile`（本机不支持 PowerShell）/ `selftest`。

## 已忽略的限制（对本项目无影响）

- `profile` 不支持 PowerShell → 本项目用 `analyze` + `bench` 替代
- `record --from-tests` 不记录含 function/symbol/cycle/RegExp/Error 参数的调用 → 夹具需覆盖这些边界时手写补
- `record` 会执行真实副作用 → 本库无网络/写盘行为，风险低；仍在副本上跑
- `--sandbox` 的 Linux 路径未实跑、macOS 无内存限制 → 本机是 Windows，与此无关

## 环境备忘（本机特有）

```
cargo      : C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin\cargo.exe   (1.97.1)
CARGO_HOME : C:\Users\Duanyi\.cargo       ← 注意不是 %USERPROFILE%\.cargo（USERPROFILE 指向 E 盘）
RUSTUP_HOME: C:\Users\Duanyi\.rustup
Tauri CLI  : C:\Users\Duanyi\.cargo\bin\tauri.exe（已存在，无需再装）
备用工具链 : C:\Users\Duanyi\.rustup\toolchains\1.90.0-x86_64-pc-windows-msvc（1.90.0，std 完好）
rustup 镜像: 本机下载 rust 组件必须设 RUSTUP_DIST_SERVER=https://rsproxy.cn
```

`cargo` 的 rustup shim 缺失（`.cargo\bin` 里没有 `cargo.exe`），所以脚本里一律用**完整路径**调用，不要依赖 PATH。

## 出处

- 仓库：`github.com/erkamyaman/rust-anything`（MIT，纯本地，无遥测，无需账号）
- README：`https://cdn.jsdelivr.net/gh/erkamyaman/rust-anything@main/README.md`
  （`github.com` 与 `raw.githubusercontent.com` 在本机不可达，用 jsdelivr CDN 绕过）
- crates.io：`rust-anything = "5.2.0"`