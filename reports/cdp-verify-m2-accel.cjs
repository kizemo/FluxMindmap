// M2 验收取证（菜单动作落地侧）：读前端状态与界面，判断刚才那次 Ctrl+N
// 有没有真的变成「新建导图」。
//
// 用法: node cdp-verify-m2-accel.cjs
// 退出码 0 = 菜单动作已落地；1 = 未落地。

const PORT = process.env.CDP_PORT || '9222'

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

;(async () => {
  let client
  try {
    const page = await findPage()
    client = await connect(page.webSocketDebuggerUrl)
    const r = await client.send('Runtime.evaluate', {
      expression: `(() => {
        const root = document.querySelector('.me-root > .me-tpc');
        return JSON.stringify({
          rootText: root ? root.innerText.trim() : null,
          nodeCount: document.querySelectorAll('.me-tpc').length,
          state: window.__fm.state(),
          title: document.title
        });
      })()`,
      returnByValue: true,
      awaitPromise: true,
    })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text)
    const s = JSON.parse(r.result.value)
    const pass = s.rootText === '新导图' && s.state.dirty === true && s.state.path === null
    console.log(JSON.stringify({ item: '6-菜单加速键新建', pass, detail: `根主题="${s.rootText}" 节点数=${s.nodeCount} dirty=${s.state.dirty} 路径=${s.state.path} 标题="${s.title}"` }))
    process.exit(pass ? 0 : 1)
  } catch (e) {
    console.log(JSON.stringify({ item: 'fatal', pass: false, detail: e.message }))
    process.exit(2)
  } finally {
    if (client) client.close()
  }
})()
