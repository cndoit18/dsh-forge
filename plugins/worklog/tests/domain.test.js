import assert from 'node:assert/strict'
import test from 'node:test'
import { taskSchema, worklogDomain } from '../lib/domain.js'

test('worklogDomain declares the tasks table', () => {
  assert.equal(worklogDomain.name, 'worklog')
  assert.equal(worklogDomain.version, 1)
  assert.deepEqual(Object.keys(worklogDomain.tables), ['tasks'])
})

test('taskSchema accepts planned open and retro completed records', () => {
  const open = taskSchema.parse({
    id: 't1', title: '写周报', note: '', quadrant: 'q2', status: 'open', origin: 'planned', createdAt: 1, updatedAt: 1, completionNote: '',
  })
  assert.equal(open.quadrant, 'q2')
  const done = taskSchema.parse({
    id: 't2', title: '整理素材', note: '', status: 'done', origin: 'retro', createdAt: 1, updatedAt: 2, completedAt: 100, completionNote: '已归档',
  })
  assert.equal(done.origin, 'retro')
  assert.equal(done.quadrant, undefined)
})

test('taskSchema rejects unknown fields and missing completion note', () => {
  assert.throws(() => taskSchema.parse({ id: 't1', title: 'x', note: '', status: 'open', origin: 'planned', createdAt: 1, updatedAt: 1 }))
  assert.throws(() => taskSchema.parse({ id: 't1', title: 'x', note: '', status: 'open', origin: 'planned', createdAt: 1, updatedAt: 1, completionNote: '', extra: true }))
})
