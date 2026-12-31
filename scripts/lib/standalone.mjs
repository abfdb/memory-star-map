import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'

export function assertLoopbackHost(host) {
  const value = String(host || '').trim()
  if (value === '127.0.0.1' || value === '::1') return value
  if (value === 'localhost') return '127.0.0.1'
  throw new Error(`Standalone mode only listens on a loopback address; refusing host "${host}".`)
}

function listen(server, host, port) {
  return new Promise((resolve, reject) => {
    const onError = (error) => {
      server.off('listening', onListening)
      reject(error)
    }
    const onListening = () => {
      server.off('error', onError)
      resolve()
    }
    server.once('error', onError)
    server.once('listening', onListening)
    server.listen(port, host)
  })
}

export async function startStandaloneServer({
  root,
  pageFile = 'prototypes/directions/direction-c.html',
  host = '127.0.0.1',
  port = 0,
} = {}) {
  const bindHost = assertLoopbackHost(host)
  const pagePath = path.resolve(root, pageFile)
  const page = fs.readFileSync(pagePath)
  const baseHeaders = {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  }

  const server = http.createServer((request, response) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { ...baseHeaders, Allow: 'GET, HEAD' })
      response.end()
      return
    }
    const incoming = new URL(request.url || '/', 'http://localhost')
    if (incoming.pathname === '/healthz') {
      response.writeHead(200, { ...baseHeaders, 'Content-Type': 'application/json; charset=utf-8' })
      if (request.method !== 'HEAD') {
        response.end(JSON.stringify({ ok: true, app: 'memory-star-map', standalone: true }))
      } else response.end()
      return
    }
    if (incoming.pathname === '/favicon.ico') {
      response.writeHead(204, baseHeaders)
      response.end()
      return
    }
    if (incoming.pathname === '/direction-c.html') {
      response.writeHead(302, { ...baseHeaders, Location: `/?embed=1${incoming.search ? `${incoming.search}&` : ''}` })
      response.end()
      return
    }
    if (incoming.pathname === '/' || incoming.pathname === '/index.html') {
      if (!incoming.searchParams.has('embed')) {
        incoming.searchParams.set('embed', '1')
        const location = `/${incoming.search}${incoming.hash || ''}`
        response.writeHead(302, { ...baseHeaders, Location: location })
        response.end()
        return
      }
      response.writeHead(200, { ...baseHeaders, 'Content-Type': 'text/html; charset=utf-8' })
      if (request.method === 'HEAD') response.end()
      else response.end(page)
      return
    }
    response.writeHead(404, { ...baseHeaders, 'Content-Type': 'text/plain; charset=utf-8' })
    response.end('Not found')
  })

  try {
    await listen(server, bindHost, port)
  } catch (error) {
    if (error && error.code === 'EADDRINUSE' && port !== 0) {
      await listen(server, bindHost, 0)
    } else {
      throw error
    }
  }

  const address = server.address()
  const actualPort = address && typeof address === 'object' ? address.port : port
  const displayHost = bindHost === '::1' ? '[::1]' : bindHost
  return {
    server,
    host: bindHost,
    port: actualPort,
    url: `http://${displayHost}:${actualPort}`,
    close: () => new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  }
}
