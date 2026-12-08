// 真机交互验收：连 WebView2 远程调试端口，用 CDP 的真实输入事件驱动页面。
// 覆盖 M1 三项：拖动、双击改字、折叠/展开。
//
// 用法: node cdp-actions.cjs
// 输出: stdout 为 JSON 行；进程退出码 0 = 全部步骤执行完。

const PORT = process.env.CDP_PORT || '9222'
const out = []
const log = (step, data) => {
  const line = { step, ...data }
  out.push(line)
  console.log(JSON.stringify(line))
}

async function findPage() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`)
  const list = await res.json()
  const page = list.find(t => t.type === 'page' && t.url && !t.url.startsWith('devtools://'))
  if (!page) throw new Error('no page target: ' + JSON.stringify(list.map(t => t.type + ':' + t.url)))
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

;(async () => {
  let client
  try {
    const page = await findPage()
    client = await connect(page.webSocketDebuggerUrl)

    const evalJs = async expression => {
      const r = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    const mouse = (type, x, y, extra = {}) =>
      client.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra })

    // ---------- 0. 基线 ----------
    const base = await evalJs(`(() => {
      const canvas = document.querySelector('.map-canvas');
      const root = document.querySelector('.me-root');
      const rb = root.getBoundingClientRect();
      return JSON.stringify({ transform: canvas.style.transform, rootText: root.innerText.trim(), rootRect: [rb.left, rb.top, rb.width, rb.height] });
    })()`)
    log('baseline', { data: JSON.parse(base) })

    // ---------- 1. 拖动平移 ----------
    const before = JSON.parse(base).transform
    await mouse('mousePressed', 200, 760, { clickCount: 1, buttons: 1 })
    for (let i = 1; i <= 6; i++) {
      await mouse('mouseMoved', 200 + i * 20, 760 + i * 10, { buttons: 1 })
      await sleep(30)
    }
    await mouse('mouseReleased', 320, 820, { clickCount: 1, buttons: 0 })
    await sleep(400)
    const after = await evalJs(`document.querySelector('.map-canvas').style.transform`)
    log('drag', { before, after, changed: before !== after })

    // ---------- 2. 双击改字 ----------
    const rootRect = JSON.parse(base).rootRect
    const tx = rootRect[0] + rootRect[2] / 2
    const ty = rootRect[1] + rootRect[3] / 2
    await mouse('mousePressed', tx, ty, { clickCount: 1, buttons: 1 })
    await mouse('mouseReleased', tx, ty, { clickCount: 1, buttons: 0 })
    await sleep(80)
    await mouse('mousePressed', tx, ty, { clickCount: 2, buttons: 1 })
    await mouse('mouseReleased', tx, ty, { clickCount: 2, buttons: 0 })
    await sleep(500)
    const editorInfo = await evalJs(`(() => {
      const ae = document.activeElement;
      const ed = document.querySelector('.me-tpc-edit, .me-editor, [contenteditable="true"], textarea, input');
      return JSON.stringify({
        active: ae ? ae.tagName + '.' + ae.className : null,
        editor: ed ? ed.tagName + '.' + ed.className + '|' + (ed.isContentEditable ? 'editable' : '') + '|' + (ed.value !== undefined ? ed.value : ed.textContent) : null,
        rootText: document.querySelector('.me-root').innerText.trim()
      });
    })()`)
    log('dblclick-editor', { data: JSON.parse(editorInfo) })

    // 改字并回车提交
    await client.send('Input.insertText', { text: 'FluxMindmap v0.1' })
    await sleep(200)
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' })
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
    await sleep(600)
    const afterEdit = await evalJs(`(() => {
      const root = document.querySelector('.me-root');
      const data = window.__map ? JSON.stringify(window.__map.nodeData) : null;
      return JSON.stringify({ rootText: root.innerText.trim(), dataTopic: data ? JSON.parse(data).topic : null });
    })()`)
    log('edit-commit', { data: JSON.parse(afterEdit) })

    // ---------- 3. 折叠 / 展开 ----------
    const epdInfo = await evalJs(`(() => {
      const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
      if (!tpc) return JSON.stringify({ found: false });
      const wrapper = tpc.closest('.me-wrapper');
      const epd = wrapper && wrapper.querySelector('.me-epd');
      if (!epd) return JSON.stringify({ found: false, why: 'no-epd' });
      const b = epd.getBoundingClientRect();
      const kids = wrapper.children.length;
      return JSON.stringify({ found: true, rect: [b.left, b.top, b.width, b.height], expanded: epd.className, kids });
    })()`)
    const epd = JSON.parse(epdInfo)
    log('expander-found', { data: epd })
    if (epd.found) {
      const ex = epd.rect[0] + epd.rect[2] / 2
      const ey = epd.rect[1] + epd.rect[3] / 2
      await mouse('mousePressed', ex, ey, { clickCount: 1, buttons: 1 })
      await mouse('mouseReleased', ex, ey, { clickCount: 1, buttons: 0 })
      await sleep(600)
      const collapsed = await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        const wrapper = tpc.closest('.me-wrapper');
        const epd = wrapper.querySelector('.me-epd');
        return JSON.stringify({ cls: epd.className, wrapperChildren: wrapper.children.length, grandVisible: getComputedStyle(wrapper.children[1] || wrapper).display });
      })()`)
      log('collapse', { data: JSON.parse(collapsed) })

      // 再点一次展开
      const ex2 = JSON.parse(collapsed).cls
      const rect2 = await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        const epd = tpc.closest('.me-wrapper').querySelector('.me-epd');
        const b = epd.getBoundingClientRect();
        return JSON.stringify([b.left, b.top, b.width, b.height]);
      })()`)
      const r2 = JSON.parse(rect2)
      await mouse('mousePressed', r2[0] + r2[2] / 2, r2[1] + r2[3] / 2, { clickCount: 1, buttons: 1 })
      await mouse('mouseReleased', r2[0] + r2[2] / 2, r2[1] + r2[3] / 2, { clickCount: 1, buttons: 0 })
      await sleep(600)
      const expanded = await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        const wrapper = tpc.closest('.me-wrapper');
        const epd = wrapper.querySelector('.me-epd');
        return JSON.stringify({ cls: epd.className, wrapperChildren: wrapper.children.length });
      })()`)
      log('expand', { data: JSON.parse(expanded), note: ex2 })
    }

    log('done', { ok: true })
    process.exit(0)
  } catch (e) {
    log('error', { message: e.message })
    process.exit(2)
  } finally {
    if (client) client.close()
  }
})()
