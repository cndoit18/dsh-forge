import { randomUUID } from 'node:crypto'
import { startWorkflowRun } from './engine.js'

const DEFAULT_MAX_ACTIVE_SUBAGENTS = 8

function resolveMaxActiveSubagents(ctx) {
  const live = ctx.subagents?.maxActiveSubagents
  if (Number.isSafeInteger(live) && live > 0) return live
  const configured = ctx.get?.('settings')?.describe()
    .find(descriptor => descriptor.ns === 'subagent')?.value?.maxActiveSubagents
  return Number.isSafeInteger(configured) && configured > 0
    ? configured
    : DEFAULT_MAX_ACTIVE_SUBAGENTS
}

// Shadow the guest's agent() hook with a FIFO semaphore so nested parallel()
// and pipeline() calls share one run-wide ceiling and a settled agent transfers
// its slot to the next waiter.
function limitSubagentConcurrency(script, limit) {
  return `return (async agent => {
${script}
})((originalAgent => {
  const limit = ${JSON.stringify(limit)}
  let active = 0
  const waiting = []
  return async (...args) => {
    if (active >= limit || waiting.length > 0) {
      await new Promise(resolve => waiting.push(resolve))
    } else {
      active++
    }
    try {
      return await originalAgent(...args)
    } finally {
      const next = waiting.shift()
      if (next === undefined) active--
      else next()
    }
  }
})(agent))`
}

function workflowMeta(definition) {
  return {
    name: definition.name,
    description: definition.description,
    ...definition.whenToUse === undefined ? {} : { whenToUse: definition.whenToUse },
    ...definition.phases === undefined ? {} : { phases: definition.phases },
  }
}

/** Own the Job, Session recording, and engine-run lifetime for workflows. */
export class WorkflowRunner {
  constructor(ctx, workflows) {
    this.ctx = ctx
    this.workflows = workflows
  }

  async start({ name, input = '', parent, toolCall, recordsRun = true, signal }) {
    if (parent === undefined) throw new Error('workflow requires a calling agent')
    const cwd = await this.ctx.workingDirectory.ensure(parent, signal)
    const definition = await this.workflows.get(name, { cwd, signal })
    if (definition === undefined) throw new Error(`Unknown workflow: ${name}`)
    const text = input.trimStart()
    if (definition.input?.required === true && text.trim() === '') {
      throw new Error(`/${name} requires input. ${definition.input.hint}`)
    }
    signal?.throwIfAborted()
    const args = definition.createArgs?.(text) ?? { input: text }
    const runId = randomUUID()
    const meta = workflowMeta(definition)
    let run
    const jobId = this.ctx.jobs.start({
      kind: 'workflow',
      label: name,
      owner: parent.id,
      ...toolCall === undefined ? {} : { toolCall },
      run: job => {
        const session = parent.session
        let recording = recordsRun
        const appendRecord = (type, data) => {
          if (!recording) return
          try {
            session.append(type, data)
          } catch (error) {
            recording = false
            this.ctx.logger.warn(`dsh-workflow: disabled workflow record after ${type} append failed: ${String(error)}`)
          }
        }
        const observer = {
          phase: (title) => {
            job.updateProgress(title)
            job.append(`▸ ${title}\n`, { channel: 'log' })
          },
          log: (message) => {
            job.append(`${message}\n`, { channel: 'log' })
          },
          agentStart: (info) => {
            appendRecord('tool-workflow/agent-start', { runId, ...info })
          },
          agentEnd: (info) => {
            appendRecord('tool-workflow/agent-end', { runId, seq: info.seq, outcome: info.outcome })
          },
        }
        run = startWorkflowRun(this.ctx, {
          id: runId,
          meta,
          script: limitSubagentConcurrency(definition.script, resolveMaxActiveSubagents(this.ctx)),
          args,
          parent,
          observer,
        })
        appendRecord('tool-workflow/run-start', { runId, name: meta.name })
        return {
          cancel: reason => run.cancel(reason ?? 'Workflow job stopped'),
          done: run.result.then(async (result) => {
            try {
              if (result.stopReason === 'cancelled') return { status: 'killed' }
              if (result.stopReason !== 'completed') {
                return { status: 'failed', detail: `/${name} failed: ${result.error ?? result.stopReason}` }
              }
              return {
                status: 'completed',
                result: typeof result.value === 'string' ? result.value : JSON.stringify(result.value, null, 2) ?? 'null',
              }
            } finally {
              try {
                await run.dispose()
              } catch (error) {
                this.ctx.logger.warn(`dsh-workflow: workflow ${runId} dispose failed: ${String(error)}`)
              } finally {
                appendRecord('tool-workflow/run-end', { runId, stopReason: result.stopReason })
              }
            }
          }),
        }
      },
    })
    return { name, runId, jobId }
  }
}
