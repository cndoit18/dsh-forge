import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { parseWorkflowSource } from '@dshforge/workflow/source'
import { applyPlugins, createHarness, execution } from '../../workflow/tests/harness.js'
import { apply, inject, name } from '../lib/index.js'

async function setup() {
  const harness = createHarness()
  applyPlugins(harness.ctx)
  apply(harness.ctx)
  await harness.activateAgent()
  return harness
}

test('slash commands queue a visible user message before any workflow starts', async () => {
  const { agent, command, runs, jobs, messages, events, assemble } = await setup()
  const result = await command('deep-research').handler({ agent, commandId: 'command-test', rawInput: ' Compare DSH Skills and Workflows', signal: new AbortController().signal })
  assert.deepEqual(result, { kind: 'success', text: '工作流已提交，等待 Agent 启动。' })
  assert.equal(name, 'devflow')
  assert.deepEqual(inject, ['workflows'])
  assert.equal(runs.length, 0)
  assert.equal(jobs.length, 0)
  assert.equal(messages.length, 1)
  assert.equal(messages[0].role, 'user')
  assert.deepEqual(messages[0].source, { kind: 'workflow', name: 'deep-research', commandId: 'command-test' })
  assert.equal(events.some(event => event.type === 'workflow/command'), false)
  assert.ok(messages[0].id)
  assert.equal(messages[0].content[0].text, '/deep-research Compare DSH Skills and Workflows')
  assert.match(assemble(agent)[0].text, /<available_workflows>/)
  assert.ok(assemble(agent)[0].text.includes('/deep-research'))
  assert.equal(command('deep-research').recordInput, undefined)
})

test('the generic model tool publishes an owned job immediately while its workflow is pending', async () => {
  const { ctx, agent, tools, runs, jobs, events, ptcRuntime } = await setup()
  const pending = Promise.withResolvers()
  let captured
  ptcRuntime.run = spec => { captured = spec; runs.push({ spec }); return pending.promise }
  const abort = new AbortController()
  const exec = { ...execution(agent), signal: abort.signal }
  const tool = tools.get('run_workflow')
  const result = await tool.execute({ name: 'deep-research', input: 'question' }, exec)
  assert.equal(result.name, 'deep-research')
  assert.equal(result.jobId, 'workflow-test-1')
  assert.equal(typeof result.runId, 'string')
  assert.equal(captured.cwd, '/project')
  assert.equal(captured.timeoutMs, null)
  assert.ok(captured.signal instanceof AbortSignal)
  assert.match(captured.program, /const VOTES_PER_CLAIM = 3/)
  assert.match(captured.program, /phase\(["']Scope["']\)/)
  assert.ok(captured.program.includes('const args = {"question":"question"};'))
  assert.equal(jobs[0].spec.owner, agent.id)
  assert.deepEqual(jobs[0].spec.toolCall, { callId: 'call-test', rootCallId: 'root-test' })
  assert.equal(captured.signal.aborted, false)
  abort.abort()
  assert.equal(captured.signal.aborted, false)
  assert.match(tool.output.render({}, result)[0].text, /workflow-test-1/)
  pending.resolve({ stopReason: 'completed', value: { ok: true } })
  assert.deepEqual(await jobs[0].hooks.done, { status: 'completed', result: '{\n  "ok": true\n}' })
  assert.ok(events.some(event => event.type === 'tool-workflow/run-end' && event.data.stopReason === 'completed'))
  assert.ok(ctx.workflows)
})

test('job cancellation reaches the workflow and settlement releases it', async () => {
  const { agent, tools, jobs, events, ptcRuntime } = await setup()
  ptcRuntime.run = spec => new Promise(resolve => {
    spec.signal.addEventListener('abort', () => resolve({ value: undefined, output: [], error: { kind: 'abort', message: 'aborted' } }), { once: true })
  })
  await tools.get('run_workflow').execute({ name: 'deep-research', input: 'question' }, execution(agent))
  jobs[0].hooks.cancel('user stopped research')
  assert.deepEqual(await jobs[0].hooks.done, { status: 'killed' })
  assert.ok(events.some(event => event.type === 'tool-workflow/run-end' && event.data.stopReason === 'cancelled'))
})

test('live phases and narration reach the owned job', async () => {
  const { ctx, agent, tools, jobs } = await setup()
  ctx.workflows.register({
    name: 'progress-demo', description: 'Progress demo',
    script: `phase('Scope')\nlog('Searching sources')\nreturn 'done'`,
  })
  await tools.get('run_workflow').execute({ name: 'progress-demo', input: '' }, execution(agent))
  assert.deepEqual(await jobs[0].hooks.done, { status: 'completed', result: 'done' })
  assert.equal(jobs[0].job.progress, 'Scope')
  assert.deepEqual(jobs[0].job.output, ['▸ Scope\n', 'Searching sources\n'])
})

test('command menu copy and input hints remain Chinese', async () => {
  const { ctx, agent } = await setup()
  const bundled = ['deep-research', 'batch', 'init', 'review', 'simplify', 'security-review', 'debug', 'run', 'verify']
  for (const name of bundled) {
    const definition = ctx.commands.find(agent, name)
    assert.match(definition.description, /[\u3400-\u9fff]/)
    assert.match(definition.input.hint, /[\u3400-\u9fff]/)
  }
})

test('unknown names are not registered or exposed as workflows', async () => {
  const { agent, command, tools, runs } = await setup()
  assert.equal(command('skillopt'), undefined)
  await assert.rejects(tools.get('run_workflow').execute({ name: 'skillopt', input: 'target' }, execution(agent)), /Unknown workflow: skillopt/)
  assert.equal(runs.length, 0)
})

test('workflow source uses readable Unicode in comments and printable strings', async () => {
  const source = await readFile(new URL('../workflows/deep-research.js', import.meta.url), 'utf8')
  const comments = source.split('\n').filter(line => line.trimStart().startsWith('//'))
  assert.ok(!comments.some(line => /\\u[0-9a-fA-F]{4}/.test(line)))
  assert.ok(!/\\(?:xB7|u00B7|u2014|u2026|u2192|u2265|u2713|u2717)/i.test(source))
})

test('empty commands fail before starting a workflow', async () => {
  const { agent, command, tools, runs, messages } = await setup()
  const result = await command('deep-research').handler({ agent, rawInput: ' ', signal: new AbortController().signal })
  assert.equal(result.kind, 'error')
  await assert.rejects(tools.get('run_workflow').execute({ name: 'deep-research', input: ' ' }, execution(agent)), /requires input/)
  assert.equal(messages.length, 0)
  assert.equal(runs.length, 0)
})

test('an aborted slash command does not queue a user message', async () => {
  const { agent, command, runs, jobs, messages } = await setup()
  const abort = new AbortController()
  abort.abort()
  await assert.rejects(command('deep-research').handler({ agent, rawInput: 'question', signal: abort.signal }), { name: 'AbortError' })
  assert.equal(messages.length, 0)
  assert.equal(jobs.length, 0)
  assert.equal(runs.length, 0)
})

test('cancellation during script loading prevents tool jobs', async () => {
  const { agent, tools, runs, jobs } = await setup()
  const abort = new AbortController()
  const pending = tools.get('run_workflow').execute({ name: 'deep-research', input: 'question' }, { ...execution(agent), signal: abort.signal })
  abort.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  assert.equal(jobs.length, 0)
  assert.equal(runs.length, 0)
})

test('workflow failure and cancellation become terminal job outcomes and record settlement', async () => {
  for (const stopReason of ['error', 'cancelled']) {
    const { agent, tools, jobs, events, ptcRuntime } = await setup()
    if (stopReason === 'error') {
      ptcRuntime.run = async () => ({ value: undefined, output: [], error: { kind: 'exception', message: 'scope stopped' } })
    } else {
      ptcRuntime.run = spec => new Promise(resolve => {
        spec.signal.addEventListener('abort', () => resolve({ value: undefined, output: [], error: { kind: 'abort', message: 'aborted' } }), { once: true })
      })
    }
    await tools.get('run_workflow').execute({ name: 'deep-research', input: 'target' }, execution(agent))
    if (stopReason === 'cancelled') jobs[0].hooks.cancel('stop')
    const outcome = await jobs[0].hooks.done
    assert.equal(outcome.status, stopReason === 'cancelled' ? 'killed' : 'failed')
    if (stopReason === 'error') assert.match(outcome.detail, /scope stopped/)
    assert.ok(events.some(event => event.type === 'tool-workflow/run-end' && event.data.stopReason === stopReason))
  }
})

test('child dispose failure preserves the result and releases run state', async () => {
  const { ctx, agent, tools, jobs, events, warnings, subagents } = await setup()
  const start = subagents.startActivation
  subagents.startActivation = async spec => {
    const activation = await start(spec)
    activation.dispose = async () => { throw new Error('dispose failed') }
    return activation
  }
  ctx.workflows.register({
    name: 'child-demo', description: 'Child demo',
    script: `return await agent('hello')`,
  })
  await tools.get('run_workflow').execute({ name: 'child-demo', input: '' }, execution(agent))
  assert.deepEqual(await jobs[0].hooks.done, { status: 'completed', result: 'agent result' })
  assert.ok(events.some(event => event.type === 'tool-workflow/run-end' && event.data.stopReason === 'completed'))
  assert.ok(warnings.some(message => message.includes('child dispose failed')))
  const eventCount = events.length
  ctx.emit('workflow/agent-start', { id: 'run-test-1' }, { seq: 1, label: 'late', childId: 'child' })
  assert.equal(events.length, eventCount)
  ctx.emit('workflow/log', { id: 'run-test-1' }, 'late log')
  assert.equal(jobs[0].job.output.length, 0)
})

test('all development commands queue messages and use their packaged workflows', async () => {
  const { agent, command, tools, runs, jobs, messages } = await setup()
  for (const [index, name] of ['batch', 'init', 'review', 'simplify', 'security-review', 'debug', 'run', 'verify'].entries()) {
    const input = ['init', 'review'].includes(name) ? '' : 'target'
    const started = await command(name).handler({ agent, commandId: `command-${name}`, rawInput: input, signal: new AbortController().signal })
    assert.deepEqual(started, { kind: 'success', text: '工作流已提交，等待 Agent 启动。' })
    assert.equal(messages.length, index + 1)
    assert.equal(messages.at(-1).content[0].text, '/' + name + (input ? ' ' + input : ''))
    assert.equal(runs.length, index)
    const result = await tools.get('run_workflow').execute({ name, input }, execution(agent))
    assert.equal(result.name, name)
    await jobs.at(-1).hooks.done
    const expectedArgs = JSON.stringify(name === 'deep-research' ? { question: input } : { instruction: input })
    assert.ok(runs.at(-1).spec.program.includes(`const args = ${expectedArgs};`))
  }
})

test('review defaults to low only when no recognized strength is supplied', async () => {
  const source = await readFile(new URL('../workflows/review.js', import.meta.url), 'utf8')
  const { script } = parseWorkflowSource(source, 'review.js')
  const run = async instruction => {
    const prompts = []
    await runInNewContext(`(async () => { ${script}
 })()`, { args: { instruction }, phase() {}, async agent(prompt) { prompts.push(prompt); return 'reviewed' } })
    return prompts[0]
  }
  assert.match(await run(''), /Review strength: low\./)
  assert.match(await run('src/index.js'), /Review strength: low\./)
  assert.match(await run('max'), /Review strength: max\./)
})

test('unloading removes generated slash commands, model tool, and progress listeners', async () => {
  const { ctx, agent, tools, listeners, dispose, assemble } = await setup()
  assert.equal(ctx.commands.list(agent).filter(command => command.name !== 'workflows').length, 9)
  assert.equal(tools.size, 1)
  dispose()
  assert.equal(ctx.commands.list(agent).length, 0)
  assert.equal(tools.size, 0)
  assert.deepEqual(assemble(agent), [])
  for (const entries of listeners.values()) assert.equal(entries.size, 0)
})
