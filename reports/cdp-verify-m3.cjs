// M3 验收取证：连 WebView2 调试端口，用 CDP 驱动真实桌面应用，逐条判定 M3 能力。
//
//   1. 导出 SVG     ：调 exportTo('svg', p)，磁盘出现自包含 SVG（含 foreignObject + 内联 style）
//   2. 导出 PNG     ：调 exportTo('png', p)，磁盘出现真 PNG（魔数 + IHDR 尺寸）
//   3. 导出 Markdown：调 exportTo('md', p)，首行 # 根标题、含 - 列表项、行数不少于节点数
//   4. SVG 自包含   ：SVG 文本无 file:// / http(s) 外部图片引用（否则 canvas 会被污染）
//   5. 导出不改图   ：三次导出后 getData() 与导出前逐字节一致（克隆 DOM 不得改动真图）
//   6. 插入图片     ：选一个节点插 1x1 PNG，节点数不变且该节点带 data:image 的 image 字段
//
// 注意：getData().nodeData 是 Record<string, NodeObj>，不是数组（内核 toData 结构）。
//
// 用法: node cdp-verify-m3.cjs
// 退出码 0 = 全部通过；1 = 有项目未通过；2 = 致命错误。

const PORT = process.env.CDP_PORT || '9222'
const fs = require('fs')
const path = require('path')

const REPORTS = 'F:/soft/00selfmade/FluxMindmap/reports'
const F_SVG = path.join(REPORTS, 'tmp-m3-export.svg')
const F_PNG = path.join(REPORTS, 'tmp-m3-export.png')
const F_MD = path.join(REPORTS, 'tmp-m3-export.md')

const PNG_1X1 =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='

const results = []
const say = (name, pass, detail) => {
  results.push({ name, pass, detail })
  console.log(JSON.stringify({ item: name, pass, detail }))
}

async function findPage() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`)
  const list = await res.json()
  const page = list.find(t => t.type === 'page' && t.url && !t.url.startsWith('devtools://'))
  if (!page) throw new Error('no page target')
  return page
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let id = 0
    const pending = new Map()
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data)
      if (msg.id && pending.has(msg.id)) {
        const { resolve: ok, reject: bad } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) bad(new Error(JSON.stringify(msg.error)))
        else ok(msg.result)
      }
    }
    ws.onerror = e => reject(new Error('ws error: ' + (e.message || 'unknown')))
    ws.onopen = () =>
      resolve({
        send(method, params) {
          const mid = ++id
          return new Promise((ok, bad) => {
            pending.set(mid, { resolve: ok, reject: bad })
            ws.send(JSON.stringify({ id: mid, method, params: params || {} }))
          })
        },
        close: () => ws.close(),
      })
    ws.onclose = () => reject(new Error('ws closed early'))
  })
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

function pngSize(file) {
  const buf = fs.readFileSync(file)
  if (buf.length < 24) return null
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) return null
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20), bytes: buf.length }
}

async function main() {
  for (const f of [F_SVG, F_PNG, F_MD]) {
    if (fs.existsSync(f)) fs.unlinkSync(f)
  }

  const page = await findPage()
  const client = await connect(page.webSocketDebuggerUrl)
  await client.send('Runtime.enable')

  const evalJs = async expr => {
    const r = await client.send('Runtime.evaluate', {
      expression: expr,
      returnByValue: true,
      awaitPromise: true,
      userGesture: true,
    })
    if (r.exceptionDetails) {
      const d = r.exceptionDetails
      throw new Error('page error: ' + (d.exception && d.exception.description ? d.exception.description : d.text))
    }
    return r.result.value
  }

  const preStructure = await evalJs('JSON.stringify(__fm.getData())')
  const preNodes = await evalJs('__fm.nodeCount()')
  const preDirty = await evalJs('__fm.state().dirty === true')

  // ---- 1. 导出 SVG -----------------------------------------------------------
  const svgOk = await evalJs(`__fm.exportTo('svg', ${JSON.stringify(F_SVG)})`)
  await sleep(400)
  const svgText = fs.existsSync(F_SVG) ? fs.readFileSync(F_SVG, 'utf8') : ''
  say(
    'export-svg',
    svgOk === true &&
      svgText.length > 8000 &&
      svgText.includes('<svg') &&
      svgText.includes('<foreignObject') &&
      svgText.includes('<style'),
    { returned: svgOk, bytes: svgText.length, foreignObject: svgText.includes('<foreignObject'), style: svgText.includes('<style') }
  )

  // ---- 2. 导出 PNG -----------------------------------------------------------
  const pngOk = await evalJs(`__fm.exportTo('png', ${JSON.stringify(F_PNG)})`)
  await sleep(900)
  const dim = fs.existsSync(F_PNG) ? pngSize(F_PNG) : null
  say('export-png', pngOk === true && !!dim && dim.width >= 1600 && dim.height >= 1000, {
    returned: pngOk,
    ...(dim || { reason: 'file missing or not a PNG' }),
  })

  // ---- 3. 导出 Markdown ------------------------------------------------------
  const mdOk = await evalJs(`__fm.exportTo('md', ${JSON.stringify(F_MD)})`)
  await sleep(400)
  const mdText = fs.existsSync(F_MD) ? fs.readFileSync(F_MD, 'utf8') : ''
  const mdLines = mdText.split(/\r?\n/).filter(l => l.trim().length > 0)
  const mdBullets = mdLines.filter(l => /^\s*- /.test(l)).length
  say(
    'export-md',
    mdOk === true && mdLines.length > 0 && /^# /.test(mdLines[0]) && mdBullets >= preNodes - 1,
    { returned: mdOk, bytes: mdText.length, lines: mdLines.length, bullets: mdBullets, expectedAtLeast: preNodes - 1, first: mdLines[0] || '' }
  )

  // ---- 4. SVG 自包含（外部图片引用会污染 canvas，导出 PNG 就会挂）-------------
  const externalRefs = []
  if (/file:\/\//.test(svgText)) externalRefs.push('file://')
  if (/(?:href|src)\s*=\s*["']https?:/i.test(svgText)) externalRefs.push('http(s) href')
  if (/url\(\s*["']?https?:/i.test(svgText)) externalRefs.push('url(http)')
  say('svg-self-contained', svgText.length > 0 && externalRefs.length === 0, { externalRefs })

  // ---- 5. 导出不改图 ---------------------------------------------------------
  // buildSvg 是克隆 .map-canvas 再脱交互层，一旦误改原 DOM，用户的图就被污染了。
  const postStructure = await evalJs('JSON.stringify(__fm.getData())')
  const postNodes = await evalJs('__fm.nodeCount()')
  say('export-no-mutation', preStructure === postStructure && postNodes === preNodes, {
    nodes: postNodes,
    bytesBefore: preStructure.length,
    bytesAfter: postStructure.length,
    identical: preStructure === postStructure,
    dirtyBefore: preDirty,
    dirtyAfter: await evalJs('__fm.state().dirty === true'),
  })

  // ---- 6. 插入图片 -----------------------------------------------------------
  // 先真实点选一个节点（内核靠 pointerdown 设 currentNode），再插图。
  // 最近文件面板是浮层，可能盖在节点上把点击吃掉；验收时先收起来。
  await evalJs(`(() => { const p = document.getElementById('fm-recent'); if (p) p.style.display = 'none'; return true })()`)
  const rect = await evalJs(`(() => {
    const el = document.querySelector('#map [data-nodeid]')
    if (!el) return null
    const r = el.getBoundingClientRect()
    const cx = r.x + r.width / 2
    const cy = r.y + r.height / 2
    const hit = document.elementFromPoint(cx, cy)
    return { x: cx, y: cy, id: el.getAttribute('data-nodeid'), hit: hit ? (hit.className || hit.tagName) : null, inNode: !!(hit && el.contains(hit)) }
  })()`)
  let imgOk = false
  let imgDetail = { reason: 'no node element' }
  if (rect) {
    await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: rect.x, y: rect.y, button: 'left', clickCount: 1 })
    await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: rect.x, y: rect.y, button: 'left', clickCount: 1 })
    await sleep(250)
    const returned = await evalJs(`__fm.insertImage(${JSON.stringify(PNG_1X1)})`)
    await sleep(500)
    // 内核的 `data.nodeData` 是「根节点 NodeObj」（fillParent 按 children 递归打 parent），
    // 不是 id→节点的扁平表。早先写 Object.values(data.nodeData) 枚举到的是根节点自己的
    // 属性（id/topic/children/…），永远不含 image，恒判 0 —— 那是判据的错，不是产品的错。
    // 必须自己按 children 递归收集。
    const nodesJson = await evalJs(`(() => {
      const out = []
      const walk = n => {
        if (!n || typeof n !== 'object') return
        out.push({
          id: n.id,
          topic: n.topic,
          image: n.image ? { url: n.image.url, width: n.image.width, height: n.image.height } : null,
        })
        const kids = Array.isArray(n.children) ? n.children : []
        kids.forEach(walk)
      }
      walk(__fm.getData().nodeData)
      return JSON.stringify(out)
    })()`)
    const nodes = JSON.parse(nodesJson)
    const withImage = nodes.filter(n => n && n.image && typeof n.image.url === 'string')
    const nodesAfter = await evalJs('__fm.nodeCount()')
    const shapeOk = withImage.length === 1 && withImage[0].image.url.startsWith('data:image/png;base64,')
    imgOk = returned === true && shapeOk && nodesAfter === preNodes
    imgDetail = {
      returned,
      clickedOn: rect.id,
      hitTest: { on: rect.hit, insideNode: rect.inNode },
      imageNodes: withImage.length,
      imageTopic: withImage.length ? withImage[0].topic : null,
      urlPrefix: withImage.length ? withImage[0].image.url.slice(0, 24) : null,
      size: withImage.length ? [withImage[0].image.width, withImage[0].image.height] : null,
      nodesBefore: preNodes,
      nodesAfter,
    }
  }
  say('insert-image', imgOk, imgDetail)

  client.close()

  const failed = results.filter(r => !r.pass)
  const summary = { summary: true, total: results.length, failed: failed.length }
  console.log(JSON.stringify(summary))
  fs.appendFileSync(
    path.join(REPORTS, 'm3-verify.jsonl'),
    results.map(r => JSON.stringify(r)).join('\n') + '\n' + JSON.stringify(summary) + '\n'
  )
  process.exit(failed.length === 0 ? 0 : 1)
}

main().catch(e => {
  console.error(JSON.stringify({ fatal: String(e && e.message ? e.message : e) }))
  process.exit(2)
})