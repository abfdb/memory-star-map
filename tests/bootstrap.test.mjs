import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import {
  binaryName,
  buildSpecStoryPlan,
  findSpecStory,
  specStoryReindexArgs,
  specStoryCandidates,
} from '../scripts/lib/specstory.mjs'

const manifest = JSON.parse(
  fs.readFileSync(new URL('../dependencies.json', import.meta.url), 'utf8'),
)

test('the dependency manifest pins an HTTPS SpecStory source revision', () => {
  const dependency = manifest.specstory
  assert.equal(dependency.repository, 'https://github.com/specstoryai/getspecstory.git')
  assert.equal(dependency.ref, 'v2.17.0')
  assert.match(dependency.commit, /^[a-f0-9]{40}$/)
  assert.equal(dependency.license, 'Apache-2.0')
  assert.equal(dependency.sourceDirectory, 'specstory-cli')
})

test('binary names follow the target platform', () => {
  assert.equal(binaryName('specstory', 'win32'), 'specstory.exe')
  assert.equal(binaryName('specstory', 'linux'), 'specstory')
  assert.equal(binaryName('specstory', 'darwin'), 'specstory')
})

test('SpecStory candidate paths prefer explicit overrides, then managed installs, then PATH', () => {
  const root = path.resolve('/repo root')
  const candidates = specStoryCandidates({
    root,
    env: {
      MEMORY_STAR_MAP_SPECSTORY: '/override/cli',
      SPECSTORY_BIN: '/other/override',
      PATH: '/bin:/custom/bin',
    },
    platform: 'linux',
    home: '/home/tester',
  })
  assert.equal(candidates[0].path, path.resolve('/override/cli'))
  assert.equal(candidates[0].source, 'MEMORY_STAR_MAP_SPECSTORY')
  assert.equal(candidates[1].path, path.resolve('/other/override'))
  assert.equal(candidates[1].source, 'SPECSTORY_BIN')
  const managed = candidates.find((candidate) => candidate.source === 'managed')
  assert.equal(managed.path, path.join(root, '.deps', 'bin', 'specstory'))
  assert.ok(candidates.some((candidate) => candidate.source === 'legacy' && candidate.path.endsWith(path.join('tools', 'specstory'))))
  assert.ok(candidates.some((candidate) => candidate.source === 'PATH' && candidate.path === path.resolve('/custom/bin/specstory')))
})

test('findSpecStory returns the first existing candidate with its source', () => {
  const root = path.resolve('/repo root')
  const candidates = specStoryCandidates({
    root,
    env: { PATH: '/bin' },
    platform: 'linux',
  })
  const wanted = candidates.find((candidate) => candidate.source === 'managed')
  const found = findSpecStory({
    root,
    env: { PATH: '/bin' },
    platform: 'linux',
    isFile: (candidate) => candidate === wanted.path,
  })
  assert.deepEqual(found, wanted)
  assert.equal(findSpecStory({
    root,
    env: { PATH: '/bin' },
    platform: 'linux',
    isFile: () => false,
  }), null)
})

test('build plan clones the pinned source and builds into an ignored local directory', () => {
  const root = path.resolve('repo-root')
  const plan = buildSpecStoryPlan(manifest.specstory, { root, platform: 'win32' })
  assert.equal(plan.checkout, path.join(root, '.deps', 'specstory'))
  assert.equal(plan.sourceDirectory, path.join(root, '.deps', 'specstory', 'specstory-cli'))
  assert.equal(plan.output, path.join(root, '.deps', 'bin', 'specstory.exe'))
  assert.deepEqual(plan.cloneArgs.slice(0, 4), ['clone', '--depth', '1', '--branch'])
  assert.equal(plan.cloneArgs[4], 'v2.17.0')
  assert.equal(plan.cloneArgs[5], manifest.specstory.repository)
  assert.equal(plan.cloneArgs[6], plan.checkout)
  assert.equal(plan.commit, manifest.specstory.commit)
  assert.equal(plan.buildArgs[0], 'build')
  assert.equal(plan.buildArgs[plan.buildArgs.indexOf('-o') + 1], plan.output)
  assert.equal(plan.buildArgs.at(-1), '.')
  assert.equal(plan.buildCwd, plan.sourceDirectory)
})

test('the local verification command uses SpecStory without cloud or analytics', () => {
  assert.deepEqual(specStoryReindexArgs(), ['reindex', '--no-usage-analytics', '--no-version-check'])
  assert.ok(!specStoryReindexArgs().includes('--no-cloud-sync'))
})
