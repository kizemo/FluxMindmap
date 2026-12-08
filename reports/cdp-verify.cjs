// M1 验收取证：连 WebView2 调试端口，用 CDP 真实输入事件驱动桌面应用，
// 逐条判定 M1 的四项验收标准。
//
//   1. 打开后能看到一张导图（根节点存在且渲染出来）
//   2. 导图居中（根节点中心 == 容器中心）
//   3. 能拖动（按住空白处左键拖动，画布位移跟手）
//   4. 能双击改字（弹出编辑器、改字、回车后节点文字更新）
//   5. 能折叠（点节点旁圆点，子节点收起，再点展开）
//
// 用法: node cdp-verify.cjs
// 退出码 0 = 全部通过；1 = 有项目未通过。

const PORT = process.env.CDP_PORT || '9222'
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
const parseXY = t => {
  const m = /translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px/.exec(t || '')
  return m ? [parseFloat(m[1]), parseFloat(m[2])] : [NaN, NaN]
}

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

    // ---------- 1. 导图已渲染 ----------
    const base = JSON.parse(
      await evalJs(`(() => {
        const root = document.querySelector('.me-root > .me-tpc');
        const cont = document.querySelector('.map-container');
        const canvas = document.querySelector('.map-canvas');
        if (!root) return JSON.stringify({ ok: false });
        const rb = root.getBoundingClientRect();
        const cb = cont.getBoundingClientRect();
        return JSON.stringify({
          ok: true,
          rootText: root.innerText.trim(),
          nodeCount: document.querySelectorAll('.me-tpc').length,
          transform: canvas.style.transform,
          rootCx: rb.left + rb.width / 2,
          rootCy: rb.top + rb.height / 2,
          contCx: cb.left + cb.width / 2,
          contCy: cb.top + cb.height / 2,
          rootW: rb.width, rootH: rb.height,
          viewport: [innerWidth, innerHeight]
        });
      })()`)
    )
    say('1-导图已渲染', base.ok && base.nodeCount > 1 && base.rootW > 0,
      `根节点="${base.rootText}" 节点数=${base.nodeCount} 视口=${base.viewport}`)

    // ---------- 2. 居中 ----------
    const dx = Math.abs(base.rootCx - base.contCx)
    const dy = Math.abs(base.rootCy - base.contCy)
    say('2-导图居中', dx < 3 && dy < 3,
      `根节点中心=(${base.rootCx.toFixed(1)},${base.rootCy.toFixed(1)}) 容器中心=(${base.contCx.toFixed(1)},${base.contCy.toFixed(1)}) 偏差=(${dx.toFixed(1)},${dy.toFixed(1)})`)

    // ---------- 3. 拖动平移（左键） ----------
    const before = parseXY(base.transform)
    await mouse('mousePressed', 200, 760, { clickCount: 1, buttons: 1 })
    await sleep(60)
    for (let i = 1; i <= 6; i++) {
      await mouse('mouseMoved', 200 + i * 20, 760 - i * 10, { buttons: 1 })
      await sleep(40)
    }
    await mouse('mouseReleased', 320, 700, { clickCount: 1, buttons: 0 })
    await sleep(400)
    const afterT = await evalJs(`document.querySelector('.map-canvas').style.transform`)
    const after = parseXY(afterT)
    const mdx = after[0] - before[0]
    const mdy = after[1] - before[1]
    say('3-左键拖动平移', Math.abs(mdx - 120) < 2 && Math.abs(mdy + 60) < 2,
      `位移=(${mdx.toFixed(1)},${mdy.toFixed(1)}) 期望=(120,-60) 变换 ${base.transform} -> ${afterT}`)

    // ---------- 4. 双击改字 ----------
    const tgt = JSON.parse(
      await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        if (!tpc) return JSON.stringify({ found: false });
        const b = tpc.getBoundingClientRect();
        return JSON.stringify({ found: true, rect: [b.left, b.top, b.width, b.height], text: tpc.innerText.trim() });
      })()`)
    )
    if (!tgt.found) {
      say('4-双击改字', false, '找不到 M1 节点')
    } else {
      const x = tgt.rect[0] + tgt.rect[2] / 2
      const y = tgt.rect[1] + tgt.rect[3] / 2
      await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 })
      await mouse('mouseReleased', x, y, { clickCount: 1, buttons: 0 })
      await sleep(70)
      await mouse('mousePressed', x, y, { clickCount: 2, buttons: 1 })
      await mouse('mouseReleased', x, y, { clickCount: 2, buttons: 0 })
      await sleep(500)
      const edOpen = await evalJs(`document.querySelectorAll('[contenteditable]').length`)
      await client.send('Input.insertText', { text: 'M1 验收已改' })
      await sleep(150)
      await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' })
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
      await sleep(600)
      const newText = await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        return tpc ? tpc.innerText.trim() : null;
      })()`)
      say('4-双击改字', edOpen > 0 && newText === 'M1 验收已改',
        `编辑器元素数=${edOpen} 原="${tgt.text}" 现="${newText}"`)
    }

    // ---------- 5. 折叠 / 展开 ----------
    const epd = JSON.parse(
      await evalJs(`(() => {
        const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
        const wrapper = tpc.closest('.me-wrapper');
        const e2 = wrapper.querySelector('.me-epd');
        if (!e2) return JSON.stringify({ found: false });
        const b = e2.getBoundingClientRect();
        return JSON.stringify({ found: true, rect: [b.left, b.top, b.width, b.height], cls: e2.className, kids: wrapper.children.length, total: document.querySelectorAll('.me-tpc').length });
      })()`)
    )
    if (!epd.found) {
      say('5-折叠展开', false, '找不到 .me-epd 折叠按钮')
    } else {
      const clickEpd = async rect => {
        const x = rect[0] + rect[2] / 2
        const y = rect[1] + rect[3] / 2
        await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 })
        await mouse('mouseReleased', x, y, { clickCount: 1, buttons: 0 })
        await sleep(600)
      }
      await clickEpd(epd.rect)
      const folded = JSON.parse(
        await evalJs(`(() => {
          const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
          const wrapper = tpc.closest('.me-wrapper');
          return JSON.stringify({ cls: wrapper.querySelector('.me-epd').className, kids: wrapper.children.length, total: document.querySelectorAll('.me-tpc').length });
        })()`)
      )
      const rect2 = JSON.parse(
        await evalJs(`(() => {
          const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
          const b = tpc.closest('.me-wrapper').querySelector('.me-epd').getBoundingClientRect();
          return JSON.stringify([b.left, b.top, b.width, b.height]);
        })()`)
      )
      await clickEpd(rect2)
      const unfolded = JSON.parse(
        await evalJs(`(() => {
          const tpc = Array.from(document.querySelectorAll('.me-tpc')).find(e => e.innerText.trim().startsWith('M1'));
          const wrapper = tpc.closest('.me-wrapper');
          return JSON.stringify({ cls: wrapper.querySelector('.me-epd').className, kids: wrapper.children.length, total: document.querySelectorAll('.me-tpc').length });
        })()`)
      )
      const okFold = folded.kids < epd.kids && folded.total < epd.total
      const okUnfold = unfolded.kids === epd.kids && unfolded.total === epd.total
      say('5-折叠展开', okFold && okUnfold,
        `折叠前 kids=${epd.kids} total=${epd.total} -> 折叠后 kids=${folded.kids} total=${folded.total} -> 展开后 kids=${unfolded.kids} total=${unfolded.total}`)
    }

    const failed = results.filter(r => !r.pass)
    console.log(JSON.stringify({ summary: true, total: results.length, failed: failed.length }))
    process.exit(failed.length ? 1 : 0)
  } catch (e) {
    console.log(JSON.stringify({ item: 'fatal', pass: false, detail: e.message }))
    process.exit(2)
  } finally {
    if (client) client.close()
  }
})()
