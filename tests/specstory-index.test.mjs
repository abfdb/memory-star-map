import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  specStorySessionsDbPath,
  summarizeSpecStoryDb,
} from '../scripts/lib/specstory.mjs'

test('SpecStory sessions database defaults to the user profile and can be overridden', () => {
  assert.equal(
    specStorySessionsDbPath({ env: {}, home: path.resolve('/home/tester') }),
    path.join(path.resolve('/home/tester'), '.specstory', 'sessions.db'),
  )
  assert.equal(
    specStorySessionsDbPath({ env: { SPECSTORY_SESSIONS_DB: '/tmp/specstory.db' }, home: path.resolve('/home/tester') }),
    path.resolve('/tmp/specstory.db'),
  )
})

test('summarizeSpecStoryDb counts active sessions without exposing session text', async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'memory-star-map-index-'))
  const dbPath = path.join(directory, 'sessions.db')
  const db = new DatabaseSync(dbPath)
  db.exec(`
    CREATE TABLE sessions (
      agent TEXT NOT NULL,
      session_id TEXT NOT NULL,
      project_id TEXT,
      deleted INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (agent, session_id)
    );
    INSERT INTO sessions(agent, session_id, project_id, deleted) VALUES
      ('codex', 'one', 'project-a', 0),
      ('codex', 'two', 'project-a', 0),
      ('claude', 'three', 'project-b', 0),
      ('codex', 'hidden', 'project-a', 1);
  `)
  db.close()

  const summary = await summarizeSpecStoryDb(dbPath)
  assert.deepEqual(summary.agents, [
    { agent: 'codex', sessions: 2 },
    { agent: 'claude', sessions: 1 },
  ])
  assert.equal(summary.sessions, 3)
  assert.equal(summary.projects, 2)
  assert.equal(JSON.stringify(summary).includes('hidden'), false)
  fs.rmSync(directory, { recursive: true, force: true })
})

test('summarizeSpecStoryDb reports a clear error when the local index does not exist', async () => {
  await assert.rejects(
    summarizeSpecStoryDb(path.join(os.tmpdir(), 'definitely-missing-memory-star-map-sessions.db')),
    /SpecStory local index not found/,
  )
})
