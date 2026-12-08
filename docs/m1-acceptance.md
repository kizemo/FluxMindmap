# M1 验收记录 · FluxMindmap v0.1.0

日期：2026-12-08
验收对象：`src-tauri/target/release/fluxmindmap.exe`（Tauri 2 + 内核 mind-elixir 6.0.3）
本文件的数字全部来自当场回读的盘上产物，不从摘要转抄。

## 1. M1 的验收标准（用户口径）

> 打包产物双击运行后能看到一张思维导图，能拖动、能双击改字、能折叠。

## 2. 验收方式

不靠肉眼认字，也不靠"应该能"：在**验证版**里临时打开 WebView2 远程调试端口
（`tauri.conf.json` 的 `additionalBrowserArgs`，交付版已移除），用 CDP 下发**真实鼠标/键盘事件**，
逐条判定并把原始输出落盘。

- 取证脚本：`reports/cdp-verify.cjs`
- 原始输出：`reports/m1-verify.jsonl`
- 辅助脚本：`reports/cdp-diag.cjs`（诊断）、`reports/geom-expr.js`（几何探针）、
  `reports/cdp-eval.cjs`（单条求值）、`reports/probe-m1-window.ps1`（窗口存活）、
  `reports/capture-m1-window.ps1`（抓窗口像素）
- 视口：1280 × 821 CSS px（dpr 1.75），窗口 1280×820

## 3. 逐条结果

| # | 验收项 | 判定 | 实测证据 |
|---|--------|------|----------|
| 1 | 导图已渲染 | PASS | 根节点 = "FluxMindmap"，节点数 17，视口 1280×821 |
| 2 | 导图居中 | PASS | 根节点中心 (640.1, 410.5)，容器中心 (640.0, 410.6)，偏差 (0.1, 0.1) px |
| 3 | 左键拖动平移 | PASS | 位移 (120.0, -60.0)，与鼠标位移逐像素一致；`translate3d(-145.5px,125px,0)` → `translate3d(-25.5px,65px,0)` |
| 4 | 双击改字 | PASS | 弹出 contenteditable 编辑器 → 插入文字 → 回车 → 节点文字由「M1 验收 · 四件事」变为「M1 验收已改」 |
| 5 | 折叠 / 展开 | PASS | 折叠前 17 个节点 → 折叠后 13 个 → 再点展开回 17 |

`summary: total=5, failed=0`，脚本退出码 0。

### 3.1 像素级复核（交付版 exe，完整窗口抓图）

`reports/m1-window.png`（2264 × 1500，按窗口真实 DPI 建的全尺寸位图）肉眼复核：
根节点「FluxMindmap」深色胶囊位于**窗口正中**，四条分支分别连到
「M1 验收 · 四件事」（红）、「后续计划」（粉）、「常用快捷键」（紫）、
「v0.1.0 · 内核 mind-elixir 6.0.3」（红）；左上角工具栏、右下角缩放条齐全；
标题栏图标为 `logo.png` 生成的 FM 标志。

## 4. 过程中改掉的三处

### 4.1 容器必须量得到真实尺寸（`#map` 的尺寸写法）

内核构造函数会把内联 `position` 覆盖成 `relative`
（`vendor/mind-elixir/src/index.ts:317`），所以原先 `#map { position: fixed; inset: 0 }` 的
`inset` 失效、元素退化成 0×0；`.map-container` 量到 0×0，居中位移
（`getCenterDefault`，`vendor/mind-elixir/src/interact.ts:221-242`）就全算错。
改为 `#map { width: 100vw; height: 100vh }`，实测容器尺寸恒等于视口（1280×821）。

> 澄清一件容易误判的事：早前那张"导图偏到右下角"的截图**不是**渲染缺陷，
> 而是抓屏脚本的锅——非 DPI 感知进程里 `GetWindowRect` 返回的是虚拟化逻辑坐标，
> 而 `PrintWindow` 按设备像素绘制，直接拿逻辑尺寸建位图只会截到窗口左上角一块，
> 看上去就像导图跑偏了。抓屏脚本已改成用 `GetDpiForWindow` 换算物理尺寸。
> 居中本身以 CDP 几何测量为准（偏差 0.1 px）。

### 4.2 画布拖不动（`overflowHidden`）

`overflowHidden: true` 会让内核**跳过 `initMouseEvent`**（`vendor/mind-elixir/src/index.ts:391`），
画布既不能平移也不能缩放，直接违反 M1「能拖动」。已改为 `overflowHidden: false`
（`src/main.ts` 有注释说明原因）。

### 4.3 左键拖空白处不平移（`mouseSelectionButton`）

内核默认 `mouseSelectionButton = 0`，把**左键判给框选**。实测左键在空白处拖动时
画布位移是 (0, -43)，与鼠标位移无关（右键拖动才是跟手平移）。
改成 `mouseSelectionButton: 2`（右键框选、左键平移）后，
左键拖动位移与鼠标位移**逐像素一致** (120.0, -60.0)。

## 5. 明确没做 / 未验证

- **没有 NSIS 安装包**：打包需联网下载 NSIS 与 WebView2 bootstrapper，本机对 CDN 长连接不稳
  （曾见 `.partial` 挂 0 字节）。当前交付物是**免安装 exe**，双击即用。
- **没有真人手点验收**：交互结论由 CDP 真实输入事件给出；手感类差异（惯性、边缘回弹）未评估。
- **没有高 DPI / 多显示器适配测试**：当前在 dpr 1.75（窗口 DPI 168）下正常，未验证 125%/200% 与副屏。
- **没有数据持久化**：M1 只验证渲染与交互，改字不会落盘（属 M2）。
- 内核源码（`vendor/mind-elixir/`）**未改动**，本轮只改了宿主侧（`src/main.ts`、`src/style.css`）。
- 交付版**没有**远程调试端口（验证版的 `--remote-debugging-port=9222` 已移除，
  实测 `PORT_9222_LISTENING=False`）。
