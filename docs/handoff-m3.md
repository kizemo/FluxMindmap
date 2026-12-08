# FluxMindmap · M3 交接文档（导出 + 图片插入 + `.fmm` 文件关联）

- 生成：2026-12-08
- 仓库：`F:\soft\00selfmade\FluxMindmap`（git，origin = `github.com/kizemo/FluxMindmap`，远端默认分支 `main`）
- M3 主体提交：`a1c6010`；本交接文档为紧随其后的一个 `docs:` 提交。**两者均未推送**，远端 `main` 仍为 `9cacb53`
  —— **（历史快照，已过期）**：这两个 commit 后来都已推送；M4 也已完成并推送（`e4f4d76`）。当前权威台账见
  `docs/handoff-m4.md`，里程碑总表见 `docs/target-windows-app.md` §5。
- 本文件自带完整现状，新会话读完这一份即可接手，不必回翻更早的派工记录。逐字验收读数见同仓库 `docs/m3-acceptance.md`。

---

## 1. 项目定位与总体进度

把 `F:\soft\02office\mind-elixir-core`（mind-elixir **6.0.3**，MIT，零 runtime 依赖）改写成 **Windows 桌面应用 FluxMindmap**。
明确否定的形态：在浏览器里做思维导图。

技术路线：**Tauri 2 壳 + 原样复用内核**。`vendor/mind-elixir/` 至今 **一行未改**；Rust 侧只负责文件 IO、原生菜单、启动参数。

| 里程碑 | 内容 | 状态 |
| --- | --- | --- |
| M1 | 渲染 / 居中 / 左键平移 / 双击改字 / 折叠 | 已收口，5/5 PASS |
| M2 | 文件读写 + 原生菜单 + 自动保存 + 最近文件 | 已收口，6/6 PASS，已推送（`9cacb53`） |
| M3 | 导出 SVG/PNG/Markdown + 图片插入 + `.fmm` 文件关联 | **已收口，6/6 PASS，本地 `a1c6010` 未推送**（历史快照：现已推送） |
| M4 | NSIS 打包 / 安装器 / 签名前检查 / 真机验收 | **未开始**（历史快照：已完成并推送 `e4f4d76`，详见 `docs/handoff-m4.md`） |

---

## 2. M3 交付了什么

### 2.1 `src/export.ts`（新建，8,879 B）—— 三样导出全部自写

内核**没有任何导出 API**（`exportSvg|exportPng|exportMarkdown|exportHtml` 在 `vendor/mind-elixir/src` 全零命中），所以三样都得自己实现。

- `collectCssText()`：从当前文档收集样式文本。
- `buildSvg()`：克隆 `.map-canvas` → `stripInteractiveLayers`（剥掉交互层）→ 外包一层 `div.map-container` **携带主题 inline CSS 变量**（主题色是 `.map-container` 上的 inline 变量，不搬走就会掉色）→ 塞 `<style><![CDATA[...]]></style>` → 用 `foreignObject` 承载 HTML + 40px `PADDING` + 背景 `rect`。
- `svgToPngBlob(svg, scale = 2)`：走 canvas 栅格化，`MAX_CANVAS_SIDE = 8192`，超限自动降采样。
- `blobToBase64` / `textToBase64`：给 Rust 侧写盘用。
- `buildMarkdown()`：根节点 `# `，其余 `'  '.repeat(depth - 1) + '- '`；**含折叠子树**——这是刻意与 SVG/PNG「所见即所得」不一致，Markdown 当大纲用更有价值，代码注释里已写明。

不引 `html-to-image` 之类的库，就是为了保证导出物**自包含**（验收项 `svg-self-contained` 断言 `externalRefs` 为空数组）。全库无 `@font-face`，内联 CSS 不会漏字体文件。

### 2.2 `src-tauri/src/lib.rs`（重写，10,425 B）

- 常量：`RECENT_MAX = 10`、`MAP_EXTENSIONS = ["fmm", "json", "mind"]`。
- **自写 base64**（`base64_encode` / `base64_decode`），不引 crate，配 5 个 Rust 单测。
- 新命令：`write_binary_file(path, data_base64)`、`read_binary_base64(path)`、`take_startup_file()`。
- `startup_slot()`：`OnceLock<Mutex<Option<String>>>`；`.setup` 里 `*slot = first_map_argument(std::env::args().skip(1))`。一次性读取语义，故叫 `take_`。
- 原生菜单加 `导出` 子菜单（`export-png` / `export-svg` / `export-md`），插在 `save-as` 之后；构建子菜单时用显式 `Vec<&dyn IsMenuItem<tauri::Wry>>` 解决类型擦除。
- `invoke_handler` 增至 7 个命令。

### 2.3 `src-tauri/tauri.conf.json`

- `bundle.fileAssociations`：`ext ["fmm"]` / `name "FluxMindmap Map"` / `role "Editor"` / `mimeType "application/json"`。
- **不用 `.json` 注册**——那会劫持系统所有 JSON 文件。`.json` 仍可通过对话框打开，只是不注册。
- 验收期临时加过 `"additionalBrowserArgs": "--remote-debugging-port=9222"`，**已删除**，交付版无调试端口。

### 2.4 `src/main.ts`（重写）

`pasteHandler` / `MAP_FILTERS` / `IMAGE_MIME` / `IMAGE_MAX_SIDE = 240` / `countNodes`（真递归）/ `exportToPath` / `doExport` / `loadImageSize` / `insertImageAtCurrentNode` / `handlePasteImage` / `handleDroppedPaths` / `getCurrentWebview().onDragDropEvent` / 启动时 `take_startup_file()` → `doOpen` / 菜单分发 `export-*` / `doSaveAs` 默认 `未命名.fmm` / 测试钩子 `__fm = { getData, saveTo, openFrom, state, nodeCount, exportTo, insertImage, markdown, svgLength }` / `resolveTopicElement(id)` / 诊断对象 `window.__fmImageDiag`。

图片以 **data URL 内嵌进 JSON**：避免外链丢失，也让导出自包含（外链 `file://` 会污染 canvas）。

### 2.5 验收工具

- `reports/cdp-verify-m3.cjs`：六项验收，末尾 `fs.appendFileSync` 写 `reports/m3-verify.jsonl`。
- `reports/probe-startup-arg.ps1`：验「命令行传入 `.fmm` → 启动后自动打开」，`-WithCdp` 可选。
- `reports/cdp-eval.cjs`：通用 CDP 表达式求值器（本轮为复用重写）。

---

## 3. 六项验收读数的结论（逐字见 `docs/m3-acceptance.md`）

| 项 | 读数要点 |
| --- | --- |
| `export-svg` | `bytes 27566`，`foreignObject true`，`style true` |
| `export-png` | `3354 × 1324`，`bytes 251981` |
| `export-md` | `bytes 314`，`lines 17`，`bullets 16`，首行 `# FluxMindmap` |
| `svg-self-contained` | `externalRefs []` |
| `export-no-mutation` | 导出前后都是 17 节点 / 1642 B，`identical true`，`dirty` 前后均 `false` |
| `insert-image` | `imageNodes 1`，`urlPrefix data:image/png;base64,iV`，`24×24`，节点数 17 → 17 |

`{"summary":true,"total":6,"failed":0}`。

另有 `reports/m3-startup.jsonl`：`startup-arg` 项记录窗口标题 `tmp-m3-startup.fmm — FluxMindmap`、`state().path` 正确。

---

## 4. 本轮踩到的两个独立缺陷（教训比结论值钱）

### 缺陷 1（产品侧，已修）：选中节点拼错了选择器

原代码用 `map.currentNode.id` 拼 `[data-nodeid="me${node.id}"]`。但 **DOM 元素的 `.id` 是空串**，真正的节点 id 只在 `nodeObj.id` 上。实际拼出 `[data-nodeid="me"]`，永远查不到 → 早退 `return false`。

修法：直接用 `map.currentNode`（它本身就是带 `nodeObj` 的 `.me-tpc`）传给 `reshapeNode`；`resolveTopicElement` 只作兜底。

顺带确认了 DOM 层级：`.me-wrapper > .me-parent > .me-tpc`。`document.querySelector('#map [data-nodeid]')` 取到的是**外层容器**，不是 `reshapeNode` 需要的 `.me-tpc`。

### 缺陷 2（判据侧，已修）：把「根节点树」当成「id → 节点」的扁平表

修完缺陷 1 后 `returned: true` 但 `imageNodes: 0`。逐层排除了三种猜测：

1. `interact.ts:8-18` `collectData` 直接返回 `instance.nodeData`，`getData = JSON.parse(getDataString())`，`stringifyData` 只剔非字符串 `parent` → 无字段白名单，排除「过滤掉 image」。
2. `nodeOperation.ts:22-40` `reshapeNode` 是 `Object.assign(nodeObj, patchData)`，**原地改** `tpc.nodeObj` → 排除「克隆后替换」。
3. 真根因：`utils/index.ts:28` `fillParent = (data: NodeObj, parent?: NodeObj)` 按 `children` 递归打 `parent`，**证明 `data.nodeData` 是根节点 `NodeObj`，不是扁平表**。判据里 `Object.values(data.nodeData || {})` 枚举的是根节点自身属性（id / topic / children / …），永远不会含 `image`，**必然恒 0**。

修法：在浏览器上下文里按 `children` 递归收集节点（只回传 `id` / `topic` / `image{url,width,height}`）再做断言。

### 通用教训

**判红之前先问一句：判据取到的对象，真是我以为的那个吗？** 本轮第二轮假红与 M2 的「`path.join` 把正斜杠归一成反斜杠」是同一类错误——不是产品坏了，是探针看错了对象。

---

## 5. 明确没做 / 没验证（接手时不要当成已完成）

1. **NSIS 打包没做**：需联网下载 NSIS 与 WebView2 bootstrapper，本机对公司 CDN 长连接有问题（见过 `.partial` 挂 0 字节）。**当前交付物是免安装 exe。**
2. **`.fmm` 注册表关联未真机验证**：因为没打安装包就写不了注册表。只验了「命令行传入 `.fmm` → 启动后自动打开」这一条。在现在这个免安装 exe 上，双击 `.fmm` **不会**自动关联到本程序。
3. **`startup-one-shot` 探针判据不稳**：`probe-startup-arg.ps1` 里固定 `Start-Sleep -Seconds 2` 后读 `take_startup_file` / `state().path`，曾读到 `path: null`（12 s 后读是对的）。没改成轮询，靠人工加长等待规避。
4. **`tauri-plugin-single-instance` 未引入**：双击第二个 `.fmm` 会开第二个进程。方案定为「网络允许就做，不允许就退化为不实现并在台账写明」。
5. **没做真人手点验收**：系统「打开 / 保存」对话框不能用 CDP 点；粘贴 `Ctrl+V` 与资源管理器拖入也没验真实事件（CDP 造不出可信的图片剪贴板与文件拖放）。
6. **没验高 DPI / 多显示器**；**没测几百节点以上的导出与自动保存性能**。
7. **交付版未重跑六项验收**：移除调试端口后就连不上 CDP 了。但**交付版与验收版的前端产物同名同 hash**（`dist/assets/index-CpMBpEYs.js`，133.92 kB），即六项验收跑的就是现在这个 exe 里的同一份前端字节，两者只差一个 Chromium 启动参数。
8. **仓库无 tag、无 GitHub Release**。

---

## 6. 下一步：M4 的入口与已知阻塞

M4 目标：NSIS 打包 → 安装器 → 安装后 `.fmm` 关联真机验证 → 签名前检查清单 → 真机验收。

已知阻塞与建议顺序：

1. **先解决联网**。NSIS 与 WebView2 bootstrapper 需要下载。可行路径：配置镜像 / 手动预置到 Tauri 的缓存目录 / 换网络。这一步不通，M4 的「安装后关联验证」整块做不了。
2. 打出安装包后，验证三件事：安装成功、开始菜单/桌面快捷方式可用、**双击 `.fmm` 真的用 FluxMindmap 打开**（这才是 M3 遗留的唯一真机未验项）。
3. 再考虑 `tauri-plugin-single-instance`（第二个文件应交给已运行实例打开，而不是开新进程）。
4. 顺手把 `probe-startup-arg.ps1` 的固定 sleep 改成轮询标题/路径。

---

## 7. 环境事实（换会话也照抄）

```
工作目录   F:\soft\00selfmade\FluxMindmap
目标内核   F:\soft\02office\mind-elixir-core  v6.0.3，MIT
cargo      1.97.1   CARGO_HOME=C:\Users\Duanyi\.cargo   RUSTUP_HOME=C:\Users\Duanyi\.rustup（都不是默认位置）
Node/pnpm  v26.13.0 / 12.16.1
WebView2   pv 158.0.4370.61；窗口 DPI 168 / dpr 1.75
tauri      crate 2.13.0（Cargo 里写 "2"）
最近文件库 %APPDATA%\com.kizemo.fluxmindmap\recent.json
交付 exe   src-tauri\target\release\fluxmindmap.exe
           3,512,832 B  SHA256 176F0410BE98A724D21B3F6FE710798645AA440A1032C892C6E86F03FC5BAE72
           构建 2026-12-08 19:30:48，无调试端口
```

构建前置（每次新 shell 都要设）：

```powershell
$toolbin = 'C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin'
$env:PATH = "$toolbin;C:\Users\Duanyi\.cargo\bin;" + $env:PATH
$env:CARGO_HOME = 'C:\Users\Duanyi\.cargo'
$env:RUSTUP_HOME = 'C:\Users\Duanyi\.rustup'
```

```powershell
pnpm build                                       # vite 8 + oxc -> dist/（130–153ms）
pnpm exec tauri build --no-bundle                # 出免安装 exe，release 约 1m35s
cargo test --manifest-path src-tauri\Cargo.toml  # 5 passed
```

> 全局 `C:\Users\Duanyi\.cargo\bin\tauri.exe` **已损坏**（「文件或目录损坏且无法读取」）。所有 Tauri CLI 必须走 `pnpm exec tauri ...`。

---

## 8. 关键设计决定（别推翻，推翻要说得出理由）

| 决定 | 理由 |
| --- | --- |
| 文件读写用自定义 Tauri command + `std::fs`，**不用** `tauri-plugin-fs` | 后者的路径作用域限制会让用户在系统对话框里选的路径写不进去 |
| 打开文件用 `map.refresh(data)`，**不用** `map.init(data)` | `init()` 二次调用被 `pluginsInitialized` 挡掉 |
| 快捷键在前端 `keydown` 再接一遍 | 原生菜单加速键在 WebView2 宿主里收不到 `WM_KEYDOWN`（焦点在子窗口，WebView2 还会吞 `Ctrl+N`）。菜单里保留加速键仅作**显示** |
| 路径判定两边归一化斜杠 | Windows 上 `path.join` 会把正斜杠变反斜杠，否则「最近文件」误判 |
| 不重写 mind-elixir 渲染层 | `vendor/mind-elixir/` 一行未改，升级内核是白嫖 |
| base64 自己实现 | 减少依赖面 |
| 插图后调 `map.layout()` 再补 `map.linkDiv()` | `reshapeNode` 只 `shapeTpc` + `linkDiv`，不重排会让相邻分支重叠；而 `layout()` 内部 `this.nodes.innerHTML=''` 重建、**不含 `linkDiv`** |
| 插图定位首选 `map.currentNode` 元素本身 | 元素的 `.id` 是空串，节点 id 只在 `nodeObj.id` |
| `initialData` 只改文案不改结构 | 保住 M1 的 17 节点 / 折叠 17→13→17 断言 |

---

## 9. 文件地图

- 源码：`src/main.ts`、`src/export.ts`、`src/style.css`、`src-tauri/src/lib.rs`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml`、`src-tauri/capabilities/default.json`
- 无法验证的内核行为去这里读：`vendor/mind-elixir/src/`（`index.ts`、`interact.ts`、`nodeOperation.ts`、`utils/dom.ts`、`utils/layout.ts`、`utils/index.ts`、`types/index.ts`、`index.css`）
- 台账：`docs/m1-acceptance.md`、`docs/handoff-m1.md`、`docs/m2-acceptance.md`、`docs/handoff-m2.md`、`docs/m3-acceptance.md`、`docs/handoff-m3.md`（本文件）、`docs/target-windows-app.md`、`docs/feasibility-rust-rewrite.md`
- 验收脚本：`reports/cdp-verify.cjs`、`reports/cdp-verify-m2.cjs`、`reports/cdp-verify-m2-accel.cjs`、`reports/cdp-verify-m3.cjs`、`reports/cdp-eval.cjs`
- 探针：`reports/probe-native-menu.ps1`、`reports/probe-menu-command.ps1`、`reports/probe-menu-accel.ps1`、`reports/probe-startup-arg.ps1`
- 读数：`reports/m1-verify.jsonl`、`reports/m2-verify.jsonl`、`reports/m3-verify.jsonl`、`reports/m3-startup.jsonl`