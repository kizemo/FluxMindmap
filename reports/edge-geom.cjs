// 用 Edge 无头模式跑页面，把 #geom 探针文本打到 stdout。
// 判别力检查：探针存在时必须打印 GEOM=...；不存在时必须报错退出。
const { spawn } = require('node:child_process')

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe'
const URL = process.argv[2] || 'http://localhost:4173/'
const OUT = process.argv[3] || 'F:\\soft\\00selfmade\\FluxMindmap\\reports\\edge-dump.txt'

const args = [
  '--headless=new',
  '--disable-gpu',
  '--no-sandbox',
  '--virtual-time-budget=8000',
  '--run-all-compositor-stages-before-draw',
  '--dump-dom',
  URL,
]

const p = spawn(EDGE, args, { windowsHide: true })
let out = ''
let err = ''
p.stdout.on('data', d => (out += d))
p.stderr.on('data', d => (err += d))

p.on('close', code => {
  require('node:fs').writeFileSync(OUT, out)
  const m = out.match(/GEOM=(\{[^<]*\})/)
  if (m) {
    console.log('GEOM_RAW=' + m[1])
    try {
      console.log('GEOM=' + JSON.stringify(JSON.parse(m[1])))
    } catch (e) {
      console.log('PARSE_FAIL=' + e.message)
    }
  } else {
    console.log('NO_GEOM_FOUND')
    console.log('DUMP_LEN=' + out.length)
    console.log('TAIL=' + out.slice(-600))
  }
  console.log('EXIT=' + code)
  console.log('STDERR_TAIL=' + err.slice(-400))
})
