// 通用 CDP 求值器：对一个正在运行的 Tauri/WebView2 窗口执行任意 JS 表达式并打印结果。
// 用途：验证一次性语义、临时探针，不必为每个小问题写一套连接代码。
//
// 用法: node cdp-eval.cjs "<expression>"
// 退出码 0 = 求值成功；2 = 连不上 / 表达式抛异常。

const PORT = process.env.CDP_PORT || '9222'
const expr = process.argv.slice(2).join(' ')
if (!expr) {
  console.error('usage: node cdp-eval.cjs "<js expression>"')
  process.exit(2)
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

;(async () => {
  const page = await findPage()
  const client = await connect(page.webSocketDebuggerUrl)
  await client.send('Runtime.enable')
  const r = await client.send('Runtime.evaluate', {
    expression: expr,
    returnByValue: true,
    awaitPromise: true,
    userGesture: true,
  })
  client.close()
  if (r.exceptionDetails) {
    const d = r.exceptionDetails
    console.error('EXCEPTION: ' + (d.exception && d.exception.description ? d.exception.description : d.text))
    process.exit(2)
  }
  console.log(JSON.stringify(r.result.value))
  process.exit(0)
})().catch(e => {
  console.error('FATAL: ' + (e && e.message ? e.message : e))
  process.exit(2)
})