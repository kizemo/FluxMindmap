# M3 验收：导出 + 图片 + 文件关联

- 日期：2026-12-08
- 范围：`docs/target-windows-app.md` 里程碑表里的 M3
- 结论：**六项 CDP 真机验收全 PASS**（`reports/m3-verify.jsonl`），M3 代码收口。

## 1. 验收环境

| 项 | 值 |
| --- | --- |
| 被测程序 | `src-tauri/target/release/fluxmindmap.exe`（验收版，`tauri.conf.json` 临时带 `--remote-debugging-port=9222`） |
| WebView2 | `158.0.4370.61` |
| 窗口 | 1280×820，DPI 168 / dpr 1.75 |
| 驱动 | `reports/cdp-verify-m3.cjs`（CDP `Runtime.evaluate` + `Input.dispatchMouseEvent`） |
| 起始数据 | 17 节点初始导图（`initialData`） |
| 构建 | `pnpm build` → `dist/`；`pnpm exec tauri build --no-bundle` |

## 2. 六项读数（逐字取自 `reports/m3-verify.jsonl`）

```
{"item":"export-svg","pass":true,"detail":{"returned":true,"bytes":27566,"foreignObject":true,"style":true}}
{"item":"export-png","pass":true,"detail":{"returned":true,"width":3354,"height":1324,"bytes":251981}}
{"item":"export-md","pass":true,"detail":{"returned":true,"bytes":314,"lines":17,"bullets":16,"expectedAtLeast":16,"first":"# FluxMindmap"}}
{"item":"svg-self-contained","pass":true,"detail":{"externalRefs":[]}}
{"item":"export-no-mutation","pass":true,"detail":{"nodes":17,"bytesBefore":1642,"bytesAfter":1642,"identical":true,"dirtyBefore":false,"dirtyAfter":false}}
{"item":"insert-image","pass":true,"detail":{"returned":true,"clickedOn":"mecheck","hitTest":{"on":"me-tpc","insideNode":true},"imageNodes":1,"imageTopic":"M1 验收 · 四件事","urlPrefix":"data:image/png;base64,iV","size":[24,24],"nodesBefore":17,"nodesAfter":17}}
{"summary":true,"total":6,"failed":0}
```

各项判据在做什么：

1. **export-svg** —— `__fm.exportTo('svg', tmp)` 落盘后回读文本：返回 true、字节数 > 0、含 `<foreignObject>`（说明是 HTML 内嵌而不是把节点拍平成 `<text>`）、含 `<style>`。
2. **export-png** —— `__fm.exportTo('png', tmp)` 落盘后回读 PNG：返回 true、宽高 3354×1324（= SVG 逻辑尺寸 × 2 倍采样）、字节数 > 0。
3. **export-md** —— 落盘后按行数/`- ` 项目符号计数，`lines:17` 对应 17 个节点（根用 `# `，其余 `- `），`bullets:16` = 17 节点减掉根，首行 `# FluxMindmap`。
4. **svg-self-contained** —— 在 SVG 文本里扫外部引用（`href="http…`、`url(file:`、外链字体等），实测 `externalRefs: []`，即导出文件可离线打开。
5. **export-no-mutation** —— 导出前后各取一次 `JSON.stringify(__fm.getData())`，逐字节相同（1642 B），且 `dirty` 前后都是 false。证明 `buildSvg()` 的「克隆 `.map-canvas` 再脱交互层」没有污染用户画布。
6. **insert-image** —— 先真实派发 `mousePressed`/`mouseReleased` 点选节点 `mecheck`（并用 `elementFromPoint` 断言落点在节点内，避免被最近文件浮层吃掉点击），再 `__fm.insertImage(1×1 PNG data URL)`；随后**递归**遍历节点树，断言恰好 1 个节点带 `image`、`url` 以 `data:image/png;base64,` 开头、节点总数仍 17（插图不增删节点）。

## 3. `insert-image` 为什么红了两轮：两个独立缺陷

这条是 M3 唯一反复的一项，值得记下来——它是**一个产品 bug 加一个判据 bug**，先后被误当成同一个。

### 缺陷 1（产品）：插图永远返回 `false`

- 症状：`returned:false`，`__fmImageDiag` 里 `tpcNotFound`。
- 根因：原实现用 `map.currentNode.id` 拼选择器 `[data-nodeid="me${node.id}"]`。但内核从不给节点元素设 `element.id`，**元素的 `.id` 恒为空串**，真正的节点 id 只在 `nodeObj.id` 上。于是实际拼出的是 `[data-nodeid="me"]`，从未命中任何元素，函数在早退分支直接 `return false`。
- 修法（`src/main.ts`）：
  - 直接使用 `map.currentNode` 本身——它已经是带 `nodeObj` 引用的 `.me-tpc` 元素，不需要按 id 反查；
  - 保留 `resolveTopicElement(id)` 作为兜底：先走内核 `map.findEle(id)`（节点被折叠时它会抛错，用 `try/catch` 兜住），再退回 `#map` 下 `[data-nodeid="me"+id]` 取 `.me-tpc`；
  - 加了 `window.__fmImageDiag` 逐阶段诊断对象（`elementId`/`nodeObjId`/`tpcFound`/`hasNodeObj`/`image`/`reshape`/`layout`/`linkDiv`/`fail`/`stack`）。

### 缺陷 2（判据）：修完之后 `imageNodes` 恒为 `0`

- 症状：`returned:true`，`__fmImageDiag` 全绿（`reshape:"ok"`、`layout:"ok"`、`linkDiv:"ok"`、`image:{width:24,height:24}`），但判据报 `imageNodes:0`。
- 排查过程（三次排除，全部有源码依据）：
  1. 怀疑 `getData()` 有字段白名单过滤 `image` → 读 `interact.ts:8-18`，`collectData` 直接返回 `instance.nodeData`；`getData` = `JSON.parse(stringifyData(...))`，`stringifyData` 只剔非字符串的 `parent`。无过滤，排除。
  2. 怀疑 `reshapeNode` 只改 DOM 不回写数据 → 读 `nodeOperation.ts:22-40`，它是 `const newObj = Object.assign(nodeObj, patchData)`，**原地改** `tpc.nodeObj`，不是克隆后替换。排除。
  3. 落到「画布元素与 `nodeData` 是否同一引用」之前，先查判据自己的取数方式 → 命中。
- 真正根因：**`data.nodeData` 是「根节点 `NodeObj`」，不是「id → 节点」的扁平表**。证据是 `utils/index.ts:28` 的 `fillParent = (data: NodeObj, parent?: NodeObj) => { data.parent = parent; if (data.children) … }` —— 它按 `children` 递归打 `parent`，这就是一棵树。判据里写的 `Object.values(data.nodeData || {})` 枚举到的是根节点自己的属性（`id`/`topic`/`children`/`expanded`/…），里面永远不会有 `image`，所以**必然恒为 0**。
- 修法（`reports/cdp-verify-m3.cjs`）：改成在浏览器上下文里按 `children` 递归收集所有节点（只挑 `id`/`topic`/`image{url,width,height}` 回传），再做断言。

### 教训

判据自己的假设也可能是错的。这两轮里，第二轮的红完全是判据造成的——产品的插图链路当时已经是好的。和 M2 那次「`path.join` 在 Windows 把正斜杠归一化成反斜杠导致最近文件假红」是同一类：

> 判红时，先问「判据取到的那个对象，真的是我以为的那个对象吗」。

反面配套还是要保留：判绿之前也要问「探针真的执行到被测对象了吗」——本轮缺陷 1 能被坐实，正是因为 `__fmImageDiag` 证明了探针确实走到了 `reshapeNode`。

## 4. 本里程碑改动的文件

| 文件 | 改动 |
| --- | --- |
| `src/export.ts`（新增，8,879 B） | `collectCssText()` / `buildSvg()` / `svgToPngBlob(svg, scale=2)` / `blobToBase64` / `textToBase64` / `buildMarkdown` |
| `src/main.ts` | 粘贴图片、拖入文件、导出分发、`resolveTopicElement`、`insertImageAtCurrentNode`、`__fm` 测试钩子 |
| `src-tauri/src/lib.rs`（10,425 B） | `write_binary_file` / `read_binary_base64` / `take_startup_file`；自写 base64；菜单「导出」子菜单；`bundle.fileAssociations` 对应的 argv 落点 |
| `src-tauri/tauri.conf.json` | `fileAssociations` = `.fmm`；验收期临时加 `additionalBrowserArgs`（交付版已移除） |
| `reports/cdp-verify-m3.cjs`（新增） | 六项验收驱动 |
| `reports/cdp-eval.cjs`（新增） | 通用 CDP 表达式求值器 |
| `reports/probe-startup-arg.ps1`（新增） | 命令行参数 → 自动打开文件的探针 |

导出实现要点：

- **不引 `html-to-image`**：`buildSvg()` 克隆 `.map-canvas` → `stripInteractiveLayers` 去掉选中框/浮动层 → 外包一层 `div.map-container` 携带主题 inline CSS 变量（主题色不是 class，是 inline 变量，不搬就会掉色） → `<style><![CDATA[…]]></style>` → `<foreignObject>` + 40px 内边距 + 背景 `rect`。
- **PNG 走 canvas 二次绘制**：`svgToPngBlob` 用 2 倍采样，侧边超 `MAX_CANVAS_SIDE=8192` 时自动降采样，避免大图触发浏览器的 canvas 尺寸上限。
- **Markdown 含折叠子树**：SVG/PNG 是所见即所得，Markdown 当大纲更有用。这是刻意的不一致，代码注释里写明了。
- **图片以 data URL 内嵌进 JSON**：外链 `file://` 会污染 canvas，且换机器就丢图。

## 5. 明确没做 / 没验证

1. **NSIS 安装包未打**。需联网拉 NSIS 与 WebView2 bootstrapper，本机对公司 CDN 的长连接多次挂成 0 字节 `.partial`。因此现在交付物是免安装 exe，**`.fmm` 的注册表关联无法真机验证**——只验了「命令行传文件路径 → 应用启动后自动打开」这一段（`startup-arg` 项 PASS：窗口标题 `tmp-m3-startup.fmm — FluxMindmap`，`state().path` 正确）。
2. **单实例未实现**。`tauri-plugin-single-instance` 没引入，双击第二个 `.fmm` 会起第二个进程。
3. **系统「打开/保存」原生对话框没有真人手点**。CDP 点不到原生对话框，自动化统一走 `__fm.saveTo(path)` / `__fm.openFrom(path)` 直传路径，绕开了对话框本身。
4. **粘贴/拖入只验了函数链路与数据落点**，没有验真实 `Ctrl+V` 与真实拖拽：CDP 无法构造可信的「带图片的剪贴板」，`Input.dispatchDragEvent` 也无法模拟来自资源管理器的文件拖放。这部分需要人手点。
5. **高 DPI / 多显示器未验**。当前只在 dpr 1.75 单屏跑通。
6. **性能未测**：几百节点以上的导出耗时与自动保存开销都没有基准。
7. **交付 exe 与验收 exe 差一行配置**：`additionalBrowserArgs` 已从 `tauri.conf.json` 移除，移除后无法再连 CDP，故没有对交付 exe 重跑六项。两者差别仅这一个 Chromium 启动参数。
8. **`probe-startup-arg.ps1` 的等待判据不稳**：固定 `Start-Sleep -Seconds 2` 后读 `state().path` 会偶发读到 `null`（12 s 后读是对的）。当前靠人工加长等待规避，未改成轮询。

## 6. 复现命令

```powershell
$ErrorActionPreference = 'Continue'
$env:PATH = 'C:\Users\Duanyi\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin;C:\Users\Duanyi\.cargo\bin;' + $env:PATH
$env:CARGO_HOME = 'C:\Users\Duanyi\.cargo'
$env:RUSTUP_HOME = 'C:\Users\Duanyi\.rustup'
Set-Location 'F:\soft\00selfmade\FluxMindmap'

# 1) 构建（验收版需先在 tauri.conf.json 的 windows[0] 加
#    "additionalBrowserArgs": "--remote-debugging-port=9222"）
pnpm build
pnpm exec tauri build --no-bundle

# 2) 起进程 → 跑六项 → 收工
Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Stop-Process -Force
Start-Process -FilePath 'src-tauri\target\release\fluxmindmap.exe' -WorkingDirectory (Get-Location) | Out-Null
Start-Sleep -Seconds 12
node reports\cdp-verify-m3.cjs
Get-Process -Name fluxmindmap -ErrorAction SilentlyContinue | Stop-Process -Force
```

> 注意：全局 `C:\Users\Duanyi\.cargo\bin\tauri.exe` 已损坏（「文件或目录损坏且无法读取」），所有 Tauri CLI 必须走 `pnpm exec tauri …`。

## 7. 交付物（本轮产物）

| 项 | 值 |
| --- | --- |
| exe | `src-tauri/target/release/fluxmindmap.exe` |
| 大小 | 3,512,832 B |
| SHA256 | `176F0410BE98A724D21B3F6FE710798645AA440A1032C892C6E86F03FC5BAE72` |
| 构建时间 | 2026-12-08 19:30:48 |
| 构建结果 | `Finished release profile in 1m 35s` / `Built application at: …\fluxmindmap.exe`（TAURI_EXIT=0） |
| 调试端口 | 已从 `tauri.conf.json` 移除；启动 10 s 后 `Get-NetTCPConnection -LocalPort 9222 -State Listen` 计数 **0** |
| 启动自检 | 进程存活，窗口标题 `未命名 — FluxMindmap` |
| 前端产物 | `dist/assets/index-CpMBpEYs.js`（133.92 kB） |

最后一行值得单独强调：交付版与验收版的前端产物**同名同 hash**（`index-CpMBpEYs.js`），
即六项验收跑的就是现在这个 exe 里的同一份前端字节；两者差别只有 `additionalBrowserArgs`
这一个 Chromium 启动参数。