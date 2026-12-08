import MindElixir from '../vendor/mind-elixir/src/index'
import type { MindElixirData } from '../vendor/mind-elixir/src/index'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open, save } from '@tauri-apps/plugin-dialog'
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
          { id: 'next-m2', topic: 'M2 文件读写：保存 / 打开 .json' },
          { id: 'next-m3', topic: 'M3 桌面能力：最近文件、自动保存' },
          { id: 'next-m4', topic: 'M4 导出：PNG / SVG / Markdown' },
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
})

// ---------------------------------------------------------------------------
// M2 桌面能力：文件读写 + 原生菜单 + 自动保存 + 最近文件
// ---------------------------------------------------------------------------

const AUTOSAVE_INTERVAL = 30_000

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
    filters: [{ name: 'FluxMindmap 导图', extensions: ['json'] }],
  })
  if (typeof selected === 'string') await doOpen(selected)
}

async function doSaveAs() {
  const target = await save({
    title: '另存为',
    defaultPath: appState.path ?? '未命名.json',
    filters: [{ name: 'FluxMindmap 导图', extensions: ['json'] }],
  })
  if (typeof target === 'string') await doSave(target)
}

async function doSaveCommand() {
  if (appState.path) await doSave(appState.path)
  else await doSaveAs()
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

map.init(initialData).then(err => {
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
  nodeCount: () => map.getData().nodeData ? 1 : 0,
}
