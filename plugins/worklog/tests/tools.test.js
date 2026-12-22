import assert from 'node:assert/strict'
import test from 'node:test'
import { WorklogError } from '../lib/errors.js'
import { WorklogService } from '../lib/service.js'
import { createWorklogToolDefinitions } from '../lib/tools.js'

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
  let clock = 1000
  let nextId = 0
  const service = new WorklogService({
    domain: createDomain(),
    now: () => clock,
    newId: () => 'id-' + String(++nextId),
  })
  const tools = Object.fromEntries(createWorklogToolDefinitions(service).map(definition => [definition.name, definition]))
  return { service, tools, setNow: value => { clock = value } }
}

test('tool definitions expose the four Worklog tools', () => {
  const { tools } = createHarness()
  assert.deepEqual(Object.keys(tools).sort(), [
    'worklog_add_task',
    'worklog_complete_task',
    'worklog_delete_task',
    'worklog_list_tasks',
  ])
  assert.deepEqual(tools.worklog_add_task.parameters.required, ['task'])
  assert.equal(tools.worklog_add_task.parameters.properties.quadrant.enum.includes('q4'), true)
  assert.deepEqual(tools.worklog_add_task.parameters.required, ['task'])
})

test('worklog_add_task defaults to q4 and maps task/details', async () => {
  const { service, tools } = createHarness()
  const added = await tools.worklog_add_task.execute({ task: '写周报' })
  assert.deepEqual(added, { id: 'id-1', task: '写周报', details: '', quadrant: 'q4' })
  let task = service.snapshot().tasks.find(item => item.id === 'id-1')
  assert.equal(task.title, '写周报')
  assert.equal(task.note, '')
  assert.equal(task.quadrant, 'q4')
  assert.equal(task.status, 'open')
  const rendered = tools.worklog_add_task.output.render({}, added)
  assert.match(rendered[0].text, /写周报/)
  assert.match(rendered[0].text, /q4/)

  const detailed = await tools.worklog_add_task.execute({ task: '重要任务', details: '包含细节', quadrant: 'q1' })
  assert.deepEqual(detailed, { id: 'id-2', task: '重要任务', details: '包含细节', quadrant: 'q1' })
  task = service.snapshot().tasks.find(item => item.id === 'id-2')
  assert.equal(task.quadrant, 'q1')
  assert.equal(task.note, '包含细节')
})

test('worklog_list_tasks filters by status and quadrant', async () => {
  const { tools } = createHarness()
  const first = await tools.worklog_add_task.execute({ task: '默认任务' })
  const second = await tools.worklog_add_task.execute({ task: '重要任务', details: '细节', quadrant: 'q1' })
  await tools.worklog_complete_task.execute({ id: first.id })

  const all = await tools.worklog_list_tasks.execute({})
  assert.equal(all.count, 2)
  const open = await tools.worklog_list_tasks.execute({ status: 'open' })
  assert.deepEqual(open.tasks.map(item => item.id), [second.id])
  const done = await tools.worklog_list_tasks.execute({ status: 'done' })
  assert.deepEqual(done.tasks.map(item => item.id), [first.id])
  const q4 = await tools.worklog_list_tasks.execute({ quadrant: 'q4' })
  assert.deepEqual(q4.tasks.map(item => item.id), [first.id])
  const q1 = await tools.worklog_list_tasks.execute({ quadrant: 'q1' })
  assert.deepEqual(q1.tasks.map(item => item.id), [second.id])
  assert.equal(q1.tasks[0].task, '重要任务')
  assert.equal(q1.tasks[0].details, '细节')
  assert.equal(q1.tasks[0].status, 'open')
  const rendered = tools.worklog_list_tasks.output.render({}, q1)
  assert.match(rendered[0].text, /重要任务/)
  assert.match(rendered[0].text, /id-2/)
})

test('worklog_complete_task completes an open task and reports missing ids', async () => {
  const { service, tools } = createHarness()
  const added = await tools.worklog_add_task.execute({ task: '完成我', quadrant: 'q2' })
  const completed = await tools.worklog_complete_task.execute({ id: added.id })
  assert.deepEqual(completed, { id: added.id, status: 'done' })
  const task = service.snapshot().tasks.find(item => item.id === added.id)
  assert.equal(task.status, 'done')
  assert.equal(typeof task.completedAt, 'number')
  await assert.rejects(
    () => tools.worklog_complete_task.execute({ id: 'missing' }),
    error => error instanceof WorklogError && error.code === 'worklog/not-found',
  )
})

test('worklog_delete_task deletes a task and reports missing ids', async () => {
  const { service, tools } = createHarness()
  const added = await tools.worklog_add_task.execute({ task: '删除我' })
  const deleted = await tools.worklog_delete_task.execute({ id: added.id })
  assert.deepEqual(deleted, { id: added.id, deleted: true })
  assert.equal(service.snapshot().tasks.length, 0)
  await assert.rejects(
    () => tools.worklog_delete_task.execute({ id: added.id }),
    error => error instanceof WorklogError && error.code === 'worklog/not-found',
  )
})
