# 目标改为 Windows 桌面应用后的重新评估

- 日期：2026-12-08
- 前置文档：`docs/feasibility-rust-rewrite.md`（基于「浏览器库」假设，已被本文更新）
- 用户明确目标：**最终产物是 Windows 桌面应用，不是在浏览器里操作思维导图**
- 素材：`F:\soft\02office\mind-elixir-core` v6.0.3（MIT，commit `88e96be`）
- 工作目录：`F:\soft\00selfmade\FluxMindmap`（空目录，非 git 仓库）

---

## 0. 一句话结论

**可以实现，而且目标换成 Windows 桌面应用之后，前一版报告里判断为「不成立」的收益大部分反转成了「成立」。** 推荐路径：用 **Tauri** —— 先约 1.5 周做出一版能双击安装、能存盘的桌面应用（前端原样复用 mind-elixir），再花约 2.5 周把数据核心增量搬进 Rust。

---

## 1. 为什么目标一变，结论就变

| 维度 | 浏览器库形态（旧假设） | Windows 应用形态（新目标） |
|---|---|---|
| Rust 如何运行 | 编译成 wasm，与 JS 隔一层 | **原生进程内，无中间层** |
| 多线程 | wasm 需要 COOP/COEP 头，实际基本拿不到 | **随便用**（rayon 直接上） |
| 数据传递成本 | 每次调用序列化整棵树 | 后端常驻内存，只传增量或操作指令 |
| 体积/内存敏感度 | 高（影响首屏） | **低**（桌面应用不在乎 5MB 差异） |
| 布局计算 | 测量被锁在 DOM 里，算不动 | 可以改成「测量 → Rust 计算 → 应用」两阶段 |
| 收益结论 | 存疑，甚至可能为负 | **明确成立** |

**一句话：上一版说「收益不成立」的四条理由（单线程、序列化开销、体积、布局锁死），在桌面应用形态下全部自动消解。** 唯一仍然成立的限制是「Rust 不会自动更快」——这依然要靠实测，但不再有结构性障碍。

---

## 2. 三条路线

### 路线 A · Tauri 外壳 + 原样复用 mind-elixir ✅ 推荐作为第一步

```
┌──────────────────────────────────────────┐
│  Tauri 2.x (Windows, WebView2/Chromium)  │
│  ┌────────────────────────────────────┐  │
│  │ 前端：mind-elixir-core 原样        │  │
│  │ 渲染 / 交互 / Outliner / 框选 / 拖拽│  │
│  │ 全部直接复用，一行业务代码不改      │  │
│  └────────────────────────────────────┘  │
│              ↕ Tauri IPC                 │
│  ┌────────────────────────────────────┐  │
│  │ Rust 后端                           │  │
│  │ 文件读写 / 原生菜单 / 托盘 / 自动保存│  │
│  │ 最近文件 / 导出 / 多窗口 / 文件关联  │  │
│  └────────────────────────────────────┘  │
└──────────────────────────────────────────┘
```

- **工期：MVP 约 1.5 周**
- **拿到什么**：一个真正能安装、能存盘、有原生菜单和托盘、双击 `.mind` 就能打开的 Windows 应用
- **代价**：本质是 WebView2 承载前端。但这是 Tauri 的标准架构（VS Code、Discord、Slack 同构），**不是妥协**
- **风险**：极低。本机已有 Tauri 项目经验（Alpha File Manager 4.0.1 已发布、sigma-file-manager 在做）

### 路线 B · Tauri + Rust 数据核心 ✅ 推荐作为终态

在路线 A 之上，把约 1,470 行纯数据逻辑搬进 Rust，**mind-elixir 降级为纯渲染器**。

- **额外工期：约 2.5 周**
- **拿到什么**：数据单一事实源；同一份核心可以再给 CLI / 服务端 / 未来的移动端用；非法树状态编译期不可表达
- **rust-anything 在 Tauri 场景下的正确用法**：
  - ❌ 不用它的 napi 桥（Tauri 走 IPC，napi 用不上）
  - ✅ 用 `record` 从现有 71 个 Playwright 测试生成 JSON 夹具
  - ✅ 用 `gate` 做门禁（对拍 + fmt + clippy + test + unsafe + stub）
  - ✅ 用 `profile` / `bench` 决定移植优先级
  - → 即：**把它当「夹具生成器 + 验收门禁」，不当桥**

### 路线 C · 纯原生 Rust GUI ❌ 不推荐作为第一步

候选：egui / iced / slint / GPUI / floem

- **工期：3–4 个月**才可能接近 mind-elixir 现在的交互水平
- **三块硬骨头**：
  1. **中文输入法（IME）** —— egui / slint 里的历史老大难
  2. **富文本编辑** —— Outliner 那种双击编辑、光标、选区、粘贴图片，几乎要从头造
  3. **文本测量与换行** —— 思维导图节点宽度依赖真实排版结果，桌面端要自己接字体引擎
- **优势**：单文件 exe、启动快、内存低、无 WebView2 依赖、可 GPU 渲染超大规模图
- **只在明确需要上述优势时才选**

---

## 3. 路线 A 的实际增量清单（mind-elixir 完全不提供）

| # | 要建的东西 | 说明 | 人日 |
|---|---|---|---:|
| 1 | 文件格式与读写 | `.mind` = zip(JSON + 图片)，需版本号与迁移策略 | 1.0 |
| 2 | 原生菜单 + 快捷键 + 托盘 | Tauri menu API；快捷键需与网页内快捷键分工 | 1.0 |
| 3 | 自动保存 + 崩溃恢复 | 定时落盘 + 未落盘标记 | 0.5 |
| 4 | 最近文件列表 | 持久化 + 失效路径清理 | 0.5 |
| 5 | 导出 PNG / SVG / PDF / Markdown | SVG 与 Markdown 现成；PNG 需截图或离屏渲染；PDF 走打印 | 1.0 |
| 6 | 图片：粘贴 / 拖入 / 本地路径 | 桌面端可直接读文件系统，**不需要 `imageProxy`** | 0.5 |
| 7 | 多窗口或标签页 | Tauri 多 webview | 0.5 |
| 8 | 文件关联 + 单实例 | 双击 `.mind` 打开；单实例需把打开请求转给已有窗口 | 0.5 |
| 9 | 安装包 + 自动更新 | NSIS/MSI + tauri-updater | 1.0 |
| 10 | 系统深色模式跟随 | `prefers-color-scheme` 或 Tauri theme API | 0.2 |
| 11 | 高 DPI | WebView2 自动处理，只需验证 | 0.2 |
| 12 | 打包验收 | **`tauri dev` 不能用于界面验收**，必须打包 exe 实测 | 0.5 |
| | **合计** | | **~7.4 人日** |

---

## 4. 技术风险清单

| 风险 | 等级 | 缓解 |
|---|---|---|
| WebView2 运行时缺失（老 Win10 < 1803） | 中 | Tauri 可配 bootstrapper 自动安装；或在安装器里检测 |
| mind-elixir 的 CSS 变量主题在 WebView2 表现 | 低 | WebView2 = Chromium 内核，行为与 Chrome 一致 |
| 网页内快捷键与原生菜单快捷键冲突 | 中 | 明确分工：编辑类走网页，文件类走原生 |
| 大图（5000+ 节点）前端性能 | 中 | 这正是路线 B 的移植理由；先实测再定 |
| 打包后路径/权限问题 | 中 | Tauri 的 scope 配置；本机已有同类项目经验 |
| `tauri dev` 界面不可作为验收依据 | 高（已知坑） | 一律以打包产物验收 |
| 中文输入 | **低**（相对路线 C 的巨大优势） | WebView2 原生支持中文 IME |

---

## 5. 分期计划

### 阶段一 · 能用的桌面版（约 1.5 周）

| 里程碑 | 内容 | 人日 | 状态 |
|---|---|---:|---|
| M0 | 环境：cargo 进 PATH、Tauri CLI、跑通空壳 | 0.5 | ✅ 已完成 |
| M1 | Tauri 壳 + mind-elixir 能在 WebView2 里跑起来、能拖能编辑 | 2.0 | ✅ 已完成 |
| M2 | 文件读写 + 原生菜单 + 自动保存 + 最近文件 | 2.0 | ✅ 已完成 |
| M3 | 导出 + 图片粘贴/拖入 + 文件关联 | 2.0 | ✅ 已完成 |
| M4 | 打包、安装、签名前检查、真机验收 | 1.0 | ✅ 已完成（2026-12-08） |
| M5 | 安装路径策略（默认 D 盘）+ 签名前清单未覆盖项补齐 | 1.0 | ✅ 已完成（2026-12-08） |
| M6 | installMode → perMachine + 未签名交付裁决 + 阶段二 Rust 核心启动 | 2.0 | ✅ 已完成（2026-12-09） |
| | **合计** | **~10.5 人日** | **v0.1 可交付** |

**M4 结束 = 可以交付的 v0.1**（一个真正装在 Windows 上的思维导图应用）

> 进度（2026-12-08）：**M0–M5 全部完成**，阶段一收口，各自留有验收记录——
> `docs/m1-acceptance.md`、`docs/m2-acceptance.md`、`docs/m3-acceptance.md`、`docs/m4-acceptance.md`、
> `docs/m5-acceptance.md`。
> M3 遗留的「`.fmm` 注册表关联真机验证」已在 M4 补齐：NSIS 安装包构建成功，
> 安装 / 快捷方式 / 注册表关联 / **双击 `.fmm` 真被打开** / 卸载 / 重装九项真机验收全通过，
> 读数 `reports/m4-install-verify.jsonl`。
> M5 补齐了签名前清单的未覆盖项（第三方声明随程序安装、npm 与 Rust 依赖树漏洞扫描均 0、
> WebView2 走 `embedBootstrapper`），并把**默认安装路径**改成
> `D:\Program Files\fluxmindmap`（D 盘不存在则 C 盘；目录自动新建；**已安装则原地覆盖**），
> 十三项真机验收全通过，读数 `reports/m5-install-verify.jsonl`。
> 签名前检查见 `docs/m4-presigning-checklist.md`——**唯一硬阻塞是本机没有代码签名证书**
> （当前交付的是未签名包，SmartScreen 会提示「未知发布者」）。

### 阶段二 · Rust 数据核心（约 2.5 周，可选）

按 `docs/feasibility-rust-rewrite.md` §5 阶段 0–2 执行，但**绑定从 wasm/napi 改为 Tauri command**：
- `types` → serde 结构体（0.5）
- `diffTree` / `applyDataOps`（4.0）
- 纯文本 ↔ 导图互转（2.0）
- `objectManipulation` / `pubsub` / `historyStack`（1.5）
- Tauri command 接线 + E2E 回归（2.0）
- **合计约 10 人日**

### 阶段三 · 功能添加与优化（待定范围）

基础设施就绪后再定。可能的方向：大图虚拟化、多人协作（CRDT）、多标签、插件系统、CLI 导出、全局搜索。

---

## 6. 决策门

| 门槛 | 问题 | 结论 |
|---|---|---|
| **G1** | 只要一个能用的 Windows 桌面版？ | **停在 M4**，不碰 Rust 核心，1.5 周交付 |
| **G2** | 要「一套核心多端复用」/ 大图性能 / 未来协作？ | 继续阶段二 |
| **G3** | 要单文件 exe、无 WebView2 依赖、极低内存？ | 才评估路线 C（3–4 个月） |
| **G4** | 性能真的变好吗？ | 阶段二前用 `bench` 实测；不过关就砍掉「性能」卖点，只保留架构收益 |

---

## 7. 本报告的已知边界

- ~~未在本机执行任何 Tauri 构建~~ → **已执行**：M1 已在本机完成 release 构建并跑通真机验收（见 §10 与 `docs/m1-acceptance.md`）
- 未实测大图（5000+ 节点）在前端的性能下限
- 工期为单人估算，不含「功能添加」这个开放范围
- WebView2 运行时在本机**已确认存在**（pv 158.0.4370.61）
- rust-anything 5.2.0 **已在本机项目内装好并跑通** `--version` / `--help`（见 §9）；但它除 `--version` / `--help` 之外各子命令的**实际行为**仍来自 README 与命令自述，未在 mind-elixir 上实跑过任何一次
- ~~M1 **未做 NSIS 安装包**：打包需联网下载 NSIS 与 WebView2 bootstrapper，本机对 CDN 长连接不稳；当前交付物是免安装 exe~~ → **已补齐（M4）**：NSIS 安装包已构建并通过九项真机安装验收，见 `docs\m4-acceptance.md`。做法与 M1 当时不同：不再联网拉 NSIS 3.13（GitHub 直连只有 ~15 KB/s），而是把 Tauri CLI **降到 2.12.0** 去用本机缓存的 NSIS 3.11，**不覆盖共享缓存**，打包全程零下载

---

## 8. 建议的第一批动作（可直接执行）

```powershell
# 1. cargo 不在 PATH 上，且 .cargo\bin 里没有 cargo.exe shim —— 必须用完整路径
$env:CARGO_HOME  = 'C:\Users\Duanyi\.cargo'
$env:RUSTUP_HOME = 'C:\Users\Duanyi\.rustup'
$TOOLBIN = 'C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
& "$TOOLBIN\cargo.exe" --version   # 应为 cargo 1.97.1
# 注意：把 $TOOLBIN 前置进 PATH，否则 rustversion 等 build script 调不到 rustc

# 2. 在空目录初始化项目（git + Tauri）
cd F:\soft\00selfmade\FluxMindmap
git init
# 前端可选：Vite + TS 最小模板；把 mind-elixir-core 作为本地依赖或直接拷 src

# 3. 装 Tauri CLI
cargo install tauri-cli --version "^2"
# 或 npm i -D @tauri-apps/cli@^2

# 4. 先只验证一件事：mind-elixir 能在 Tauri 窗口里渲染并响应拖拽
```

**M1 的唯一验收标准：双击运行后，能看到一张思维导图，能拖动、能双击改字、能折叠。** 做到了再往下投。

---

## 9. 工具链实测现状（2026-12-08 实测，非推断）

| 项 | 状态 | 位置 / 版本 |
|---|---|---|
| Rust toolchain | ✅ 已装 | `stable` 为默认，另有 `1.85.0` / `1.90.0` |
| cargo | ✅ 可用，**但 rustup shim 缺失** | `C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin\cargo.exe`（1.97.1） |
| `CARGO_HOME` | ⚠️ 非默认 | `C:\Users\Duanyi\.cargo`（**不是** `%USERPROFILE%\.cargo`，`USERPROFILE` 指向 E 盘） |
| `RUSTUP_HOME` | ⚠️ 非默认 | `C:\Users\Duanyi\.rustup` |
| **Tauri CLI** | ⚠️ **全局 exe 已损坏，改用项目级** | `C:\Users\Duanyi\.cargo\bin\tauri.exe` 读取报「文件或目录损坏且无法读取」→ 一律用 `pnpm exec tauri ...`（`@tauri-apps/cli` 2.13.0） |
| Node / pnpm | ✅ | v26.13.0 / 12.16.1 |
| rust-anything 5.2.0 | ✅ **已装好并验证** | `tools\ra\bin\rust-anything.exe`（42,487,296 B），入口 `tools\ra\ra.cmd`；`--version` 输出 `rust-anything 5.2.0`、`EXIT=0`；跨目录调用同样可用 |
| git | ✅ **已初始化并对齐远程，M1 已推送** | 仓库根 `F:\soft\00selfmade\FluxMindmap`，origin = `https://github.com/kizemo/FluxMindmap.git`，默认分支 `main`；2026-12-08 推送 `846e097..720457e`，远端 `refs/heads/main` = `720457ebef3fe25bbd0f32169529fa375d0d1b24`（与本地 HEAD 一致），远端树 182 文件 / 4,282,864 B，不含 target/exe/node_modules |

**要点 1：`cargo` 不在 PATH 且没有 shim，所有脚本必须用完整路径调用。** 建议开机脚本或项目脚本里显式设置 `CARGO_HOME` / `RUSTUP_HOME`，否则 cargo 会去 E 盘找缓存、重复下载。

**要点 2（曾卡住半天，务必记住）：本机 stable 的 `rust-std` 曾经是坏的，已修好。**

- 症状：`error: only metadata stub found for rlib dependency rustc_std_workspace_core`、`can't find crate for std`、`cannot resolve a prelude import`，一次几百条，看起来像依赖版本冲突，实际不是。
- 判别方法：用工具链里的 `rustc.exe` 直接编 `fn main(){println!("ok");}` —— 编不过就是 std 坏了，与任何 crate 无关。
- 修复：`rustup component remove rust-std` + `component add rust-std --toolchain stable-x86_64-pc-windows-msvc`，**必须设 `RUSTUP_DIST_SERVER=https://rsproxy.cn`**。`static.rust-lang.org` HEAD 返回 200，但真实下载卡在 0 字节数分钟不动（公司网络对 CDN 长连接有问题）。
- 这条必须先修，否则后面 `cargo tauri build` 一样会倒在这里。

**要点 3：build script 找不到 `rustc`。** 本机 `.cargo\bin` 里没有 `cargo.exe` / `rustc.exe` 这两个 rustup shim。`rustversion` 这类 build script 会去 shell 调 `rustc`，于是报 `failed to run rustc --version: program not found`。解决办法是把工具链 bin 目录前置进 `PATH`（`tools\ra\install.cmd` 已内置）。

### rust-anything 在本项目的定位

- **阶段一（Tauri 壳）不需要**：写的是全新系统集成代码，没有可对拍的旧实现，工具核心能力全部用不上
- **阶段二（搬数据核心）需要**：有 `treePatch` 等既有 JS 实现可对拍，约省 1–2 人日
- **部署形态**：项目内隔离 + 零常驻上下文 —— 未跑 `setup`、未注册 MCP、未装全局
- 详见 `tools/ra/README.md`（按需查阅，不需要时不读）

---

## 10. M1 收口（2026-12-08 已完成）

M1 唯一验收标准：**双击运行后能看到一张思维导图，能拖动、能双击改字、能折叠。**

- **结论：通过。** 产物 `src-tauri\target\release\fluxmindmap.exe`（免安装，双击即用，窗口标题 FluxMindmap）。
- **验收方式**：验证版临时打开 WebView2 远程调试端口，用 CDP 下发**真实鼠标/键盘事件**逐条判定，
  不是肉眼认字、也不是"应该能"。取证脚本 `reports\cdp-verify.cjs`，原始输出 `reports\m1-verify.jsonl`。
- **逐条结果**：导图已渲染（17 节点）✅ / 居中（中心偏差 0.1 px）✅ / 左键拖动平移（位移 (120,-60) 逐像素一致）✅ /
  双击改字（编辑器弹出 → 回车 → 文字更新）✅ / 折叠展开（17 → 13 → 17 节点）✅，`failed=0`。
- **修掉的三个真问题**：
  1. 居中失效 —— `#map` 原为 `position: fixed; inset: 0`，被内核 `index.ts:317` 覆盖成 `relative` 后塌成 0×0，
     `getCenterDefault`（`interact.ts:221-242`）位移全错；改为 `#map { width: 100vw; height: 100vh }`。
  2. 画布拖不动 —— `overflowHidden: true` 会跳过 `initMouseEvent`（`index.ts:391`），改为 `false`。
  3. 左键不平移 —— 内核默认 `mouseSelectionButton = 0` 把左键判给框选；改为 `2`（右键框选、左键平移）。
- **未做**：NSIS 安装包（需联网下载，本机 CDN 不稳）、真人手点手感、高 DPI/多屏适配、数据持久化。
- 完整记录：`docs\m1-acceptance.md`；交接台账：`docs\handoff-m1.md`。

## 11. M2 收口（2026-12-08 已完成）

M2 = **文件读写 + 原生菜单 + 自动保存 + 最近文件**（计划 2.0 人日）。

- **结论：通过。** 产物 `src-tauri\target\release\fluxmindmap.exe`（3,502,592 B，2026-12-08 18:25:54，
  免安装双击即用，交付版不含调试端口，9222 未监听）。
- **验收方式**：CDP 下发真实鼠标/键盘事件跑六项（`reports\cdp-verify-m2.cjs` → `reports\m2-verify.jsonl`），
  另用 Win32 侧探针确认菜单真实挂载、菜单项可触发、真实键盘 `Ctrl+N` 生效
  （`reports\probe-native-menu.ps1` / `probe-menu-command.ps1` / `probe-menu-accel.ps1`）。
- **逐条结果**：保存落盘 ✅ / 打开还原 ✅ / 最近文件 ✅ / 脏标记 ✅ / 自动保存 ✅ / 快捷键 Ctrl+N ✅，
  `failed=0`；M1 五项回归同时通过（`reports\m1-verify-rerun.jsonl`，5/5）。
- **架构选择**：文件读写走**自定义 Tauri command + 标准库 `std::fs`**，不用 `tauri-plugin-fs` ——
  后者有路径作用域限制，用户在系统对话框里选的路径不在作用域内。
  对话框用 `tauri-plugin-dialog`（系统原生「打开/保存」）。
- **修掉的真问题**：原生菜单的**加速键在 WebView2 宿主里收不到**（焦点在 WebView2 子窗口，
  父窗口菜单拿不到 `WM_KEYDOWN`，WebView2 还会吞 Ctrl+N）→ 快捷键在前端 `keydown` 里再接一遍。
- **未做**：真人手点系统对话框、关闭前未保存提示、NSIS 安装包、大导图性能。
- 完整记录：`docs\m2-acceptance.md`；交接台账：`docs\handoff-m2.md`。

## 12. M4 收口（2026-12-08 已完成）

M4 = **打包、安装、签名前检查、真机验收**（计划 1.0 人日）。

- **结论：通过 —— 唯一硬阻塞是代码签名证书。** 产物
  `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe`
  （1,298,696 B，SHA256 `F8B5B902…D96CD`），装到 `%LOCALAPPDATA%\FluxMindmap`，
  currentUser 模式，**无 UAC 弹窗**。
- **验收方式**：九项真机安装验收（`reports\m4-install-verify.ps1` → `reports\m4-install-verify.jsonl`），
  跑了**两条起始状态**（干净机 / 已在安装态上再装）**各 9/9 全过**；
  另用 `reports\capture-m4-installed.ps1` 对**安装后的 exe** 抓窗口像素，
  以「带 `.fmm` 启动参数 vs 不带」的**画布哈希对比**证明文件内容真的被渲染。
- **M3 遗留项闭环**：**双击 `.fmm` 真能用 FluxMindmap 打开** —— 进程来自安装目录 exe，
  窗口标题 `tmp-m4-open.fmm — FluxMindmap`，画面上根节点「M4 Install Probe」+ 两个子节点可见。
- **挖出并修掉两个真缺陷**：
  1. **卸载后 `.fmm` 注册表键残留** —— 上游 `APP_UNASSOCIATE` 只删 progid 键、只还原扩展名默认值，
     **从不删扩展名键**；用 `src-tauri\nsis-hooks.nsh` 的 `NSIS_HOOK_POSTUNINSTALL` 补刀
     （必须挂 POSTUNINSTALL，晚于 APP_UNASSOCIATE，否则键会被重建）。
  2. **钩子第一版状态依赖** —— 判据只看「备份值是否为空」，「装→卸→装→卸」时备份值是上一个安装留下的
     `FluxMindmap Map`，被误判成「别人的关联」⇒ 键残留（真机复现：`uninstall` 判红）；
     改为判 **APP_UNASSOCIATE 还原后的默认值**。
- **打包环境的关键决定**：**不覆盖共享 NSIS 缓存**（本机是 3.11，同机别的项目在用），
  把 `@tauri-apps/cli` **降到 2.12.0** 去用缓存的 3.11（2.13 要 3.13，GitHub 直连实测只有 ~15 KB/s），
  打包**全程零下载**。
- **交付版洁净度**：安装版**不监听 9222**；`dist` 里 0 命中开发机绝对路径；版本号四处一致；包内无 `.pdb`。
- **未做**：代码签名（**无证书**）、CDP 功能回归未在安装版上跑（本机 `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` 对 WebView2 158 无效）、
  多机 / 多版本 Windows 矩阵、离线安装、真人手点系统对话框、高 DPI 多显示器、大导图性能、
  单实例、依赖漏洞扫描、第三方声明、git tag / GitHub Release。
- 完整记录：`docs\m4-acceptance.md`；签名前清单：`docs\m4-presigning-checklist.md`；交接台账：`docs\handoff-m4.md`。

## 13. M5 收口（2026-12-08 已完成）

M5 = **安装路径策略 + 签名前清单未覆盖项补齐**（计划 1.0 人日）。

- **结论：通过 —— 唯一硬阻塞仍是代码签名证书。** 产物
  `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe`
  （**3,059,638 B**，SHA256 `5B44C95F…B0819`，mtime 2026-12-08 21:59:30），
  **默认装到 `D:\Program Files\fluxmindmap`**（D 盘不存在则 `C:\Program Files\fluxmindmap`，
  目录自动新建；**原本已安装则覆盖安装在原路径、不搬家**）。
- **验收方式**：**十三项**真机安装验收（`reports\m5-install-verify.ps1` → `reports\m5-install-verify.jsonl`，
  `total=13, failed=0`），其中「已有安装」现场用 **M4 旧安装包备份**真装一次造出来（自造夹具，不是手写注册表）；
  另有安装器三页**像素证据**（`reports\capture-m5-installer.ps1` → `reports\m5-installer-page*.png`）：
  许可证页显示 MIT 全文、**目录页默认路径 = `D:\Program Files\fluxmindmap`**。
- **改默认安装路径的唯一可行路 = 官方 `bundle.windows.nsis.template` 自定义模板**
  （`src-tauri\nsis-template.nsi`）：`installerHooks` 改不了 `.onInit` 之前的行为，
  而 NSIS **禁止宏重定义**（`SetContext`）与**禁止函数重定义**（`RestorePreviousInstallLocation`），两条路实测均退出码 1。
  模板从**本地 Tauri CLI 原生模块二进制**里提取（上游 GitHub 上的 `template.nsi` 实测 404），
  逐行 diff 上游 = **39 行，全部在 INSTALLDIR 一处 hunk + 4 行注释**。
- **签名前清单 §11 的第 1/2/3 条已补齐**：
  ① `THIRD-PARTY-NOTICES.txt`（**249,570 B / 4,609 行**）随程序安装到 `<installDir>`；
  ② `pnpm audit`（npmjs 官方源）prod 与全量均 **0 漏洞**，Rust 侧 Windows 目标 **75 个 crate** 经 OSV API 查 **0 漏洞**
  （`cargo audit` 因本机到 GitHub 直连被重置而不可用，已记录并用 OSV 替代）；
  ③ WebView2 改 `embedBootstrapper`（已装 WebView2 的机器可完全离线安装）。
- **一次误判已纠正**：曾以为 NSIS 的 `LicenseData` 是运行时指令、许可证页在用户机上会是空的，
  两次 makensis 报错证明它**是编译期指令**（上游做法本来就对），改动全部回退——
  最终模板相对上游只有 INSTALLDIR 一处 hunk。
- **未做**：代码签名（**无证书**）、**无 D 盘机器的 C 盘回落分支未在真机上跑过**、
  「无 WebView2 且无网」的整段安装未实测、多机 / 多版本 Windows 矩阵、
  真人手点系统对话框、高 DPI 多显示器、大导图性能、单实例、git tag / GitHub Release。
- 完整记录：`docs\m5-acceptance.md`；交接台账：`docs\handoff-m5.md`。

## 14. M6 收口（2026-12-09 已完成）

M6 = **installMode 改 perMachine + 未签名交付裁决 + 阶段二 Rust 核心启动**（用户三条裁决）。

- **结论：通过 —— 唯一硬阻塞已解除，本项目当前没有硬阻塞。**
  产物 `src-tauri\target\release\bundle\nsis\FluxMindmap_0.1.0_x64-setup.exe`
  （**3,118,527 B**，SHA256 `307C7B082D160C93D78919D29681A17A0FD1DDCBDB29117E9BBEB3DB6E769A2F`，mtime 2026-12-09 00:29:22），
  **机器级安装**（HKLM 记账 + All Users 开始菜单 + `RequestExecutionLevel admin`），
  默认仍装到 `D:\Program Files\fluxmindmap`。
- **验收方式**：**十六项**真机安装验收（`reports\m6-install-verify.ps1` → `reports\m6-install-verify.jsonl`，
  `total=16, failed=0`）；其中「卸载后安装路径记录键残留」经 **M4 旧包（currentUser）对照实测**
  判定为**上游既有行为，不是缺陷**（该键正是「卸载后重装仍装同一路径」的实现基础）。
- **裁决 1 · 不采购签名证书 → 交付未签名包**（产品决策，不再是阻塞项）：
  SmartScreen「未知发布者」是**已知且接受**的后果；`tauri.conf.json` 有意**不填**
  `certificateThumbprint` / `timestampUrl` / `digestAlgorithm` / `timestampAlgorithm`。
  「未签名」不等于「未验证」——交付可信度由**可回读哈希 + 逐项验收读数**承担。
- **裁决 2 · 阶段二（Rust 数据核心）已启动**：crate `crates\flux-mind-core` 落盘并全绿
  （**61 测试 + 1 doctest 全过**、clippy **0 告警**、rustfmt **0 diff**），
  并按 §5 规定的 **Tauri command** 绑定形态接入 `src-tauri`（`cargo test` **7/7 过**）。
  **前端尚未切换** ⇒ 「Rust 数据核心已启用」**不成立**，只能说「通路已打通、契约已用测试锁住」。
  阶段一单元完成度 **4/8**（`types`/plaintext 双向/`objectManipulation` 已做；
  `treePatch` 的 `diffTree`+`applyDataOps`、`pubsub`、`historyStack` **未做**），
  且**尚未做与 JS 实现的逐字节对拍**。
- **裁决 3 · installMode → perMachine**：除了改 `tauri.conf.json`，
  **必须同步改 `src-tauri\nsis-hooks.nsh`** —— 把硬编码的 `HKCU` 换成 NSIS 原生根键
  **`SHELL_CONTEXT`**（它随 `SetShellVarContext` 在 HKCU/HKLM 间切换，Tauri 的
  `APP_ASSOCIATE`/`APP_UNASSOCIATE` 用的就是它）。
  不改 ⇒「关联写进 HKLM、卸载钩子去 HKCU 找」⇒ `.fmm` 键卸载后**必然残留**。
- **挖出并纠正一个判据盲点**：M5 验收脚本用 `Clear-RecordedInstallKeys` 手动删注册表键，
  **掩盖了**「卸载后路径记录键残留」的真实状态。M6 脚本改成「先卸载、再读真实状态」。
- **环境缺陷（非代码问题）**：**stable toolchain 的 `rustfmt.exe` 是坏镜像**
  （文件可读但 `CreateProcess` 报 os error 1392），⇒ `cargo fmt` **必然失败**；
  改用 `1.90.0` toolchain 的 `rustfmt.exe --edition 2021 --check` 逐文件跑，实测**零 diff**。
- **未做**：标准用户账号下的安装（UAC 提权路径）、无 D 盘机器的 C 盘回落分支、
  「无 WebView2 且无网」的整段安装、多机 / 多版本 Windows 矩阵、真人手点系统对话框、
  高 DPI 多显示器、大导图性能、单实例、crate 依赖树的 OSV 扫描与第三方声明重生成、
  git tag / GitHub Release / `tauri-updater`。
- 完整记录：`docs\m6-acceptance.md`；交接台账：`docs\handoff-m6.md`。