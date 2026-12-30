import { apply as applyCore } from '../lib/index.js'

export function createHarness() {
  const globalCommands = new Map()
  const tools = new Map()
  const listeners = new Map()
  const runs = []
  const requests = []
  const activations = []
  const jobs = []
  const messages = []
  const disposers = []
  const events = []
  const warnings = []
  const agents = []
  const scoped = new Map()
  const promptSections = new Map()
  const agent = {
    id: 'session-test',
    session: { id: 'session-test', append(type, data) { events.push({ type, data }) } },
    followup(message) { messages.push(message) },
  }
  agent.ctx = {
    async inject(_dependencies, callback) { return callback(this) },
    systemPrompt: {
      section(definition) {
        const entries = promptSections.get(agent) ?? []
        if (entries.some(entry => entry.name === definition.name)) throw new Error(`section "${definition.name}" is already registered`)
        entries.push(definition)
        promptSections.set(agent, entries)
        return () => promptSections.set(agent, entries.filter(entry => entry !== definition))
      },
      getSectionOrder(name) {
        if (name !== 'TOOL_SUBAGENT') throw new Error(`unexpected section order: ${name}`)
        return 2800
      },
    },
    commands: {
      register(definition) {
        const entries = scoped.get(agent) ?? new Map()
        scoped.set(agent, entries)
        if (entries.has(definition.name)) throw new Error(`scoped command "${definition.name}" is already registered`)
        entries.set(definition.name, definition)
        return () => entries.delete(definition.name)
      },
    },
  }
  let nextChild = 0
  const subagents = {
    maxActiveSubagents: 8,
    async startActivation(spec) {
      const index = ++nextChild
      const activation = {
        childId: `child-${index}`,
        name: `agent-${index}`,
        messageId: `message-${index}`,
        disposed: false,
        result: Promise.resolve({ stopReason: 'completed', output: [{ type: 'text', text: 'agent result' }] }),
        async dispose() { activation.disposed = true },
      }
      activations.push({ spec, activation })
      return activation
    },
  }
  const ptcRuntime = {
    programFormat: 'function-body',
    sandboxMode: 'workspace-write',
    resolve(request) {
      requests.push(request)
      return { ...request, cwd: request.cwd ?? '/project', timeoutMs: request.timeoutMs === undefined ? null : request.timeoutMs }
    },
    async run(spec) {
      runs.push({ spec })
      if (spec.signal?.aborted) return { value: undefined, output: [], error: { kind: 'abort', message: 'aborted' } }
      const namespaces = {}
      for (const namespace of spec.bindings ?? []) {
        namespaces[namespace.global] = Object.fromEntries(Object.entries(namespace.functions)
          .map(([name, fn]) => [name, async args => fn(args, spec.signal)]))
      }
      try {
        const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
        const execute = new AsyncFunction('workflowHost', spec.program)
        const value = await execute(namespaces.workflowHost)
        return { value, output: [] }
      } catch (error) {
        return { value: undefined, output: [], error: { kind: 'exception', message: error instanceof Error ? error.message : String(error) } }
      }
    },
  }
  const registry = entries => ({
    register(definition) {
      if (entries.has(definition.name)) throw new Error(`command "${definition.name}" is already registered`)
      entries.set(definition.name, definition)
      return () => entries.delete(definition.name)
    },
  })
  const ctx = {
    agents: { list: () => agents },
    commands: {
      ...registry(globalCommands),
      list(receivingAgent) {
        return [...new Map([...globalCommands, ...(scoped.get(receivingAgent) ?? [])]).values()]
          .sort((left, right) => left.name < right.name ? -1 : 1)
      },
      find(receivingAgent, name) {
        return scoped.get(receivingAgent)?.get(name) ?? globalCommands.get(name)
      },
    },
    tools: registry(tools),
    workingDirectory: { cwd: '/project', async ensure() { return this.cwd } },
    jobs: { start(spec) {
      const job = {
        id: `workflow-test-${jobs.length + 1}`,
        output: [],
        updateProgress(text) { this.progress = text },
        append(text) { this.output.push(text) },
      }
      const hooks = spec.run(job)
      jobs.push({ spec, job, hooks })
      return job.id
    } },
    ptcRuntime,
    subagents,
    provide(name, value) { this[name] = value; return () => { delete this[name] } },
    effect(contribute) { disposers.push(contribute()) },
    logger: { warn(message) { warnings.push(message) } },
    on(event, listener) {
      const entries = listeners.get(event) ?? new Set()
      listeners.set(event, entries)
      entries.add(listener)
      const dispose = () => entries.delete(listener)
      disposers.push(dispose)
      return dispose
    },
    emit(event, ...args) {
      for (const listener of listeners.get(event) ?? []) listener(...args)
    },
  }
  const activateAgent = async () => {
    if (!agents.includes(agent)) agents.push(agent)
    for (const listener of listeners.get('agent/created') ?? []) await listener({ agent, source: 'startup' })
  }
  const dispose = () => {
    for (const undo of [...disposers].reverse()) {
      if (typeof undo === 'function') undo()
    }
  }
  const command = name => ctx.commands.find(agent, name)
  const assemble = receivingAgent => (promptSections.get(receivingAgent) ?? [])
    .map(section => ({ ...section, text: typeof section.text === 'function' ? section.text() : section.text }))
    .filter(section => section.text.length > 0)
  return {
    ctx, agent, agents, globalCommands, scoped, tools, runs, requests, activations, jobs, messages, events, warnings,
    listeners, disposers, ptcRuntime, subagents, activateAgent, dispose, command, assemble,
  }
}

export function applyPlugins(ctx) {
  applyCore(ctx)
}

export const execution = agent => ({
  agent,
  signal: new AbortController().signal,
  callId: 'call-test',
  rootCallId: 'root-test',
})

export function registerWorkflow(ctx, overrides = {}) {
  return ctx.workflows.register({
    name: 'example',
    description: 'Example workflow',
    script: 'return { ok: true }',
    ...overrides,
  })
}
