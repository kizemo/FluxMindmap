import MindElixir from '../vendor/mind-elixir/src/index'
import type { MindElixirData } from '../vendor/mind-elixir/src/index'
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

map.init(initialData).then(err => {
  if (err) {
    console.error('MindElixir init failed', err)
    return
  }
  // 内核要等字体加载完才排版并居中，这里再兜底居中一次，
  // 保证根节点落在窗口正中（详见 docs/m1-acceptance.md）。
  map.toCenter()
})

// 桌面应用里不需要 WebView 自带的右键菜单，交给内核自己的菜单。
window.addEventListener('contextmenu', e => e.preventDefault())
