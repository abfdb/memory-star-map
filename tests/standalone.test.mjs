import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  assertLoopbackHost,
  startStandaloneServer,
} from '../scripts/lib/standalone.mjs'

test('standalone serving permits loopback hosts only', () => {
  assert.equal(assertLoopbackHost('127.0.0.1'), '127.0.0.1')
  assert.equal(assertLoopbackHost('::1'), '::1')
  assert.throws(() => assertLoopbackHost('0.0.0.0'), /loopback/)
  assert.throws(() => assertLoopbackHost('192.168.1.20'), /loopback/)
})

test('standalone server binds a local port, serves the page, and reports health', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-star-map-standalone-'))
  fs.writeFileSync(path.join(root, 'page.html'), '<!doctype html><title>standalone fixture</title>')
  const server = await startStandaloneServer({ root, pageFile: 'page.html', port: 0 })
  try {
    assert.ok(server.port > 0)
    const health = await fetch(`${server.url}/healthz`)
    assert.equal(health.status, 200)
    assert.deepEqual(await health.json(), { ok: true, app: 'memory-star-map', standalone: true })
    const page = await fetch(`${server.url}/?embed=1`)
    assert.equal(page.status, 200)
    assert.match(await page.text(), /standalone fixture/)
    assert.match(page.headers.get('cache-control') || '', /no-store/)
    const redirected = await fetch(`${server.url}/`, { redirect: 'manual' })
    assert.equal(redirected.status, 302)
    assert.equal(redirected.headers.get('location'), '/?embed=1')
    const missing = await fetch(`${server.url}/../package.json`, { redirect: 'manual' })
    assert.equal(missing.status, 404)
  } finally {
    await server.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('standalone server falls back to another port when the preferred one is occupied', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-star-map-standalone-'))
  fs.writeFileSync(path.join(root, 'page.html'), '<!doctype html><title>occupied</title>')
  const first = await startStandaloneServer({ root, pageFile: 'page.html', port: 0 })
  try {
    const second = await startStandaloneServer({ root, pageFile: 'page.html', port: first.port })
    try {
      assert.notEqual(second.port, first.port)
      assert.ok(second.port > 0)
      assert.equal(second.host, '127.0.0.1')
    } finally {
      await second.close()
    }
  } finally {
    await first.close()
    fs.rmSync(root, { recursive: true, force: true })
  }
})
