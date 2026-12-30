const QUADRANT_VALUES = ['q1', 'q2', 'q3', 'q4']
const STATUS_VALUES = ['open', 'done', 'all']

function localDateString(ms) {
  const date = new Date(ms)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return year + '-' + month + '-' + day
}

function taskSummary(task) {
  return {
    id: task.id,
    task: task.title,
    details: task.note === undefined ? '' : task.note,
    quadrant: task.quadrant === undefined ? '' : task.quadrant,
    status: task.status,
    origin: task.origin,
    completedAt: typeof task.completedAt === 'number' ? localDateString(task.completedAt) : '',
    outcome: task.completionNote === undefined ? '' : task.completionNote,
  }
}

const taskSummaryProperties = {
  id: { type: 'string' },
  task: { type: 'string' },
  details: { type: 'string' },
  quadrant: { type: 'string' },
  status: { type: 'string' },
  origin: { type: 'string' },
  completedAt: { type: 'string' },
  outcome: { type: 'string' },
}

const taskSummaryRequired = ['id', 'task', 'details', 'quadrant', 'status', 'origin', 'completedAt', 'outcome']

function textBlock(text) {
  return [{ type: 'text', text }]
}

/**
 * Build the model-callable Worklog tools over one Worklog service instance.
 * @param {import('./service.js').WorklogService} service - Worklog domain service.
 * @returns {object[]} tool definitions for ctx.tools.register.
 */
export function createWorklogToolDefinitions(service) {
  return [
    {
      name: 'worklog_add_task',
      description: '向 Worklog 添加一个待办任务。task 是任务内容（必填）；details 是可选详情；quadrant 可选，默认 q4（不重要不紧急）。',
      parameters: {
        type: 'object',
        properties: {
          task: { type: 'string', description: '任务内容（必填）。' },
          details: { type: 'string', description: '任务详情（可选）。' },
          quadrant: { type: 'string', enum: QUADRANT_VALUES, description: '象限：q1 重要且紧急，q2 重要不紧急，q3 紧急不重要，q4 不重要不紧急；默认 q4。' },
        },
        required: ['task'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            task: { type: 'string' },
            details: { type: 'string' },
            quadrant: { type: 'string' },
          },
          required: ['id', 'task', 'details', 'quadrant'],
          additionalProperties: false,
        },
        render: (_args, value) => textBlock('已添加任务「' + value.task + '」（象限 ' + value.quadrant + '，id: ' + value.id + '）。'),
      },
      execute: async (args) => {
        const result = await service.createTask({
          title: args.task,
          note: args.details === undefined ? '' : args.details,
          quadrant: args.quadrant === undefined ? 'q4' : args.quadrant,
        })
        const task = result.state.tasks.find(item => item.id === result.taskId)
        return {
          id: result.taskId,
          task: task === undefined ? args.task : task.title,
          details: task === undefined ? '' : task.note,
          quadrant: task === undefined || task.quadrant === undefined ? 'q4' : task.quadrant,
        }
      },
    },
    {
      name: 'worklog_list_tasks',
      description: '列出 Worklog 中的任务，可按状态（open/done/all，默认 all）和象限过滤。返回任务 id、内容、详情、象限、状态、完成日期和成果/证据。',
      parameters: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: STATUS_VALUES, description: '按状态过滤：open、done 或 all；默认 all。' },
          quadrant: { type: 'string', enum: QUADRANT_VALUES, description: '按象限过滤（可选）。' },
        },
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: {
            count: { type: 'integer' },
            tasks: {
              type: 'array',
              items: {
                type: 'object',
                properties: taskSummaryProperties,
                required: taskSummaryRequired,
                additionalProperties: false,
              },
            },
          },
          required: ['count', 'tasks'],
          additionalProperties: false,
        },
        render: (_args, value) => {
          if (value.tasks.length === 0) return textBlock('没有符合条件的任务。')
          const lines = value.tasks.map(item => {
            const quadrant = item.quadrant === '' ? '' : '][' + item.quadrant
            const details = item.details === '' ? '' : ' — ' + item.details
            const outcome = item.outcome === '' ? '' : '（成果/证据：' + item.outcome + '）'
            return '- [' + item.status + quadrant + '] ' + item.task + details + outcome + ' (id: ' + item.id + ')'
          })
          return textBlock('共 ' + value.count + ' 个任务：\n' + lines.join('\n'))
        },
      },
      execute: async (args) => {
        const status = args.status === undefined ? 'all' : args.status
        const tasks = service.snapshot().tasks
          .filter(task => status === 'all' || task.status === status)
          .filter(task => args.quadrant === undefined || task.quadrant === args.quadrant)
          .map(taskSummary)
        return { count: tasks.length, tasks }
      },
    },
    {
      name: 'worklog_complete_task',
      description: '把指定 id 的 Worklog 待办标记为已完成。',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: '任务 id。' } },
        required: ['id'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: { id: { type: 'string' }, status: { type: 'string' } },
          required: ['id', 'status'],
          additionalProperties: false,
        },
        render: (_args, value) => textBlock('任务 ' + value.id + ' 已标记为已完成。'),
      },
      execute: async (args) => {
        await service.completeTask({ id: args.id })
        return { id: args.id, status: 'done' }
      },
    },
    {
      name: 'worklog_delete_task',
      description: '按 id 删除一个 Worklog 任务（待办或已完成事项）。',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: '任务 id。' } },
        required: ['id'],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: 'object',
          properties: { id: { type: 'string' }, deleted: { type: 'boolean' } },
          required: ['id', 'deleted'],
          additionalProperties: false,
        },
        render: (_args, value) => textBlock('已删除任务 ' + value.id + '。'),
      },
      execute: async (args) => {
        await service.deleteTask({ id: args.id })
        return { id: args.id, deleted: true }
      },
    },
  ]
}
