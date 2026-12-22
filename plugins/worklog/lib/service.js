import { randomUUID } from 'node:crypto'
import { QUADRANTS } from './domain.js'
import { WorklogError } from './errors.js'

function requireObject(value, field = '请求') {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new WorklogError('worklog/invalid-request', `${field}格式不正确。`)
  }
  return value
}

function requireId(value, field = 'id') {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new WorklogError('worklog/invalid-request', `缺少${field}。`)
  }
  return value.trim()
}

function cleanTitle(value, field = '标题', max = 200) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new WorklogError('worklog/invalid-request', `请填写${field}。`)
  }
  const text = value.trim()
  if (text.length > max) {
    throw new WorklogError('worklog/invalid-request', `${field}不能超过 ${max} 个字符。`)
  }
  return text
}

function cleanOptionalText(value, field, max) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') {
    throw new WorklogError('worklog/invalid-request', `${field}格式不正确。`)
  }
  const text = value.trim()
  if (text.length > max) {
    throw new WorklogError('worklog/invalid-request', `${field}不能超过 ${max} 个字符。`)
  }
  return text
}

function cleanTimestamp(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new WorklogError('worklog/invalid-request', `${field}格式不正确。`)
  }
  return Math.floor(value)
}

function cleanQuadrant(value, { optional = false } = {}) {
  if (value === undefined || value === null || value === '') {
    if (optional) return undefined
    throw new WorklogError('worklog/invalid-request', '请选择象限。')
  }
  if (!QUADRANTS.includes(value)) {
    throw new WorklogError('worklog/invalid-request', '象限格式不正确。')
  }
  return value
}

/** Domain service behind the Worklog RPC and page. */
export class WorklogService {
  /**
   * @param {object} options - injected dependencies.
   * @param {{ table: (name: string) => object }} options.domain - opened Worklog storage domain.
   * @param {() => number} [options.now] - clock.
   * @param {() => string} [options.newId] - id factory.
   */
  constructor({ domain, now = () => Date.now(), newId = () => randomUUID() }) {
    this.tasks = domain.table('tasks')
    this.clock = now
    this.idFactory = newId
  }

  now() {
    return this.clock()
  }

  newId() {
    return this.idFactory()
  }

  allTasks() {
    return [...this.tasks.entries()].map(([, task]) => task)
  }

  snapshot() {
    const tasks = this.allTasks().sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id))
    return { tasks }
  }

  getTask(id) {
    const task = this.tasks.get(id)
    if (task === undefined) throw new WorklogError('worklog/not-found', '待办不存在或已删除。')
    return task
  }

  async createTask(input) {
    const data = requireObject(input)
    const quadrant = cleanQuadrant(data.quadrant)
    const title = cleanTitle(data.title)
    const note = cleanOptionalText(data.note, '说明', 2000)
    const timestamp = this.now()
    const task = {
      id: this.newId(),
      title,
      note,
      quadrant,
      status: 'open',
      origin: 'planned',
      createdAt: timestamp,
      updatedAt: timestamp,
      completionNote: '',
    }
    await this.tasks.put(task.id, task)
    return { state: this.snapshot(), taskId: task.id }
  }

  async updateTask(input) {
    const data = requireObject(input)
    const task = this.getTask(requireId(data.id))
    const next = { ...task }
    if ('title' in data) next.title = cleanTitle(data.title)
    if ('note' in data) next.note = cleanOptionalText(data.note, '说明', 2000)
    if ('quadrant' in data) {
      const quadrant = cleanQuadrant(data.quadrant, { optional: true })
      if (quadrant === undefined) {
        if (next.status === 'open') throw new WorklogError('worklog/invalid-request', '进行中的待办必须选择象限。')
        delete next.quadrant
      } else {
        next.quadrant = quadrant
      }
    }
    if ('completionNote' in data) {
      next.completionNote = cleanOptionalText(data.completionNote, '成果 / 证据', 2000)
    }
    if ('completedAt' in data) {
      if (data.completedAt === undefined || data.completedAt === null || data.completedAt === '') {
        if (next.status === 'done') throw new WorklogError('worklog/invalid-request', '已完成事项必须有完成时间。')
        delete next.completedAt
      } else {
        if (next.status === 'open') throw new WorklogError('worklog/invalid-request', '进行中的待办不能设置完成时间。')
        next.completedAt = cleanTimestamp(data.completedAt, '完成时间')
      }
    }
    next.updatedAt = this.now()
    await this.tasks.put(next.id, next)
    return { state: this.snapshot() }
  }

  async completeTask(input) {
    const data = requireObject(input)
    const task = this.getTask(requireId(data.id))
    if (task.status === 'done') return { state: this.snapshot() }
    const completedAt = data.completedAt === undefined || data.completedAt === null
      ? this.now()
      : cleanTimestamp(data.completedAt, '完成时间')
    const completionNote = 'completionNote' in data
      ? cleanOptionalText(data.completionNote, '成果 / 证据', 2000)
      : (task.completionNote ?? '')
    const next = { ...task, status: 'done', completedAt, completionNote, updatedAt: this.now() }
    await this.tasks.put(next.id, next)
    return { state: this.snapshot() }
  }

  async reopenTask(input) {
    const data = requireObject(input)
    const task = this.getTask(requireId(data.id))
    if (task.status === 'open') return { state: this.snapshot() }
    const quadrant = cleanQuadrant(data.quadrant, { optional: true }) ?? task.quadrant ?? 'q2'
    const next = { ...task, status: 'open', quadrant, completionNote: '', updatedAt: this.now() }
    delete next.completedAt
    await this.tasks.put(next.id, next)
    return { state: this.snapshot() }
  }

  async deleteTask(input) {
    const data = requireObject(input)
    const removed = await this.tasks.delete(requireId(data.id))
    if (!removed) throw new WorklogError('worklog/not-found', '待办不存在或已删除。')
    return { state: this.snapshot() }
  }

}
