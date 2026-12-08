/**
 * 导出模块：SVG / PNG / Markdown。
 *
 * 内核 mind-elixir 6.0.3 没有任何导出 API（全 src 搜 exportSvg/exportPng/exportMarkdown
 * 零命中），所以三样全部自己实现。
 *
 * 关键约束：
 * - 导出必须自包含。不能只克隆 DOM，因为主题色是 `.map-container` 上的 inline CSS 变量，
 *   主题排版规则在外部样式表里。做法是把 `.map-container` 的 inline style 一起搬过去，
 *   并把 document.styleSheets 里的规则全部内联进一个 <style>。
 * - SVG 用 <foreignObject> 承载 HTML，Chromium/WebView2 支持，且不 taint canvas
 *   （前提是没有外部资源引用；图片一律以 data URL 内嵌）。
 */
import type { MindElixirData } from '../vendor/mind-elixir/src/index'

/** 导出画布四周留白，避免边缘节点/连线被裁掉。 */
const PADDING = 40

/** 单边像素上限，超过就自动降采样，防止 2x 导出大图时 canvas 分配失败。 */
const MAX_CANVAS_SIDE = 8192

export interface SvgExport {
  svg: string
  /** 内容区宽高（不含 PADDING）。 */
  width: number
  height: number
}

function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, ch => {
    switch (ch) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&apos;'
    }
  })
}

/**
 * 把页面上所有能读到的 CSS 规则拼成一段文本。
 * 跨源样式表读 cssRules 会抛 SecurityError，跳过即可（本项目不加载外部样式）。
 */
function collectCssText(): string {
  const chunks: string[] = []
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    if (!rules) continue
    for (const rule of Array.from(rules)) {
      const text = rule.cssText
      if (!text) continue
      // @charset 必须是文件首行，@import 会再去拉外部资源，两者都不要。
      if (text.startsWith('@charset') || text.startsWith('@import')) continue
      chunks.push(text)
    }
  }
  return chunks.join('\n')
}

function requireCanvas(): { container: HTMLElement; canvas: HTMLElement } {
  const container = document.querySelector<HTMLElement>('.map-container')
  const canvas = document.querySelector<HTMLElement>('.map-canvas')
  if (!container || !canvas) throw new Error('找不到导图画布（.map-container / .map-canvas）')
  return { container, canvas }
}

/**
 * 量内容区尺寸。
 * `.map-canvas` 是 width:fit-content，可能被父容器宽度压小，所以再和 `.me-nodes`
 * 以及 scrollWidth/scrollHeight 取最大，保证连线等绝对定位元素不被裁。
 */
function measureCanvas(canvas: HTMLElement): { width: number; height: number } {
  const nodes = canvas.querySelector<HTMLElement>('.me-nodes')
  const width = Math.max(canvas.offsetWidth, canvas.scrollWidth, nodes?.offsetWidth ?? 0, 1)
  const height = Math.max(canvas.offsetHeight, canvas.scrollHeight, nodes?.offsetHeight ?? 0, 1)
  return { width: Math.round(width), height: Math.round(height) }
}

/** 清掉只在交互时出现的浮层，导出物里不应带着它们。 */
function stripInteractiveLayers(root: HTMLElement) {
  const selectors = ['#input-box', '.linkcontroller', '.label-container', '.me-wrapper.dragging']
  for (const selector of selectors) {
    root.querySelectorAll(selector).forEach(el => el.remove())
  }
  root.querySelectorAll('.selected').forEach(el => el.classList.remove('selected'))
  // 拖拽框选用的 svg 覆盖层没有内容时也去掉，避免导出里出现一条空框。
  root.querySelectorAll('svg').forEach(svg => {
    if (svg.childElementCount === 0) svg.remove()
  })
}

/**
 * 构建自包含 SVG 文本。
 */
export function buildSvg(): SvgExport {
  const { container, canvas } = requireCanvas()
  const { width, height } = measureCanvas(canvas)

  const computed = getComputedStyle(container)
  const background = computed.backgroundColor || '#ffffff'
  // 主题色全部是 `.map-container` 上的 inline CSS 变量，必须原样带走。
  const inlineVars = container.getAttribute('style') ?? ''
  const cssText = collectCssText()

  const clone = canvas.cloneNode(true) as HTMLElement
  // 视口平移缩放不能进导出物：导出要的是整张图的原始坐标。
  clone.style.transform = 'none'
  clone.style.transformOrigin = '0 0'
  stripInteractiveLayers(clone)

  const svgWidth = width + PADDING * 2
  const svgHeight = height + PADDING * 2

  const xhtml = [
    `<div xmlns="http://www.w3.org/1999/xhtml" class="map-container" style="${escapeXml(
      inlineVars,
    )};width:${width}px;height:${height}px;overflow:visible;background-color:${background}">`,
    // CDATA 让 CSS 里的 > < & 等字符不会破坏 XML 解析。
    `<style><![CDATA[${cssText}]]></style>`,
    clone.outerHTML,
    '</div>',
  ].join('')

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"`,
    ` width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">`,
    `<rect x="0" y="0" width="${svgWidth}" height="${svgHeight}" fill="${background}"/>`,
    `<foreignObject x="${PADDING}" y="${PADDING}" width="${width}" height="${height}">`,
    xhtml,
    '</foreignObject>',
    '</svg>',
  ].join('')

  return { svg, width, height }
}

/**
 * SVG 文本 → PNG Blob。scale 默认 2（相当于 2x 高清图）。
 */
export async function svgToPngBlob(svg: string, scale = 2): Promise<Blob> {
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  const image = new Image()
  image.decoding = 'sync'

  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('SVG 渲染失败，可能含外部资源'))
    image.src = url
  })

  const naturalWidth = image.naturalWidth || image.width
  const naturalHeight = image.naturalHeight || image.height
  if (!naturalWidth || !naturalHeight) throw new Error('SVG 没有有效尺寸')

  const effectiveScale = Math.min(scale, MAX_CANVAS_SIDE / Math.max(naturalWidth, naturalHeight))
  const outputWidth = Math.max(1, Math.round(naturalWidth * effectiveScale))
  const outputHeight = Math.max(1, Math.round(naturalHeight * effectiveScale))

  const target = document.createElement('canvas')
  target.width = outputWidth
  target.height = outputHeight
  const ctx = target.getContext('2d')
  if (!ctx) throw new Error('无法创建 2D 画布')
  ctx.drawImage(image, 0, 0, outputWidth, outputHeight)

  return await new Promise<Blob>((resolve, reject) => {
    target.toBlob(blob => {
      if (blob) resolve(blob)
      else reject(new Error('PNG 编码失败'))
    }, 'image/png')
  })
}

/** Blob → 纯 base64（去掉 data URL 前缀）。 */
export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? '')
      const comma = result.indexOf(',')
      resolve(comma >= 0 ? result.slice(comma + 1) : '')
    }
    reader.onerror = () => reject(reader.error ?? new Error('读取二进制失败'))
    reader.readAsDataURL(blob)
  })
}

/** 文本 → base64（按 UTF-8 编码，中文不会乱码）。 */
export function textToBase64(text: string): Promise<string> {
  return blobToBase64(new Blob([text], { type: 'text/plain;charset=utf-8' }))
}

/** HTML 片段 → 纯文本。内核节点内容可能带 markdown 渲染出的标签。 */
function toPlainText(html: string): string {
  if (!/<[a-z][\s\S]*>/i.test(html)) return html.trim()
  const holder = document.createElement('div')
  holder.innerHTML = html
  return (holder.textContent ?? '').trim()
}

/**
 * 导图 → Markdown 大纲。
 * 根节点写 `# 标题`，其余层级用两空格缩进的 `-` 列表。
 * 注意：这里导出的是**全部数据**（含折叠起来的子树），Markdown 当大纲用更实用。
 */
export function buildMarkdown(data: MindElixirData): string {
  const lines: string[] = []

  const labelOf = (node: {
    topic?: string
    dangerouslySetInnerHTML?: string
    note?: string
  }): string => {
    if (node.dangerouslySetInnerHTML) return toPlainText(node.dangerouslySetInnerHTML)
    return (node.topic ?? '').trim() || '（空节点）'
  }

  const walk = (node: MindElixirData['nodeData'], depth: number) => {
    const label = labelOf(node)
    if (depth === 0) lines.push(`# ${label}`, '')
    else lines.push(`${'  '.repeat(depth - 1)}- ${label}`)
    const children = node.children ?? []
    for (const child of children) walk(child, depth + 1)
  }

  walk(data.nodeData, 0)
  return `${lines.join('\n')}\n`
}