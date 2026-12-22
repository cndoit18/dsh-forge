import { readFile } from 'node:fs/promises'
import { join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BUNDLED_SKILL_RANK } from '@deepseek-ai/dsh-skill'
import { parse as parseYaml } from 'yaml'

const PROVIDER = 'dshforge-worklog'
const INVOCATION = { modelInvocable: true, userInvocable: true }
const SKILL_NAMES = ['worklog-weekly', 'worklog-review', 'worklog-upward']
const DEFAULT_SKILL_ROOT = fileURLToPath(new URL('../skills/', import.meta.url))

function parseSkill(raw, path) {
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/u.exec(raw)
  if (frontmatter?.[1] === undefined) throw new Error('worklog: ' + path + ' has no YAML frontmatter')
  const metadata = parseYaml(frontmatter[1])
  if (metadata === null || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('worklog: ' + path + ' has invalid YAML frontmatter')
  }
  const description = metadata.description
  if (typeof description !== 'string' || description.length === 0) {
    throw new Error('worklog: ' + path + ' requires a description')
  }
  return { description, content: raw.slice(frontmatter[0].length).trim() }
}

/** Create the provider for the report skills bundled with the Worklog plugin. */
export function createWorklogSkillProvider({ skillRoot = DEFAULT_SKILL_ROOT } = {}) {
  return {
    name: PROVIDER,
    async list(options = {}) {
      options.signal?.throwIfAborted()
      return Promise.all(SKILL_NAMES.map(async skillName => {
        const directory = join(skillRoot, skillName)
        const path = join(directory, 'SKILL.md')
        const raw = await readFile(path, { encoding: 'utf8', signal: options.signal })
        options.signal?.throwIfAborted()
        const { description } = parseSkill(raw, path)
        return {
          name: skillName,
          description,
          path,
          provider: PROVIDER,
          source: 'bundled',
          rank: BUNDLED_SKILL_RANK,
          invocation: INVOCATION,
          resourceBase: { kind: 'directory', path: directory.split(sep).join('/') },
          locator: path,
        }
      }))
    },
    async get(candidate, options = {}) {
      options.signal?.throwIfAborted()
      let raw
      try {
        raw = await readFile(candidate.locator, { encoding: 'utf8', signal: options.signal })
      } catch (error) {
        if (error !== null && typeof error === 'object' && error.code === 'ENOENT') return undefined
        throw error
      }
      options.signal?.throwIfAborted()
      const { description, content } = parseSkill(raw, candidate.locator)
      const { rank: _rank, locator: _locator, ...summary } = candidate
      return { ...summary, description, content }
    },
  }
}
