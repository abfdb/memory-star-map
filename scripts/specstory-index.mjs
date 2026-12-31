#!/usr/bin/env node
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  findSpecStory,
  specStoryReindexArgs,
  specStorySessionsDbPath,
  summarizeSpecStoryDb,
} from './lib/specstory.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const flags = new Set(process.argv.slice(2))

if (flags.has('--help') || flags.has('-h')) {
  console.log([
    'Usage: node scripts/specstory-index.mjs [--no-reindex]',
    '',
    'Runs the local-only SpecStory session index command, then prints aggregate',
    'counts from ~/.specstory/sessions.db. It never logs in or syncs to Cloud.',
    'This refreshes upstream metadata only; graph generation is not wired here yet.',
  ].join('\n'))
  process.exit(0)
}

const found = findSpecStory({ root })
if (!found) {
  console.error('SpecStory CLI is not available. Run `npm run setup` first or set SPECSTORY_BIN.')
  process.exit(1)
}

if (!flags.has('--no-reindex')) {
  console.log(`Refreshing local SpecStory index with ${found.path} (no cloud, no analytics)`)
  const result = spawnSync(found.path, specStoryReindexArgs(), {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true,
  })
  if (result.error) {
    console.error(`Could not run SpecStory: ${result.error.message}`)
    process.exit(1)
  }
  if (result.status !== 0) process.exit(result.status ?? 1)
}

try {
  const summary = await summarizeSpecStoryDb(specStorySessionsDbPath())
  console.log(JSON.stringify(summary, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
