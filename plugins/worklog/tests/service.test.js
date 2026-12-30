import assert from 'node:assert/strict'
import test from 'node:test'
import { taskSchema } from '../lib/domain.js'
import { WorklogError } from '../lib/errors.js'
import { WorklogService } from '../lib/service.js'

function localNoon(year, month, day) {
  return new Date(year, month - 1, day, 12, 0, 0, 0).getTime()
}

function createDomain() {
  const tables = { tasks: new Map() }
  return {
    table(name) {
      const map = tables[name]
      return {
        get: key => map.get(key),
        entries: () => map.entries(),
        put: async (key, value) => { map.set(key, value) },
        delete: async key => map.delete(key),
      }
    },
  }
}

function createHarness() {
  const domain = createDomain()
  let clock = 1000
  let nextId = 0
  const service = new WorklogService({
    domain,
    now: () => clock,
    newId: () => 'id-' + String(++nextId),
  })
  return { service, domain, setNow: value => { clock = value } }
}

test('task lifecycle creates, edits, completes, reopens, and deletes', async () => {
  const { service, setNow } = createHarness()
  let state = (await service.createTask({ title: '写周报', note: '整理素材', quadrant: 'q1' })).state
  assert.equal(state.tasks.length, 1)
  const task = state.tasks[0]
  assert.equal(task.status, 'open')
  assert.equal(task.origin, 'planned')
  assert.equal(task.quadrant, 'q1')
  taskSchema.parse(task)

  setNow(2000)
  state = (await service.updateTask({ id: task.id, title: '写周报初稿', note: '', quadrant: 'q2' })).state
  assert.equal(state.tasks[0].title, '写周报初稿')
  assert.equal(state.tasks[0].quadrant, 'q2')
  assert.equal(state.tasks[0].updatedAt, 2000)

  state = (await service.completeTask({ id: task.id, completionNote: '已提交' })).state
  assert.equal(state.tasks[0].status, 'done')
  assert.equal(state.tasks[0].completedAt, 2000)
  assert.equal(state.tasks[0].completionNote, '已提交')
  taskSchema.parse(state.tasks[0])

  state = (await service.updateTask({ id: task.id, completionNote: '已提交并归档', completedAt: localNoon(2026, 12, 16) })).state
  assert.equal(state.tasks[0].completionNote, '已提交并归档')
  assert.equal(state.tasks[0].completedAt, localNoon(2026, 12, 16))

  state = (await service.reopenTask({ id: task.id })).state
  assert.equal(state.tasks[0].status, 'open')
  assert.equal(state.tasks[0].quadrant, 'q2')
  assert.equal(state.tasks[0].completedAt, undefined)
  assert.equal(state.tasks[0].completionNote, '')

  state = (await service.deleteTask({ id: task.id })).state
  assert.equal(state.tasks.length, 0)
})

test('task inputs are validated', async () => {
  const { service } = createHarness()
  await assert.rejects(() => service.createTask({ title: '', quadrant: 'q1' }), error => error instanceof WorklogError && error.code === 'worklog/invalid-request')
  await assert.rejects(() => service.createTask({ title: 'x', quadrant: 'q9' }), error => error instanceof WorklogError && error.code === 'worklog/invalid-request')
  await assert.rejects(() => service.createTask({ title: 'x' }), error => error instanceof WorklogError && error.code === 'worklog/invalid-request')
  await assert.rejects(() => service.completeTask({ id: 'missing' }), error => error instanceof WorklogError && error.code === 'worklog/not-found')
})

test('legacy retro completed items remain readable and can be reopened', async () => {
  const { service, domain } = createHarness()
  const legacy = {
    id: 'legacy-retro',
    title: '临时支持',
    note: '处理线上问题',
    status: 'done',
    origin: 'retro',
    createdAt: 2000,
    updatedAt: 2000,
    completedAt: localNoon(2026, 12, 16),
    completionNote: '问题已解决',
  }
  await domain.table('tasks').put(legacy.id, legacy)
  let state = service.snapshot()
  const retro = state.tasks[0]
  assert.equal(retro.status, 'done')
  assert.equal(retro.origin, 'retro')
  assert.equal(retro.quadrant, undefined)
  assert.equal(retro.completionNote, '问题已解决')
  taskSchema.parse(retro)

  state = (await service.reopenTask({ id: retro.id })).state
  assert.equal(state.tasks[0].status, 'open')
  assert.equal(state.tasks[0].quadrant, 'q2')
  assert.equal(state.tasks[0].completedAt, undefined)
})
