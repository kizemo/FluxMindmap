import MindElixir from '../vendor/mind-elixir/src/index'
import type { MindElixirData } from '../vendor/mind-elixir/src/index'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open, save } from '@tauri-apps/plugin-dialog'
import { blobToBase64, buildMarkdown, buildSvg, svgToPngBlob, textToBase64 } from './export'
import './style.css'

const initialData: MindElixirData = {
  nodeData: {
    id: 'root',
    topic: 'FluxMindmap',
    children: [
      {
        id: 'check',
        topic: 'M1 验收 · 四件事',
        children: [
          { id: 'check-open', topic: '双击图标能打开' },
          { id: 'check-drag', topic: '按住空白处拖动可平移' },
          { id: 'check-edit', topic: '双击节点改文字，回车确认' },
          { id: 'check-fold', topic: '点节点旁圆点折叠 / 展开' },
        ],
      },
      {
        id: 'keys',
        topic: '常用快捷键',
        children: [
          { id: 'key-tab', topic: 'Tab：加子节点' },
          { id: 'key-enter', topic: 'Enter：加同级节点' },
          { id: 'key-del', topic: 'Delete：删节点' },
          { id: 'key-undo', topic: 'Ctrl+Z / Ctrl+Shift+Z：撤销、重做' },
          { id: 'key-zoom', topic: 'Ctrl + 滚轮：缩放' },
        ],
      },
      {
        id: 'next',
        topic: '后续计划',
        children: [
          { id: 'next-m2', topic: 'M2 文件读写：保存 / 打开 / 自动保存' },
          { id: 'next-m3', topic: 'M3 导出：PNG / SVG / Markdown' },
          { id: 'next-m4', topic: 'M4 文件关联：双击 .fmm 直接打开' },
        ],
      },
      {
        id: 'about',
        topic: 'v0.1.0 · 内核 mind-elixir 6.0.3',
      },
    ],
  },
}

const map = new MindElixir({
  el: '#map',
  direction: MindElixir.SIDE,
  editable: true,
  contextMenu: true,
  toolBar: true,
  keypress: true,
  allowUndo: true,
  // 必须保持 false：设 true 会跳过 initMouseEvent，画布就拖不动、滚轮也不缩放了。
  overflowHidden: false,
  // 2 = 右键画框选、左键拖动。内核默认（0）把左键判给框选，
  // 桌面端最自然的「按住空白处拖动」反而平移不了画布。
  mouseSelectionButton: 2,
  theme: MindElixir.THEME,
  alignment: 'root',
  scaleSensitivity: 0.2,
  newTopicName: '新节点',
  // 内核只在剪贴板不是它自己的节点 JSON 时才把 paste 交出来，
  // 正好用来接「粘贴一张图片」这种桌面场景。
  pasteHandler: (event: ClipboardEvent) => {
    void handlePasteImage(event)
  },
})

// ---------------------------------------------------------------------------
// M2 桌面能力：文件读写 + 原生菜单 + 自动保存 + 最近文件
// ---------------------------------------------------------------------------

const AUTOSAVE_INTERVAL = 30_000

/** 图表文件对话框的过滤器。`.fmm` 是本应用自己的格式，内容仍是 JSON。 */
const MAP_FILTERS = [
  { name: 'FluxMindmap 导图', extensions: ['fmm'] },
  { name: 'JSON 导图', extensions: ['json'] },
  { name: '所有支持的导图', extensions: ['fmm', 'json', 'mind'] },
]

/** 拖入图片时允许的扩展名 → MIME。 */
const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  bmp: 'image/bmp',
}

/** 节点内图片的最大边长（像素），超过就等比缩小。 */
const IMAGE_MAX_SIDE = 240

type ExportKind = 'png' | 'svg' | 'md'

interface AppState {
  path: string | null
  dirty: boolean
  menuReady: boolean
  recent: string[]
}

const appState: AppState = { path: null, dirty: false, menuReady: false, recent: [] }

function fileNameOf(p: string | null): string {
  if (!p) return '未命名'
  const parts = p.split(/[\\/]/)
  return parts[parts.length - 1] || p
}

function extensionOf(p: string): string {
  const lower = p.toLowerCase()
  const dot = lower.lastIndexOf('.')
  return dot >= 0 ? lower.slice(dot + 1) : ''
}

function toast(message: string, isError = false) {
  const el = document.createElement('div')
  el.className = isError ? 'fm-toast fm-toast-error' : 'fm-toast'
  el.textContent = message
  document.body.appendChild(el)
  window.setTimeout(() => el.remove(), 4000)
}

async function refreshTitle() {
  const mark = appState.dirty ? '● ' : ''
  const title = `${mark}${fileNameOf(appState.path)} — FluxMindmap`
  document.title = title
  try {
    await getCurrentWindow().setTitle(title)
  } catch (e) {
    console.error('setTitle failed', e)
  }
}

function serialize(): string {
  return JSON.stringify(map.getData(), null, 2)
}

function countNodes(node: MindElixirData['nodeData'] | undefined): number {
  if (!node) return 0
  const children = node.children ?? []
  return 1 + children.reduce((sum, child) => sum + countNodes(child), 0)
}

async function writeFile(path: string, content: string) {
  await invoke('write_text_file', { path, content })
}

async function doSave(path: string, silent = false): Promise<boolean> {
  try {
    await writeFile(path, serialize())
    appState.path = path
    appState.dirty = false
    appState.recent = await invoke<string[]>('push_recent', { path })
    renderRecent()
    await refreshTitle()
    if (!silent) toast(`已保存：${fileNameOf(path)}`)
    return true
  } catch (e) {
    console.error('save failed', e)
    toast(`保存失败：${e}`, true)
    return false
  }
}

async function doOpen(path: string): Promise<boolean> {
  try {
    const content = await invoke<string>('read_text_file', { path })
    const data = JSON.parse(content) as MindElixirData
    if (!data || !data.nodeData) throw new Error('文件里没有 nodeData，不是有效的导图')
    // refresh(data) 是内核的「整文档替换」入口：清选中、退焦模式、重建全部节点与连线。
    map.refresh(data)
    map.toCenter()
    appState.path = path
    appState.dirty = false
    appState.recent = await invoke<string[]>('push_recent', { path })
    renderRecent()
    await refreshTitle()
    toast(`已打开：${fileNameOf(path)}`)
    return true
  } catch (e) {
    console.error('open failed', e)
    toast(`打开失败：${e}`, true)
    return false
  }
}

function doNew() {
  map.refresh(MindElixir.new('新导图'))
  appState.path = null
  appState.dirty = true
  void refreshTitle()
  toast('已新建导图（尚未保存）')
}

async function doOpenDialog() {
  const selected = await open({
    multiple: false,
    title: '打开导图',
    filters: MAP_FILTERS,
  })
  if (typeof selected === 'string') await doOpen(selected)
}

async function doSaveAs() {
  const target = await save({
    title: '另存为',
    defaultPath: appState.path ?? '未命名.fmm',
    filters: MAP_FILTERS,
  })
  if (typeof target === 'string') await doSave(target)
}

async function doSaveCommand() {
  if (appState.path) await doSave(appState.path)
  else await doSaveAs()
}

// ---------------------------------------------------------------------------
// M3 导出：PNG / SVG / Markdown
// ---------------------------------------------------------------------------

async function exportToPath(kind: ExportKind, target: string): Promise<boolean> {
  try {
    if (kind === 'md') {
      await invoke('write_text_file', { path: target, content: buildMarkdown(map.getData()) })
    } else {
      const { svg } = buildSvg()
      if (kind === 'svg') {
        await invoke('write_binary_file', { path: target, dataBase64: await textToBase64(svg) })
      } else {
        const blob = await svgToPngBlob(svg, 2)
        await invoke('write_binary_file', { path: target, dataBase64: await blobToBase64(blob) })
      }
    }
    toast(`已导出：${fileNameOf(target)}`)
    return true
  } catch (e) {
    console.error('export failed', e)
    toast(`导出失败：${e}`, true)
    return false
  }
}

async function doExport(kind: ExportKind) {
  const extension = kind === 'md' ? 'md' : kind
  const label = kind === 'md' ? 'Markdown' : kind.toUpperCase()
  const stem = appState.path ? appState.path.replace(/\.[^./\\]+$/, '') : '未命名'
  const target = await save({
    title: `导出为 ${label}`,
    defaultPath: `${stem}.${extension}`,
    filters: [{ name: label, extensions: [extension] }],
  })
  if (typeof target !== 'string') return
  await exportToPath(kind, target)
}

// ---------------------------------------------------------------------------
// M3 图片：粘贴 / 拖入
// ---------------------------------------------------------------------------

function loadImageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const probe = new Image()
    probe.onload = () => resolve({ width: probe.naturalWidth, height: probe.naturalHeight })
    probe.onerror = () => reject(new Error('图片解码失败'))
    probe.src = url
  })
}

/**
 * 把一张图片挂到当前选中节点上。
 * 内核的 reshapeNode 是唯一的内容更新入口：它重写节点 DOM 并触发 operation（自动标脏）。
 * 图片换成固定尺寸后节点宽度变了，所以再 layout() 重排一次，否则相邻分支会重叠。
 */
/**
 * 取节点真正的 Topic 元素。
 * reshapeNode 要的是带 `nodeObj` 引用的 `.me-tpc`，而 DOM 骨架是
 * `.me-wrapper > .me-parent > .me-tpc`——直接按 `[data-nodeid]` 取到的是外层容器，
 * 它的 `nodeObj` 是 undefined，`reshapeNode` 里 `deepClone(undefined)` 会抛错。
 * 所以先走内核自己的 findEle（折叠时会抛，退回 DOM 查询再取 `.me-tpc`）。
 */
function resolveTopicElement(id: string): HTMLElement | null {
  const mei = map as unknown as { findEle?: (id: string) => HTMLElement | undefined }
  if (typeof mei.findEle === 'function') {
    try {
      const el = mei.findEle(id)
      if (el) return el
    } catch {
      /* 节点被折叠时 findEle 会抛，退到 DOM 查询 */
    }
  }
  const host = document.getElementById('map')
  const hit = host?.querySelector<HTMLElement>(`[data-nodeid="me${id}"]`)
  if (!hit) return null
  return hit.classList.contains('me-tpc') ? hit : hit.querySelector<HTMLElement>('.me-tpc')
}

async function insertImageAtCurrentNode(dataUrl: string): Promise<boolean> {
  const current = map.currentNode as unknown as
    | (HTMLElement & { nodeObj?: { id?: string } })
    | null
  if (!current) {
    toast('先点选一个节点，再插入图片', true)
    return false
  }

  const diag: Record<string, unknown> = {
    elementId: current.id ?? null,
    nodeObjId: current.nodeObj?.id ?? null,
  }
  ;(window as unknown as { __fmImageDiag: unknown }).__fmImageDiag = diag

  // currentNode 本身就是带 nodeObj 的 Topic 元素，直接拿来用，不要再按 id 反查：
  // 元素的 .id 是空串，真正的节点 id 在 nodeObj.id 上。
  const tpc: HTMLElement | null = current.nodeObj
    ? current
    : resolveTopicElement(current.nodeObj?.id ?? '')
  const hasNodeObj = !!(tpc as unknown as { nodeObj?: unknown } | null)?.nodeObj
  diag.tpcFound = !!tpc
  diag.tpcClass = tpc?.className ?? null
  diag.hasNodeObj = hasNodeObj
  if (!tpc || !hasNodeObj) {
    diag.fail = 'tpc 不是 Topic 元素（缺 nodeObj）'
    toast('当前节点的画布元素不在（可能已被折叠）', true)
    return false
  }

  try {
    const { width, height } = await loadImageSize(dataUrl)
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(width, height))
    const image = {
      url: dataUrl,
      width: Math.max(24, Math.round(width * scale)),
      height: Math.max(24, Math.round(height * scale)),
      fit: 'contain' as const,
    }
    diag.image = { width: image.width, height: image.height }
    // reshapeNode 挂在原型上（methods.ts 的 Object.assign 混入），类型声明是 declare 字段。
    const patched = map as unknown as {
      reshapeNode: (el: HTMLElement, data: { image: typeof image }) => Promise<void>
    }
    diag.reshapeNodeType = typeof patched.reshapeNode
    await patched.reshapeNode(tpc, { image })
    diag.reshape = 'ok'
    map.layout()
    diag.layout = 'ok'
    map.linkDiv()
    diag.linkDiv = 'ok'
    return true
  } catch (e) {
    diag.fail = String(e)
    diag.stack = e instanceof Error ? e.stack : undefined
    console.error('insert image failed', e)
    toast(`插入图片失败：${e}`, true)
    return false
  }
}

async function handlePasteImage(event: ClipboardEvent) {
  const items = event.clipboardData?.items
  if (!items) return
  for (const item of Array.from(items)) {
    if (!item.type.startsWith('image/')) continue
    const file = item.getAsFile()
    if (!file) continue
    event.preventDefault()
    const dataUrl = `data:${file.type};base64,${await blobToBase64(file)}`
    if (await insertImageAtCurrentNode(dataUrl)) toast('已粘贴图片')
    return
  }
}

async function handleDroppedPaths(paths: string[]) {
  for (const path of paths) {
    const ext = extensionOf(path)

    if (ext in IMAGE_MIME) {
      try {
        const base64 = await invoke<string>('read_binary_base64', { path })
        const dataUrl = `data:${IMAGE_MIME[ext]};base64,${base64}`
        if (await insertImageAtCurrentNode(dataUrl)) toast(`已插入图片：${fileNameOf(path)}`)
      } catch (e) {
        console.error('drop image failed', e)
        toast(`插入图片失败：${e}`, true)
      }
      continue
    }

    if (ext === 'fmm' || ext === 'json' || ext === 'mind') {
      await doOpen(path)
      continue
    }

    toast(`不支持的文件类型：${ext || '无扩展名'}`, true)
  }
}

// ---- 最近文件面板 ---------------------------------------------------------

function ensureRecentPanel(): HTMLElement {
  let panel = document.getElementById('fm-recent')
  if (!panel) {
    panel = document.createElement('div')
    panel.id = 'fm-recent'
    document.body.appendChild(panel)
  }
  return panel
}

function renderRecent() {
  const panel = ensureRecentPanel()
  panel.innerHTML = ''
  const title = document.createElement('div')
  title.className = 'fm-recent-title'
  title.textContent = '最近文件'
  panel.appendChild(title)
  if (appState.recent.length === 0) {
    const empty = document.createElement('div')
    empty.className = 'fm-recent-empty'
    empty.textContent = '（还没有打开过文件）'
    panel.appendChild(empty)
    return
  }
  appState.recent.forEach(path => {
    const item = document.createElement('button')
    item.type = 'button'
    item.className = 'fm-recent-item'
    item.textContent = fileNameOf(path)
    item.title = path
    item.addEventListener('click', () => {
      void doOpen(path)
    })
    panel.appendChild(item)
  })
}

function toggleRecentPanel() {
  const panel = ensureRecentPanel()
  panel.classList.toggle('fm-recent-open')
}

// ---- 启动 -----------------------------------------------------------------

map.init(initialData).then(async err => {
  if (err) {
    console.error('MindElixir init failed', err)
    return
  }
  // 内核要等字体加载完才排版并居中，这里再兜底居中一次，
  // 保证根节点落在窗口正中（详见 docs/m1-acceptance.md）。
  map.toCenter()

  // 任何数据变更都标脏；整文档替换（refresh）会把脏标记清掉。
  map.bus.addListener('operation', () => {
    appState.dirty = true
    void refreshTitle()
  })
  map.bus.addListener('refresh', () => {
    appState.dirty = false
    void refreshTitle()
  })

  // 文件关联：双击 .fmm 由安装器拉起本程序时，路径在 argv 里，Rust 侧先存后取。
  try {
    const startupFile = await invoke<string | null>('take_startup_file')
    if (startupFile) await doOpen(startupFile)
  } catch (e) {
    console.error('take_startup_file failed', e)
  }
})

// 桌面应用里不需要 WebView 自带的右键菜单，交给内核自己的菜单。
window.addEventListener('contextmenu', e => e.preventDefault())

// 原生菜单点击 → 前端动作。菜单由 Rust 侧构建并挂到窗口上。
listen<string>('fm-menu', event => {
  switch (event.payload) {
    case 'new':
      doNew()
      break
    case 'open':
      void doOpenDialog()
      break
    case 'save':
      void doSaveCommand()
      break
    case 'save-as':
      void doSaveAs()
      break
    case 'export-png':
      void doExport('png')
      break
    case 'export-svg':
      void doExport('svg')
      break
    case 'export-md':
      void doExport('md')
      break
    case 'recent':
      toggleRecentPanel()
      break
    case 'about':
      toast('FluxMindmap v0.1.0 · 内核 mind-elixir 6.0.3')
      break
    default:
      console.warn('unknown menu action', event.payload)
  }
})

// 原生菜单的加速键在 WebView2 里收不到：键盘焦点始终在 WebView2 子窗口上，
// 父窗口的菜单拿不到 WM_KEYDOWN（实测 SendKeys 发 Ctrl+N 无反应）。
// 所以快捷键在前端再接一遍，保证「按 Ctrl+S 能存盘」这种桌面基本功成立。
window.addEventListener('keydown', e => {
  if (!e.ctrlKey && !e.metaKey) return
  if (e.altKey) return
  const key = e.key.toLowerCase()
  if (key === 'n') {
    e.preventDefault()
    doNew()
  } else if (key === 'o') {
    e.preventDefault()
    void doOpenDialog()
  } else if (key === 's') {
    e.preventDefault()
    if (e.shiftKey) void doSaveAs()
    else void doSaveCommand()
  }
})

// 拖文件进窗口：图片插到当前节点，导图文件直接打开。
void getCurrentWebview().onDragDropEvent(event => {
  if (event.payload.type !== 'drop') return
  void handleDroppedPaths(event.payload.paths)
})

// 自动保存：脏了就按间隔静默写回当前文件（没有文件路径时不落盘）。
window.setInterval(() => {
  if (appState.dirty && appState.path) void doSave(appState.path, true)
}, AUTOSAVE_INTERVAL)

void (async () => {
  try {
    appState.recent = await invoke<string[]>('read_recent')
  } catch (e) {
    console.error('read_recent failed', e)
  }
  renderRecent()
  await refreshTitle()
})()

// 供自动化验收脚本调用的测试钩子（CDP 驱动真机时用）。
;(window as unknown as Record<string, unknown>).__fm = {
  getData: () => map.getData(),
  saveTo: (path: string) => doSave(path, true),
  openFrom: (path: string) => doOpen(path),
  state: () => ({ ...appState }),
  nodeCount: () => countNodes(map.getData().nodeData),
  exportTo: (kind: ExportKind, path: string) => exportToPath(kind, path),
  insertImage: (dataUrl: string) => insertImageAtCurrentNode(dataUrl),
  markdown: () => buildMarkdown(map.getData()),
  svgLength: () => buildSvg().svg.length,
}