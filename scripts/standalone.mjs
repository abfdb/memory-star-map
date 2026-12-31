#!/usr/bin/env node
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { startStandaloneServer } from './lib/standalone.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)

function flagValue(name) {
  const equals = args.find((argument) => argument.startsWith(`${name}=`))
  if (equals) return equals.slice(name.length + 1)
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : undefined
}

function printHelp() {
  console.log([
    'Usage: npm start -- [--port <port>] [--no-open] [--no-build]',
    '',
    'Start the standalone Memory Star Map web UI on 127.0.0.1 only.',
    'By default the page is built first, an available port is selected, and the browser opens.',
    '',
    '  --port <port>  preferred port; if occupied, an ephemeral port is chosen instead',
    '  --no-open      print the URL but do not open a browser',
    '  --no-build     use the existing built page without rebuilding',
  ].join('\n'))
}

if (args.includes('--help') || args.includes('-h')) {
  printHelp()
  process.exit(0)
}

function buildFirst() {
  if (args.includes('--no-build')) return
  for (const script of ['prototypes/build-layered.mjs', 'prototypes/directions/build-directions.mjs']) {
    const result = spawnSync(process.execPath, [path.join(root, script)], {
      cwd: root,
      stdio: 'inherit',
      windowsHide: true,
    })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`Build failed: ${script}`)
  }
}

function openBrowser(url) {
  if (args.includes('--no-open') || process.env.CI) return
  const command = process.platform === 'win32'
    ? ['cmd.exe', ['/c', 'start', '', url]]
    : process.platform === 'darwin'
      ? ['open', [url]]
      : ['xdg-open', [url]]
  try {
    const child = spawn(command[0], command[1], { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', () => {})
    child.unref()
  } catch {
    // Printing the URL is enough; opening a browser is best-effort.
  }
}

try {
  const rawPort = flagValue('--port')
  let preferredPort = 0
  if (rawPort !== undefined) {
    if (!/^\d+$/.test(rawPort) || Number(rawPort) > 65535) throw new Error(`Invalid port: ${rawPort}`)
    preferredPort = Number(rawPort)
  }
  buildFirst()
  const server = await startStandaloneServer({ root, host: '127.0.0.1', port: preferredPort })
  const entry = `${server.url}/?embed=1`
  console.log(`\n记忆星图 · 独立 Web 模式\n${entry}\n仅监听回环地址 ${server.host} · Ctrl+C 停止`)
  openBrowser(entry)
  const stop = async () => {
    await server.close()
    process.exit(0)
  }
  process.once('SIGINT', () => { stop().catch(() => process.exit(1)) })
  process.once('SIGTERM', () => { stop().catch(() => process.exit(1)) })
} catch (error) {
  console.error(error.message)
  process.exit(1)
}
