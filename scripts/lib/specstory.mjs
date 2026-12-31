import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function binaryName(base, platform = process.platform) {
  const extension = platform === 'win32' ? '.exe' : ''
  return `${base}${extension}`
}

export function specStoryCandidates({
  root,
  env = process.env,
  platform = process.platform,
  home = os.homedir(),
} = {}) {
  const executable = binaryName('specstory', platform)
  const candidates = []
  const add = (value, source) => {
    if (typeof value !== 'string' || !value.trim()) return
    const candidate = path.resolve(value)
    if (!candidates.some((entry) => entry.path.toLowerCase() === candidate.toLowerCase())) {
      candidates.push({ path: candidate, source })
    }
  }

  add(env.MEMORY_STAR_MAP_SPECSTORY, 'MEMORY_STAR_MAP_SPECSTORY')
  add(env.SPECSTORY_BIN, 'SPECSTORY_BIN')
  add(path.join(root, '.deps', 'bin', executable), 'managed')
  add(path.join(root, 'tools', executable), 'legacy')

  if (platform === 'win32') {
    if (env.LOCALAPPDATA) add(path.join(env.LOCALAPPDATA, 'SpecStory', 'bin', executable), 'installed')
  } else {
    add(path.join(home, '.local', 'bin', executable), 'installed')
  }

  const pathKey = Object.keys(env).find((key) => key.toLowerCase() === 'path') || 'PATH'
  const delimiter = platform === 'win32' ? ';' : ':'
  for (const directory of String(env[pathKey] || '').split(delimiter)) {
    if (directory) add(path.join(directory, executable), 'PATH')
  }
  return candidates
}

function defaultIsFile(candidate) {
  try {
    return fs.statSync(candidate).isFile()
  } catch {
    return false
  }
}

export function findSpecStory({
  root,
  env = process.env,
  platform = process.platform,
  home = os.homedir(),
  isFile = defaultIsFile,
} = {}) {
  return specStoryCandidates({ root, env, platform, home })
    .find((candidate) => isFile(candidate.path)) || null
}

export function buildSpecStoryPlan(dependency, { root, platform = process.platform } = {}) {
  const checkout = path.resolve(root, dependency.checkout)
  const sourceDirectory = path.join(checkout, dependency.sourceDirectory)
  const output = path.join(root, '.deps', 'bin', binaryName(dependency.binaryName, platform))
  const cloneArgs = [
    'clone',
    '--depth',
    '1',
    '--branch',
    dependency.ref,
    dependency.repository,
    checkout,
  ]
  const buildArgs = [
    'build',
    '-buildvcs=false',
    '-trimpath',
    '-o',
    output,
    '.',
  ]
  return {
    checkout,
    sourceDirectory,
    output,
    commit: dependency.commit,
    cloneArgs,
    buildArgs,
    buildCwd: sourceDirectory,
  }
}

export function specStoryReindexArgs(extraArgs = []) {
  return ['reindex', ...extraArgs, '--no-usage-analytics', '--no-version-check']
}

export function specStorySessionsDbPath({
  env = process.env,
  home = os.homedir(),
} = {}) {
  return path.resolve(env.SPECSTORY_SESSIONS_DB || path.join(home, '.specstory', 'sessions.db'))
}

export async function summarizeSpecStoryDb(dbPath) {
  if (!fs.existsSync(dbPath)) {
    throw new Error(`SpecStory local index not found: ${dbPath}`)
  }
  const { DatabaseSync } = await import('node:sqlite')
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const total = db.prepare('select count(*) as n from sessions where deleted = 0').get().n
    const projects = db.prepare(
      "select count(distinct coalesce(project_id, '')) as n from sessions where deleted = 0",
    ).get().n
    const agents = db.prepare(`
      select agent, count(*) as sessions
      from sessions
      where deleted = 0
      group by agent
      order by sessions desc, agent asc
    `).all().map((row) => ({ agent: row.agent, sessions: Number(row.sessions) }))
    return {
      dbPath,
      sessions: Number(total),
      projects: Number(projects),
      agents,
    }
  } finally {
    db.close()
  }
}
