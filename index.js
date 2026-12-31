import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * Host half of the DSH adapter. The visual experience is the existing
 * self-contained C-direction page; it stays host-agnostic and is served from
 * this route so both the DSH panel and a standalone tab can open the same app.
 */
export const inject = ['webServer']

const APP_ROUTE = '/agents-memory-space/'
const appFile = fileURLToPath(new URL('./prototypes/directions/direction-c.html', import.meta.url))
let cachedPage = null
let cachedMtimeMs = 0

function readPage() {
  const stat = fs.statSync(appFile)
  if (!cachedPage || stat.mtimeMs !== cachedMtimeMs) {
    cachedPage = fs.readFileSync(appFile)
    cachedMtimeMs = stat.mtimeMs
  }
  return cachedPage
}

export function apply(ctx) {
  // Validate now: activation fails loudly if the packaged page is missing.
  readPage()
  const headers = {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: APP_ROUTE,
    auth: 'required',
    resource: async () => new Response(readPage(), { status: 200, headers }),
  }), 'agents-memory-space: app page')

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: APP_ROUTE.slice(0, -1),
    auth: 'required',
    handler(req, res) {
      res.statusCode = 308
      res.setHeader('Location', APP_ROUTE)
      res.setHeader('Cache-Control', 'no-store')
      res.end()
    },
  }), 'agents-memory-space: app redirect')
}
