import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const out = path.join(here, 'abc-galaxy-prototypes.html')
const template = fs.readFileSync(path.join(here, 'template.html'), 'utf8')
const css = fs.readFileSync(path.join(here, 'proto.css'), 'utf8')
const js = fs.readFileSync(path.join(here, 'proto.js'), 'utf8')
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
  dataBytes: Buffer.byteLength(data),
}, null, 2))
