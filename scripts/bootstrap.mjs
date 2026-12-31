#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import {
  buildSpecStoryPlan,
  findSpecStory,
} from './lib/specstory.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const dependency = JSON.parse(fs.readFileSync(path.join(root, 'dependencies.json'), 'utf8')).specstory
const flags = new Set(process.argv.slice(2))

function printHelp() {
  console.log([
    'Usage: node scripts/bootstrap.mjs [--check]',
    '',
    'Resolve the optional SpecStory CLI used as the local ingestion backend.',
    'If it is missing, clone the pinned source into .deps/specstory and build it with Go.',
    '',
    'Environment overrides:',
    '  MEMORY_STAR_MAP_SPECSTORY  direct path to a SpecStory executable',
    '  SPECSTORY_BIN              direct path to a SpecStory executable',
  ].join('\n'))
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd,
    stdio: 'inherit',
    windowsHide: true,
  })
  if (result.error) {
    throw new Error(`${command} could not start: ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} exited with status ${result.status}`)
  }
}

function commandAvailable(command, args = ['--version']) {
  const result = spawnSync(command, args, { stdio: 'ignore', windowsHide: true })
  return !result.error && result.status === 0
}

function gitHead(directory) {
  const result = spawnSync('git', ['-C', directory, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
    windowsHide: true,
  })
  if (result.error) {
    throw new Error(`git could not inspect ${directory}: ${result.error.message}`)
  }
  if (result.status !== 0) {
    throw new Error(`git could not read the checkout at ${directory}: ${result.stderr || result.stdout}`)
  }
  return String(result.stdout || '').trim()
}

function ensureSpecStory() {
  const existing = findSpecStory({ root })
  if (existing) {
    console.log(`SpecStory CLI: ${existing.path} (${existing.source})`)
    return existing
  }

  if (!commandAvailable('git')) {
    throw new Error('SpecStory is not installed and git is not available. Install git and Go, or set SPECSTORY_BIN.')
  }
  if (!commandAvailable('go', ['version'])) {
    throw new Error([
      'SpecStory is not installed and Go is not available to build it from source.',
      'Install Go 1.27.3+ and re-run this setup, or install SpecStory yourself and set SPECSTORY_BIN.',
      'SpecStory source: ' + dependency.repository,
    ].join(' '))
  }

  const plan = buildSpecStoryPlan(dependency, { root })
  if (!fs.existsSync(plan.checkout)) {
    fs.mkdirSync(path.dirname(plan.checkout), { recursive: true })
    console.log(`Cloning ${dependency.repository} @ ${dependency.ref} -> ${plan.checkout}`)
    run('git', plan.cloneArgs)
  } else if (!fs.existsSync(plan.sourceDirectory)) {
    throw new Error(`Dependency checkout exists but is incomplete: ${plan.checkout}`)
  }
  const head = gitHead(plan.checkout)
  if (head !== dependency.commit) {
    throw new Error([
      `SpecStory checkout ${plan.checkout} is at ${head}, but dependencies.json pins ${dependency.commit}.`,
      'Remove the checkout and re-run npm run setup, or check out the pinned commit manually.',
    ].join(' '))
  }
  fs.mkdirSync(path.dirname(plan.output), { recursive: true })
  console.log(`Building SpecStory CLI -> ${plan.output}`)
  run('go', plan.buildArgs, { cwd: plan.buildCwd })
  if (!fs.existsSync(plan.output)) throw new Error(`SpecStory build did not produce ${plan.output}`)
  return { path: plan.output, source: 'built' }
}

if (flags.has('--help') || flags.has('-h')) {
  printHelp()
  process.exit(0)
}

try {
  const found = flags.has('--check')
    ? findSpecStory({ root })
    : ensureSpecStory()
  if (flags.has('--check')) {
    if (!found) {
      console.error('SpecStory CLI is not available. Run `npm run setup` or set SPECSTORY_BIN.')
      process.exitCode = 1
    } else {
      console.log(JSON.stringify({ available: true, path: found.path, source: found.source }))
    }
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
