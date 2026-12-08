// 真机诊断：连 WebView2 调试端口，采集异常、控制台输出，并逐项探测
// 拖动 / 双击改字 / 折叠 的真实行为与 DOM 状态。
//
// 用法: node cdp-diag.cjs
// 输出: stdout 每行一个 JSON；退出码 0 = 跑完。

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
  if (!page) throw new Error('no page target')
  return page
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    let id = 0
    const pending = new Map()
    const events = []
    ws.onmessage = ev => {
      const msg = JSON.parse(ev.data)
      if (msg.id && pending.has(msg.id)) {
        const { resolve: ok, reject: bad } = pending.get(msg.id)
        pending.delete(msg.id)
        if (msg.error) bad(new Error(JSON.stringify(msg.error)))
        else ok(msg.result)
      } else if (msg.method) {
        events.push(msg)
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
        events,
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
    await client.send('Runtime.enable')
    await client.send('Log.enable')

    const evalJs = async expression => {
      const r = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    const mouse = (type, x, y, extra = {}) =>
      client.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', ...extra })

    const STATE = `(() => {
      const canvas = document.querySelector('.map-canvas');
      const cont = document.querySelector('.map-container');
      const cRect = cont.getBoundingClientRect();
      return JSON.stringify({
        inner: [innerWidth, innerHeight],
        contOff: [cont.offsetWidth, cont.offsetHeight],
        contRect: [+cRect.left.toFixed(1), +cRect.top.toFixed(1), +cRect.width.toFixed(1), +cRect.height.toFixed(1)],
        transform: canvas.style.transform,
        origin: canvas.style.transformOrigin,
        scale: window.__map ? window.__map.scaleVal : null,
        ptState: window.__map ? window.__map.ptState : null,
        panMoved: window.__map && window.__map.panHelper ? window.__map.panHelper.moved : null,
        selBtn: window.__map ? window.__map.mouseSelectionButton : null,
        editable: window.__map ? window.__map.editable : null,
      });
    })()`

    log('state0', { data: JSON.parse(await evalJs(STATE)) })

    // ---------- A. 空白处左键拖动 ----------
    const blank = await evalJs(`(() => {
      const p = document.elementFromPoint(200, 760);
      return JSON.stringify(p ? p.tagName + '.' + p.className : null);
    })()`)
    log('blank-target', { data: JSON.parse(blank) })

    await mouse('mousePressed', 200, 760, { clickCount: 1, buttons: 1 })
    await sleep(60)
    for (let i = 1; i <= 6; i++) {
      await mouse('mouseMoved', 200 + i * 20, 760 + i * 10, { buttons: 1 })
      await sleep(40)
    }
    await mouse('mouseReleased', 320, 820, { clickCount: 1, buttons: 0 })
    await sleep(400)
    log('after-left-drag', { data: JSON.parse(await evalJs(STATE)) })

    // ---------- B. 空白处右键拖动 ----------
    await client.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 200, y: 760, button: 'right', buttons: 2, clickCount: 1 })
    await sleep(60)
    for (let i = 1; i <= 6; i++) {
      await client.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 200 + i * 20, y: 760 - i * 10, button: 'right', buttons: 2 })
      await sleep(40)
    }
    await client.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 320, y: 700, button: 'right', buttons: 0, clickCount: 1 })
    await sleep(400)
    log('after-right-drag', { data: JSON.parse(await evalJs(STATE)) })

    // ---------- C. 双击子节点改字 ----------
    const target = await evalJs(`(() => {
      const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
      if (!tpc) return JSON.stringify({ found: false });
      const b = tpc.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const hit = document.elementFromPoint(x, y);
      return JSON.stringify({ found: true, rect: [b.left, b.top, b.width, b.height], text: tpc.innerText.trim(), hit: hit ? hit.tagName + '.' + hit.className : null });
    })()`)
    const tgt = JSON.parse(target)
    log('dblclick-target', { data: tgt })
    if (tgt.found) {
      const x = tgt.rect[0] + tgt.rect[2] / 2
      const y = tgt.rect[1] + tgt.rect[3] / 2
      await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 })
      await mouse('mouseReleased', x, y, { clickCount: 1, buttons: 0 })
      await sleep(70)
      await mouse('mousePressed', x, y, { clickCount: 2, buttons: 1 })
      await mouse('mouseReleased', x, y, { clickCount: 2, buttons: 0 })
      await sleep(500)
      const editor = await evalJs(`(() => {
        const eds = Array.from(document.querySelectorAll('[contenteditable], textarea, input'));
        return JSON.stringify(eds.map(e => ({ tag: e.tagName, cls: e.className, ce: e.getAttribute('contenteditable'), text: (e.value !== undefined ? e.value : e.innerText || '').slice(0, 40) })));
      })()`)
      log('editor-state', { data: JSON.parse(editor) })

      // 输入并回车
      await client.send('Input.insertText', { text: 'M1 验收（改）' })
      await sleep(200)
      await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' })
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
      await sleep(600)
      const after = await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        return JSON.stringify({ text: tpc ? tpc.innerText.trim() : null, eds: document.querySelectorAll('[contenteditable]').length });
      })()`)
      log('after-edit', { data: JSON.parse(after) })
    }

    // ---------- D. 折叠 / 展开 ----------
    const epd = await evalJs(`(() => {
      const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
      const wrapper = tpc.closest('.me-wrapper');
      const e2 = wrapper.querySelector('.me-epd');
      if (!e2) return JSON.stringify({ found: false });
      const b = e2.getBoundingClientRect();
      const x = b.left + b.width / 2, y = b.top + b.height / 2;
      const hit = document.elementFromPoint(x, y);
      return JSON.stringify({ found: true, rect: [b.left, b.top, b.width, b.height], cls: e2.className, hit: hit ? hit.tagName + '.' + hit.className : null, kids: wrapper.children.length });
    })()`)
    const ep = JSON.parse(epd)
    log('expander', { data: ep })
    if (ep.found) {
      const x = ep.rect[0] + ep.rect[2] / 2
      const y = ep.rect[1] + ep.rect[3] / 2
      await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 })
      await mouse('mouseReleased', x, y, { clickCount: 1, buttons: 0 })
      await sleep(600)
      const col = await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        const wrapper = tpc.closest('.me-wrapper');
        const e2 = wrapper.querySelector('.me-epd');
        const kids = wrapper.children[1];
        return JSON.stringify({ cls: e2.className, wrapperKids: wrapper.children.length, kidsDisplay: kids ? getComputedStyle(kids).display : null, subCount: document.querySelectorAll('.me-tpc').length });
      })()`)
      log('collapsed', { data: JSON.parse(col) })
    }

    // ---------- E. 异常与控制台 ----------
    const errs = client.events
      .filter(e => e.method === 'Runtime.exceptionThrown' || e.method === 'Log.entryAdded')
      .map(e => JSON.stringify(e.params).slice(0, 400))
    log('errors', { count: errs.length, sample: errs.slice(0, 6) })

    log('done', { ok: true })
    process.exit(0)
  } catch (e) {
    log('error', { message: e.message })
    process.exit(2)
  } finally {
    if (client) client.close()
  }
})()
