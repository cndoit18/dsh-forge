import assert from 'node:assert/strict'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { Context } from '@deepseek-ai/cordis'
import SkillRegistry, { BUNDLED_SKILL_RANK } from '@deepseek-ai/dsh-skill'
import { createWorklogSkillProvider } from '../lib/skills.js'

const SKILL_ROOT = fileURLToPath(new URL('../skills/', import.meta.url))
const SKILL_NAMES = ['worklog-review', 'worklog-upward', 'worklog-weekly']

test('provider lists bundled skills and loads current body content', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'dsh-worklog-skills-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await cp(SKILL_ROOT, root, { recursive: true })
  const provider = createWorklogSkillProvider({ skillRoot: root })
  const candidates = await provider.list({})
  assert.deepEqual(candidates.map(candidate => candidate.name).sort(), SKILL_NAMES)
  assert.equal(candidates[0].provider, 'dshforge-worklog')
  assert.equal(candidates[0].rank, BUNDLED_SKILL_RANK)
  assert.equal(candidates[0].invocation.userInvocable, true)
  assert.equal(candidates[0].resourceBase.kind, 'directory')
  const target = candidates.find(candidate => candidate.name === 'worklog-weekly')
  const first = await provider.get(target, {})
  assert.match(first.content, /^# Worklog 周报/)
  assert.ok(first.description.length > 0)

  const path = join(root, 'worklog-weekly', 'SKILL.md')
  const original = await readFile(path, 'utf8')
  await writeFile(path, original.replace('# Worklog 周报', '# Worklog 周报（更新）'))
  const updated = await provider.get(target, {})
  assert.match(updated.content, /^# Worklog 周报（更新）/)
})

test('real SkillRegistry resolves the bundled skills and disposes the provider', async (t) => {
  const ctx = new Context()
  t.after(() => ctx.fiber.dispose())
  await ctx.plugin(SkillRegistry)
  const dispose = ctx.skills.registerProvider(() => createWorklogSkillProvider({ skillRoot: SKILL_ROOT }))
  const list = await ctx.skills.list({ cwd: '/a/workspace/that/does/not/change/global/skills' })
  assert.deepEqual(list.map(skill => skill.name).sort(), SKILL_NAMES)
  const skill = await ctx.skills.get('worklog-weekly')
  assert.match(skill.content, /^# Worklog 周报/)
  dispose()
  assert.deepEqual(await ctx.skills.list(), [])
})
