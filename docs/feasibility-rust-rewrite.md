# mind-elixir-core 用 Rust 重写的可行性 / 价值 / 工作量分析

- 分析日期：2026-12-08
- 目标库：`F:\soft\02office\mind-elixir-core`（`mind-elixir` v6.0.3，MIT，commit `88e96be`，2026-11-22）
- 工作目录：`F:\soft\00selfmade\FluxMindmap`（**空目录，非 git 仓库**）
- 分析工具：`https://github.com/erkamyaman/rust-anything`（README 经 jsdelivr CDN 获取）

---

> ⚠️ **本文档的目标假设已被更新。** 本文基于「产出一个浏览器库」的假设撰写；用户已明确最终产物是 **Windows 桌面应用**。该目标下多条结论反转（wasm 单线程、序列化开销、体积敏感度限制全部消解），请以 `docs/target-windows-app.md` 为准。本文的 §2 项目解剖、§5 纯逻辑模块人日估算、§3.2 技术卡点仍然有效且被后者引用。

## 0. 一句话结论

**可以重写，但不能"整库"重写。** mind-elixir-core 里真正适合 Rust 的只有约 **1,500 行纯数据逻辑**（树差异、纯文本互转、历史栈、发布订阅），这些重写价值成立；其余约 **14,000 行是浏览器 DOM 渲染与交互**，在浏览器形态下用 Rust 重写属于伪命题。推荐路径是「Rust 核心引擎 + 双绑定（napi / wasm）+ 前端渲染层复用 JS」。

---

## 1. rust-anything 到底是什么

不是代码翻译器，是**行为对拍 + 完成门禁**工具。

| 维度 | 说明 |
|---|---|
| 它做什么 | 记录原代码每个函数的真实输入/输出；你手写 Rust；它逐条回放比对，逐字节一致才打勾 |
| 它不做什么 | 不自动生成 Rust 代码，不保证性能提升 |
| 原子单位 | 一次一个函数/单元，调用方 API 不变，可 `disable` 一键回滚 |
| 完成定义 | 全部记录逐字节一致（含错误类型）+ `fmt` / `clippy` / `test` / unsafe 检查 / stub 检查全绿 |
| 主要命令 | `go` `analyze` `profile` `bridge` `record` `explore` `diff` `bench` `fuzz` `gate` `report` `obligations` |
| 桥接形态 | napi（Node 原生模块）/ pyo3 / FFI / 整应用前门（`app record`→`replay`→`lift`） |
| 语言支持 | TS/JS、Python、Go、Ruby、Java、C、C#、PHP 为 Verified；Kotlin/PowerShell/Swift 仅 Tested |
| 实战战绩 | Prettier 17,224/17,224 字节一致（CLI 3.63s→0.20s）；ESLint 10,585/10,585；ffmpeg libavutil 226,447/226,447；Fuse.js 多核 32x |
| 安装 | `cargo install rust-anything` / `npm i -g rust-anything`；`rust-anything setup` 接入编码 agent；`rust-anything doctor` 体检 |

### 必须知道的限制（README 明写）

1. **Rust 不自动更快**。跨桥逐次调用的小函数常常比 JIT 慢；必须 `bench` 实测，只移植热点或改成批量调用。
2. **`profile` 不支持 PowerShell**。
3. TS/JS `--from-tests` 不记录含 function / symbol / cycle / RegExp / Error 参数的调用。
4. `record` 会执行原代码的真实副作用，需在副本/测试库上跑；`--sandbox` 的 Linux 路径尚未实跑，macOS 无内存限制。
5. **桥接只有 napi / pyo3 / FFI / 整应用前门 —— 没有 wasm 通道**。这直接决定了浏览器场景的落地方式（见 §4.2）。

---

## 2. mind-elixir-core 解剖（实测数据）

### 2.1 规模

- `src/` 下 68 个 `.ts/.tsx`，合计 **15,613 行**（含 `exampleData` 约 148KB 示例数据）
- 非示例模块约 14,000 行
- 测试：`tests/` 下 71 个 Playwright E2E 规格 + 1 处 PNG 快照 + 1 个类型测试
- 构建：Vite 8 + TypeScript 7 + Biome + api-extractor，产出 `MindElixir.js` / `MindElixirLite.js` / `Outliner.js` / `PlaintextConverter.js` / `i18n.js`
- 导出子路径：`./lite` `./outliner` `./plaintextConverter` `./i18n` `./style`
- 形态判定：`src/index.ts` 顶部 `import './index.css'`，主类 `MindElixir` 构造参数含 `el`（DOM 元素）、`theme`、`markdown`、`imageProxy` → **纯 DOM + CSS 渲染的交互式思维导图库，不是 canvas/算法库**

### 2.2 DOM 依赖密度

`document.` / `querySelector` / `getBoundingClientRect` / `createElement` / `addEventListener` / `innerHTML` / `offsetWidth` / `getComputedStyle` / `requestAnimationFrame` / `MutationObserver` / `ResizeObserver` 等，全 `src/` 共 **373 处命中**。

### 2.3 按模块 DOM 耦合度实测

`DOM命中` = 上述 API 在文件内的出现次数（本次实测）。

| 模块 | 行数 | DOM 命中 | 可移植性判定 |
|---|---:|---:|---|
| `utils/plaintextToMindElixir.ts` | 285 | **0** | 纯逻辑，可直接移植 |
| `utils/mindElixirToPlaintext.ts` | 132 | **0** | 纯逻辑，可直接移植 |
| `utils/objectManipulation.ts` | 76 | **0** | 纯逻辑，可直接移植 |
| `utils/pubsub.ts` | 121 | **0** | 纯逻辑，可直接移植 |
| `utils/treePatch.ts` | 738 | 11 | `diffTree` / `applyDataOps` 纯数据；`applyTreeOps` 需 MindElixir 实例与重绘，留 JS |
| `utils/historyStack.ts` | 108 | 4 | 主体纯逻辑，少量耦合待核实 |
| `utils/layout.ts` | 88 | **5/88 行** | **全部是 DOM 几何**：`layout(mei)` / `layoutMainNode(mei, data, root: HTMLElement)` / `layoutChildren(mei, data)` → **不可直接移植** |
| `utils/generateBranch.ts` | 103 | 1 | 边缘耦合，需判读 |
| `types/index.ts` | 248 | 0 | 类型定义 → Rust `serde` 结构体 |
| `outliner/Outliner.ts` | 1138 | 高 | 富文本编辑（contenteditable），不可移植 |
| `viselect/src/index.ts` | 708 | 高 | 内嵌第三方框选库，不可移植 |
| `arrow.ts` | 643 | 高 | SVG 连线绘制，不可移植 |
| `interact.ts` | 479 | 高 | 拖拽/缩放交互，不可移植 |
| `summary.ts` | 456 | 高 | 概要括号 DOM 绘制，不可移植 |
| `mouse.ts` | 433 | 高 | 鼠标事件，不可移植 |
| `index.ts` | 400 | 高 | 主类与 DOM 生命周期，不可移植 |
| `plugin/*`（keypress / nodeDraggable / contextMenu） | 910 | 高 | 键盘、拖拽、右键菜单，不可移植 |
| `utils/dom.ts` / `utils/svg.ts` / `linkDiv.ts` | 702 | 高 | DOM/SVG 工具，不可移植 |

**可移植纯逻辑合计：约 1,470 行（≈ 全库 10%）**

---

## 3. 可行性判定

### 3.1 分三种"重写"，结论完全不同

| 形态 | 描述 | 可行性 | 判定 |
|---|---|---|---|
| **A. 整库 Rust 化（浏览器库）** | 把 15,613 行全用 Rust 写，编译成 wasm 给浏览器用 | 技术上"能写"，但 DOM 操作必须回落到 JS 胶水，373 处 DOM 调用等于全部重写成 JS 侧适配层 | ❌ **伪命题**：工作量翻倍、收益为负、维护两套语言 |
| **B. 整库 Rust 化（原生窗口）** | 用 Tauri/egui 做原生思维导图应用 | 能做，但那是**新产品**，不是"重写这个库"，且彻底失去 `<script>` 嵌入浏览器这个核心价值 | ⚠️ 方向变了，不属于本任务 |
| **C. 数据层 Rust 化 + 渲染层保留** | 1,470 行纯逻辑用 Rust 重写，经绑定给 JS 渲染层调用 | 边界清晰，rust-anything 的"一次一个单元、API 不变"模型完全匹配 | ✅ **推荐** |

### 3.2 形态 C 的技术卡点（已定位）

1. **rust-anything 没有 wasm 桥**。它支持 napi（Node 原生模块）、pyo3、FFI、整应用前门，但没有 wasm-bindgen 通道。
   → 对拍时用 `napi`（在 Node 里跑 Rust），发布时用 `wasm-bindgen`（在浏览器里跑）。**同一个 crate、同一份业务逻辑、两个 target**，一致性由源码保证。这是可解的设计，但要自己搭 wasm 绑定与打包（约 1.5 人日）。
2. **wasm 边界序列化成本**。每次调用要 JS 对象 ↔ Rust 结构体互转。`diffTree` 若每次调用都传两棵完整树，序列化可能吃掉 Rust 的性能优势。
   → 缓解：批量接口（一次调用处理整批操作）+ 长驻内存的树句柄（不来回传全量 JSON）。
3. **wasm 线程限制**。浏览器里 wasm 多线程需要 `SharedArrayBuffer` + COOP/COEP 响应头，绝大多数嵌入场景拿不到。**所以"多线程加速"这个卖点在浏览器侧基本无法兑现**，只在 Node/CLI/桌面侧成立。
4. **`layout.ts` 不可移植**。它是 `getBoundingClientRect` 驱动的即时测量布局（父子节点真实尺寸决定坐标），必须改成「先测量 → 后计算」的两阶段模型才能在 Rust 里做。这是**架构改造**，不是翻译。

---

## 4. 价值判定

### 4.1 收益成立的部分

| 收益 | 强度 | 说明 |
|---|---|---|
| **一套核心，多端复用** | ★★★★ | 同一个 Rust 核心可给 浏览器(wasm) / Node CLI / 服务端 API / Tauri 桌面 / 移动端 用。这是 JS 版本做不到的 |
| **数据结构不可损坏** | ★★★★ | Rust 的 `enum` + 所有权让"非法树状态"在编译期不可表达。撤销/合并/协作冲突这类 bug 结构性消失 |
| **大图与批量运算是主战场** | ★★★ | diff/patch、纯文本转换、批量导入导出，在 5000+ 节点量级 Rust 通常显著领先 |
| **可做真正的后台计算** | ★★★ | 桌面/Node 侧可多线程；浏览器侧可放 Web Worker |
| **重写即重构的机会** | ★★★ | 现有 71 个 E2E 测试当回归网，重写时顺手清掉历史包袱 |

### 4.2 收益**不**成立的部分（必须诚实说明）

| 期待 | 现实 |
|---|---|
| "浏览器里变快" | **不确定，甚至可能更慢**。README 明写跨桥小函数常比 JIT 慢；必须 `profile` + `bench` 实测才能下结论 |
| "多线程加速渲染" | 浏览器 wasm 基本单线程，拿不到 |
| "减少内存" | wasm 有独立堆，与 JS 堆并存，总内存通常**增加** |
| "包体积变小" | wasm 产物 + 胶水代码，比现在的 JS bundle 通常更大 |

**结论：价值不在"更快"，在"更通用 + 更可靠"。** 如果目标只是让网页版更快，这个方向很可能是亏的。

---

## 5. 工作量估算

### 阶段 0 · 环境与对拍基建（1.5 人日）

- Rust 工具链：本机已装 `stable-x86_64-pc-windows-msvc`（另有 1.85.0 / 1.90.0），但 `cargo` 不在 PATH（实际位于 `C:\Users\Duanyi\.cargo\bin`，而 `USERPROFILE` 指向 `E:\Users\Duanyi`）→ 加 PATH 即可，5 分钟
- `npm i -g rust-anything` + `rust-anything doctor` + `go` + `analyze`
- `record` 基线：从现有 `tests/*.spec.ts` 提取输入（`--from-tests`），加上手写边界输入
- ⚠️ `record` 会执行真实副作用，本库无网络/写盘行为，风险低

### 阶段 1 · 纯数据核心（8 人日）

| 单元 | TS 行 | Rust 估行 | 人日 |
|---|---:|---:|---:|
| `types` → serde 结构体（NodeObj / TreeOp / DiffOptions） | 248 | 200 | 0.5 |
| `treePatch: diffTree`（核心难点） | ~450 | 600 | 3.0 |
| `treePatch: applyDataOps` | ~150 | 200 | 1.0 |
| `plaintextToMindElixir`（Markdown 大纲解析） | 285 | 350 | 1.5 |
| `mindElixirToPlaintext`（反向序列化） | 132 | 150 | 0.5 |
| `objectManipulation` | 76 | 120 | 0.5 |
| `pubsub` | 121 | 150 | 0.5 |
| `historyStack` | 108 | 130 | 0.5 |
| **合计** | **~1,470** | **~1,900** | **8.0** |

每单元出口条件：`gate` 全绿（逐字节对拍 + fmt + clippy + test + unsafe + stub）。

### 阶段 2 · 绑定与集成（5 人日）

- napi 绑定（对拍 + Node/桌面用）：0.5
- wasm-bindgen 绑定 + 打包 + 类型声明：1.5
- 前端接入（把 4 处数据层调用换成绑定）：1.0
- 71 个 Playwright E2E 跑绿：1.5
- 包体积与首屏回归：0.5

### 阶段 3 · 布局层重构（可选，3 人日）

把 `layout.ts` 的「测量即布局」改成「测量 → 纯几何计算（Rust） → 应用」两阶段。这是唯一能吃到渲染性能收益的改造，但**风险最高、收益最不确定**，建议放到后面用 `bench` 数据决定。

### 总计

| 范围 | 工期（单人） |
|---|---|
| 纯数据核心（阶段 0+1） | **约 2.5 周** |
| 可落地产品形态（+阶段 2） | **约 3.5 周** |
| 再加布局层重构（+阶段 3） | 约 4.5 周 |
| 整库 Rust 化（形态 A） | **3 个月以上，且不建议做** |

风险余量：`treePatch` 的 diff 语义若与 Rust 的相等性/排序假设冲突，最多追加 50% 到该单元（+1.5 人日）。

### 不含

- **"功能添加和优化"本身无法估算** —— 取决于要加什么。但它建立在上面的核心之上，越晚确定范围，返工越贵。

---

## 6. 推荐路径

```
F:\soft\00selfmade\FluxMindmap
├─ crates/
│  ├─ flux-mind-core/       # 纯 Rust 库：树模型、diff/patch、文本互转、历史栈、几何布局
│  ├─ flux-mind-napi/       # napi 绑定（对拍验证 + Node/CLI/Tauri）
│  └─ flux-mind-wasm/       # wasm-bindgen 绑定（浏览器）
├─ web/                     # 前端渲染层（复用或重写，不含数据算法）
└─ docs/
```

### 执行顺序（每步都可回滚）

1. **先做"体检"，半天** —— 在原始 JS 上用 `rust-anything profile` 找真实热点。**如果热点在 DOM 重排/绘制，就停止 Rust 计划**，改用别的优化手段。这一步能避免盲投 3 周。
2. 装 rust-anything，`go` + `analyze`，得到它自己的移植地图
3. 按 §5 阶段 0 → 1 逐单元推进，每单元 `gate` 全绿才进下一个
4. 阶段 2 接线，用现有 71 个 E2E 当回归网
5. 阶段 3 与功能添加，用 `bench` 数据决定优先级

### 关键决策门

| 门槛 | 通过条件 |
|---|---|
| **G1 · 值得做吗** | `profile` 显示热点在数据层（diff/转换/布局计算），而非 DOM 绘制 |
| **G2 · 性能真赢吗** | `bench` 显示 ≥ 1.5x，或目标形态是 Node/桌面（不走 wasm 边界） |
| **G3 · 继续投入吗** | 阶段 1 完成后，`treePatch` 对拍全绿且代码可读性可接受 |

**G1 不过 → 整个方案放弃。G2 不过 → 只保留"多端复用/类型安全"价值，砍掉"性能"卖点。**

---

## 7. 证据与复现

```powershell
# Rust 工具链（已装，仅缺 PATH）
& 'C:\Users\Duanyi\.cargo\bin\rustup.exe' toolchain list
#  → stable-x86_64-pc-windows-msvc (active, default) / 1.85.0 / 1.90.0

# 规模与 DOM 密度（已在本次分析中执行）
$src='F:\soft\02office\mind-elixir-core\src'
(Get-ChildItem $src -Recurse -Include *.ts,*.tsx -File | Measure-Object).Count   # 68
# 文件行数合计 15,613；DOM 类 API 全库命中 373 处

# 单模块 DOM 耦合度
$pat='document\.|window\.|querySelector|getBoundingClientRect|createElement|addEventListener|innerHTML|getComputedStyle|requestAnimationFrame|MutationObserver|ResizeObserver|offsetWidth|offsetHeight|SVG|canvas'
Select-String -Path "$src\utils\layout.ts" -Pattern $pat -AllMatches

# rust-anything 文档（github.com 与 raw 域名在本机不可达，用 CDN）
# https://cdn.jsdelivr.net/gh/erkamyaman/rust-anything@main/README.md
# https://data.jsdelivr.com/v1/packages/gh/erkamyaman/rust-anything@main
```

### 本次分析的已知边界

- rust-anything 的**安装与实跑未进行**，本报告对其能力的描述来自 README 与仓库文件树，非本地实测
- `historyStack.ts` 的 4 处 DOM 命中、`generateBranch.ts` 的 1 处未逐行判读，可移植行数（1,470）有 ±10% 误差
- **未做 `profile` 实测**，因此"热点在哪"目前是结构推断，不是数据结论（这正是 §6 第 1 步要做的事）
- 71 个 Playwright 测试**未执行**，是否能在本机（Windows + Edge/Chromium）跑绿未验证