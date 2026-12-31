import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const prototypesDir = path.resolve(here, '..')
const basePath = path.join(prototypesDir, 'layered-galaxy.html')

const SERIF_FONT = '"Source Han Serif SC", "Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, "Times New Roman", serif'

const directions = [
  {
    key: 'a',
    direction: 'observatory',
    theme: 'dark',
    title: '记忆星图 · 方向 A 天文台仪器',
    css: 'direction-a.css',
    storage: { theme: 'dark', left: '0', right: '1' },
    globals: {
      __MG_DIRECTION__: 'observatory',
      __MG_STARFIELD__: 0.78,
      __MG_LABEL_STYLE__: 'naked',
      __MG_CANVAS_THEME_OVERRIDES__: {
        dark: {
          label: '#f0e9dc',
          labelStroke: 'rgba(4, 6, 10, 0.92)',
          edgeLabelBg: 'rgba(8, 10, 16, 0.86)',
          edgeLabelText: '#efe7d9',
          edgeLabelBorder: 'rgba(210, 178, 124, 0.25)',
          clusterBg: 'rgba(8, 10, 16, 0)',
          clusterBorder: 'rgba(0, 0, 0, 0)',
          clusterText: '#f1eadd',
          selectedRing: 'rgba(236, 211, 164, 0.95)',
          nebulaBoost: 0.68,
        },
      },
    },
  },
  {
    key: 'b',
    direction: 'atlas',
    theme: 'light',
    title: '记忆星图 · 方向 B 星图志',
    css: 'direction-b.css',
    storage: { theme: 'light', left: '0', right: '0' },
    globals: {
      __MG_DIRECTION__: 'atlas',
      __MG_FONT__: SERIF_FONT,
      __MG_STARFIELD__: 1.02,
      __MG_CANVAS_THEME_OVERRIDES__: {
        light: {
          label: '#2d261d',
          labelStroke: 'rgba(246, 239, 224, 0.97)',
          edgeLabelBg: 'rgba(247, 240, 226, 0.96)',
          edgeLabelText: '#2c251c',
          edgeLabelBorder: 'rgba(93, 72, 44, 0.28)',
          clusterBg: 'rgba(248, 241, 227, 0.94)',
          clusterBorder: 'rgba(93, 72, 44, 0.28)',
          clusterText: '#2b241a',
          selectedRing: 'rgba(99, 68, 30, 0.95)',
          dust: [111, 90, 58],
          nebulaBoost: 0.8,
        },
      },
    },
  },
  {
    key: 'c',
    direction: 'planetarium',
    theme: 'dark',
    title: '记忆星图 · 方向 C 天文馆',
    css: 'direction-c.css',
    storage: { theme: 'dark', left: '1', right: '1' },
    globals: {
      __MG_DIRECTION__: 'planetarium',
      __MG_STARFIELD__: 1.06,
      __MG_LABEL_STYLE__: 'naked',
      __MG_LABEL_META__: 'hidden',
      __MG_VOLUMETRIC_3D__: true,
      __MG_CANVAS_THEME_OVERRIDES__: {
        dark: {
          label: '#f4f7ff',
          labelStroke: 'rgba(2, 4, 10, 0.9)',
          clusterBg: 'rgba(4, 7, 15, 0.54)',
          clusterBorder: 'rgba(170, 195, 255, 0.16)',
          selectedRing: 'rgba(235, 244, 255, 0.96)',
          nebulaBoost: 1.08,
        },
      },
    },
  },
]

const baseHtml = fs.readFileSync(basePath, 'utf8')
const commonJs = fs.readFileSync(path.join(here, 'direction-common.js'), 'utf8')

for (const direction of directions) {
  const css = fs.readFileSync(path.join(here, direction.css), 'utf8')
  const early = `    (function () {
      try {
        window.localStorage.setItem('mg-layered-theme', ${JSON.stringify(direction.storage.theme)});
        window.localStorage.setItem('mg-layered-left-collapsed', ${JSON.stringify(direction.storage.left)});
        window.localStorage.setItem('mg-layered-right-collapsed', ${JSON.stringify(direction.storage.right)});
      } catch (error) {
        // private context
      }
${Object.entries(direction.globals).map(([key, value]) => `      window.${key} = ${JSON.stringify(value)};`).join('\n')}
    })();`

  let html = baseHtml
  html = html.replace(
    '<html lang="zh-CN" data-theme="dark">',
    `<html lang="zh-CN" data-theme="${direction.theme}" data-direction="${direction.key}">`,
  )
  html = html.replace(
    '<title>记忆星图 · 可下钻双层星系</title>',
    `<title>${direction.title}</title>`,
  )
  html = html.replace('  </style>', `${css}\n  </style>`)
  const mainScriptIndex = html.lastIndexOf('  <script>')
  if (mainScriptIndex < 0) throw new Error('Main app script not found')
  html = `${html.slice(0, mainScriptIndex)}  <script>
${early}
  </script>
${html.slice(mainScriptIndex)}`
  html = html.replace('</body>', `  <script>
${commonJs}
  </script>
</body>`)

  const outPath = path.join(here, `direction-${direction.key}.html`)
  fs.writeFileSync(outPath, html, 'utf8')
  console.log(JSON.stringify({
    out: outPath,
    bytes: fs.statSync(outPath).size,
    direction: direction.direction,
    theme: direction.theme,
  }))
}
