import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, 'layered-galaxy.html')
const template = fs.readFileSync(path.join(here, 'layered.html'), 'utf8')
const baseCss = fs.readFileSync(path.join(here, 'proto.css'), 'utf8')
const layeredCss = fs.readFileSync(path.join(here, 'layered.css'), 'utf8')
const css = `${baseCss}\n${layeredCss}`
const lookJs = fs.readFileSync(path.join(here, 'starfield-look.js'), 'utf8')
const volumeJs = fs.readFileSync(path.join(here, 'galaxy-volume.js'), 'utf8')
const canvasJs = fs.readFileSync(path.join(here, 'starfield-2d.js'), 'utf8')
const mainJs = fs.readFileSync(path.join(here, 'layered.js'), 'utf8')
const js = `${lookJs}\n${volumeJs}\n${canvasJs}\n${mainJs}`
const dataPath = [
  process.env.MEMORY_STAR_MAP_DATA,
  path.join(here, 'data.json'),
  path.join(here, 'demo-data.json'),
].filter(Boolean).find((candidate) => fs.existsSync(candidate))
if (!dataPath) throw new Error('No graph data found: create prototypes/data.json or keep prototypes/demo-data.json')
const data = fs.readFileSync(dataPath, 'utf8')
  .replace(/</g, '\\u003c')
  .replace(/\u2028/g, '\\u2028')
  .replace(/\u2029/g, '\\u2029')

const html = template
  .replace('__CSS__', () => css)
  .replace('__DATA__', () => data)
  .replace('__JS__', () => js)

fs.writeFileSync(out, html, 'utf8')
console.log(JSON.stringify({
  out,
  bytes: fs.statSync(out).size,
  cssBytes: Buffer.byteLength(css),
  jsBytes: Buffer.byteLength(js),
  lookJsBytes: Buffer.byteLength(lookJs),
  volumeJsBytes: Buffer.byteLength(volumeJs),
  canvasJsBytes: Buffer.byteLength(canvasJs),
  dataBytes: Buffer.byteLength(data),
  dataFile: path.basename(dataPath),
}, null, 2))
