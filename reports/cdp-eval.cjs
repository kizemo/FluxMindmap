// 通过 WebView2 远程调试端口直连 Tauri 应用里的页面，执行 JS 并回读结果。
// 不装任何依赖：Node 22+ 自带全局 fetch / WebSocket。
//
// 用法: node cdp-eval.cjs <expression>
// 退出码 0 = 求值成功；非 0 = 没连上或表达式报错。

const PORT = process.env.CDP_PORT || '9222'
const EXPR = process.argv[2] || 'document.title'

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

;(async () => {
  let page, client
  try {
    page = await findPage()
    client = await connect(page.webSocketDebuggerUrl)
    const r = await client.send('Runtime.evaluate', {
      expression: EXPR,
      returnByValue: true,
      awaitPromise: true,
    })
    if (r.exceptionDetails) {
      console.log('EXCEPTION=' + JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text))
      process.exit(3)
    }
    console.log('VALUE=' + JSON.stringify(r.result.value))
    process.exit(0)
  } catch (e) {
    console.log('ERROR=' + e.message)
    process.exit(2)
  } finally {
    if (client) client.close()
  }
})()
