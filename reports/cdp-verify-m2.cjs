// M2 验收取证：连 WebView2 调试端口，用 CDP 驱动真实桌面应用，逐条判定 M2 能力。
//
//   1. 保存落盘：把当前导图写成一个 .json，磁盘上确实出现且内容可解析
//   2. 打开还原：打开另一个 .json，界面上的导图换成文件里的内容
//   3. 最近文件：打开 / 保存过的路径进了最近文件列表
//   4. 脏标记：真实双击改字之后，状态变成「有未保存改动」
//   5. 自动保存：改了字之后，不手动保存，等自动保存把改动写回当前文件
//
// 用法: node cdp-verify-m2.cjs
// 退出码 0 = 全部通过；1 = 有项目未通过；2 = 致命错误。

const PORT = process.env.CDP_PORT || '9222'
const fs = require('fs')
const path = require('path')

const REPORTS = 'F:/soft/00selfmade/FluxMindmap/reports'
const TMP_SAVE = path.join(REPORTS, 'tmp-m2-save.json')
const TMP_OPEN = path.join(REPORTS, 'tmp-m2-open.json')
const OPEN_TOPIC = 'M2 打开验证'
const EDITED_TOPIC = 'M2 打开验证改'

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

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (e) {
    return null
  }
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

    // ---------- 1. 保存落盘 ----------
    const saveOk = await evalJs(`window.__fm.saveTo(${JSON.stringify(TMP_SAVE)})`)
    await sleep(300)
    const savedDoc = readJson(TMP_SAVE)
    const savedTopic = savedDoc && savedDoc.nodeData ? savedDoc.nodeData.topic : null
    const savedNodes = savedDoc && savedDoc.nodeData ? countNodes(savedDoc.nodeData) : 0
    say('1-保存落盘', saveOk === true && savedTopic === 'FluxMindmap' && savedNodes > 1,
      `返回=${saveOk} 文件存在=${fs.existsSync(TMP_SAVE)} 根主题="${savedTopic}" 节点数=${savedNodes}`)

    // ---------- 2. 打开还原 ----------
    const doc = {
      nodeData: {
        id: 'root',
        topic: OPEN_TOPIC,
        children: [
          { id: 'c1', topic: '子节点 A' },
          { id: 'c2', topic: '子节点 B' },
        ],
      },
    }
    fs.writeFileSync(TMP_OPEN, JSON.stringify(doc, null, 2), 'utf8')
    const openOk = await evalJs(`window.__fm.openFrom(${JSON.stringify(TMP_OPEN)})`)
    await sleep(600)
    const domState = JSON.parse(
      await evalJs(`(() => {
        const root = document.querySelector('.me-root > .me-tpc');
        return JSON.stringify({
          rootText: root ? root.innerText.trim() : null,
          nodeCount: document.querySelectorAll('.me-tpc').length,
          state: window.__fm.state()
        });
      })()`)
    )
    say('2-打开还原', openOk === true && domState.rootText === OPEN_TOPIC && domState.nodeCount === 3,
      `返回=${openOk} 界面根主题="${domState.rootText}" 界面节点数=${domState.nodeCount} 期望="${OPEN_TOPIC}"/3 当前路径=${domState.state.path}`)

    // ---------- 3. 最近文件 ----------
    const recent = (domState.state && domState.state.recent) || []
    // Windows 上同一个路径可能是正斜杠也可能是反斜杠（Node 的 path.join 会归一化成反斜杠），
    // 比较前统一成正斜杠，否则判据会假红。
    const norm = p => String(p).replace(/\\/g, '/')
    const hasOpen = recent.some(p => norm(p) === norm(TMP_OPEN))
    const hasSave = recent.some(p => norm(p) === norm(TMP_SAVE))
    say('3-最近文件', hasOpen && hasSave,
      `最近文件条数=${recent.length} 含打开项=${hasOpen} 含保存项=${hasSave} 首位=${recent[0] || '(空)'}`)

    // ---------- 4. 脏标记（真实双击改字） ----------
    const tgt = JSON.parse(
      await evalJs(`(() => {
        const tpc = document.querySelector('.me-root > .me-tpc');
        if (!tpc) return JSON.stringify({ found: false });
        const b = tpc.getBoundingClientRect();
        return JSON.stringify({ found: true, rect: [b.left, b.top, b.width, b.height], text: tpc.innerText.trim() });
      })()`)
    )
    if (!tgt.found) {
      say('4-脏标记', false, '找不到根节点文字')
    } else {
      const x = tgt.rect[0] + tgt.rect[2] / 2
      const y = tgt.rect[1] + tgt.rect[3] / 2
      await mouse('mousePressed', x, y, { clickCount: 1, buttons: 1 })
      await mouse('mouseReleased', x, y, { clickCount: 1, buttons: 0 })
      await sleep(80)
      await mouse('mousePressed', x, y, { clickCount: 2, buttons: 1 })
      await mouse('mouseReleased', x, y, { clickCount: 2, buttons: 0 })
      await sleep(500)
      await client.send('Input.insertText', { text: EDITED_TOPIC })
      await sleep(150)
      await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' })
      await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 })
      await sleep(700)
      const after = JSON.parse(
        await evalJs(`(() => {
          const tpc = document.querySelector('.me-root > .me-tpc');
          return JSON.stringify({ text: tpc ? tpc.innerText.trim() : null, state: window.__fm.state() });
        })()`)
      )
      say('4-脏标记', after.text === EDITED_TOPIC && after.state.dirty === true,
        `改字后="${after.text}" 期望="${EDITED_TOPIC}" dirty=${after.state.dirty} 路径=${after.state.path}`)
    }

    // ---------- 5. 自动保存（不手动保存，等定时器写回） ----------
    const mtimeBefore = fs.existsSync(TMP_OPEN) ? fs.statSync(TMP_OPEN).mtimeMs : 0
    let autoSaved = false
    let seen = null
    for (let i = 0; i < 28; i++) {
      await sleep(2000)
      const doc2 = readJson(TMP_OPEN)
      const t2 = doc2 && doc2.nodeData ? doc2.nodeData.topic : null
      if (t2 === EDITED_TOPIC) {
        autoSaved = true
        seen = t2
        break
      }
    }
    const mtimeAfter = fs.existsSync(TMP_OPEN) ? fs.statSync(TMP_OPEN).mtimeMs : 0
    say('5-自动保存', autoSaved && mtimeAfter > mtimeBefore,
      `文件主题="${seen}" 落盘时间前=${new Date(mtimeBefore).toISOString()} 后=${new Date(mtimeAfter).toISOString()}`)

    // ---------- 6. 快捷键（Ctrl+N）----------
    // WebView2 拿走键盘焦点后，原生菜单的加速键收不到，所以快捷键在前端接了一遍。
    await client.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'n', code: 'KeyN', windowsVirtualKeyCode: 78, nativeVirtualKeyCode: 78, modifiers: 2 })
    await client.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'n', code: 'KeyN', windowsVirtualKeyCode: 78, nativeVirtualKeyCode: 78, modifiers: 2 })
    await sleep(800)
    const afterKey = JSON.parse(
      await evalJs(`(() => {
        const root = document.querySelector('.me-root > .me-tpc');
        return JSON.stringify({ text: root ? root.innerText.trim() : null, state: window.__fm.state() });
      })()`)
    )
    say('6-快捷键Ctrl+N', afterKey.text === '新导图' && afterKey.state.dirty === true && afterKey.state.path === null,
      `按Ctrl+N后根主题="${afterKey.text}" 期望="新导图" dirty=${afterKey.state.dirty} 路径=${afterKey.state.path}`)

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

function countNodes(node) {
  if (!node) return 0
  const kids = node.children || []
  return 1 + kids.reduce((sum, k) => sum + countNodes(k), 0)
}
