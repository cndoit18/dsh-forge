import { assertObjectJsonSchema, validateJsonSchemaValue } from './schema.js'

const DEFAULT_SUBAGENT_PROVIDER = 'spawn'
const MAX_TOTAL_AGENTS = 1000
const MAX_ITEMS_PER_CALL = 4096
const AGENT_OPTION_KEYS = ['label', 'phase', 'schema', 'provider', 'model']
const DEFERRED_AGENT_OPTION_KEYS = ['effort', 'isolation', 'agentType']

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function renderThrown(error) {
  try {
    if (typeof error?.stack === 'string' && error.stack.length > 0) return error.stack
    if (typeof error?.message === 'string' && error.message.length > 0) return error.message
    return String(error)
  } catch {
    return '[unrenderable thrown value]'
  }
}

function extractText(output) {
  if (!Array.isArray(output)) return ''
  return output
    .filter(block => block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('')
}

function jsonCandidates(text) {
  const candidates = []
  const trimmed = text.trim()
  if (trimmed !== '') candidates.push(trimmed)
  for (const match of text.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
    const value = match[1].trim()
    if (value !== '' && !candidates.includes(value)) candidates.push(value)
  }
  for (let start = 0; start < text.length; start++) {
    const first = text[start]
    if (first !== '{' && first !== '[') continue
    const stack = [first === '{' ? '}' : ']']
    let inString = false
    let escaped = false
    for (let index = start + 1; index < text.length; index++) {
      const char = text[index]
      if (inString) {
        if (escaped) escaped = false
        else if (char === '\\') escaped = true
        else if (char === '"') inString = false
        continue
      }
      if (char === '"') { inString = true; continue }
      if (char === '{') stack.push('}')
      else if (char === '[') stack.push(']')
      else if (char === '}' || char === ']') {
        if (stack.pop() !== char) break
        if (stack.length === 0) {
          const value = text.slice(start, index + 1)
          if (!candidates.includes(value)) candidates.push(value)
          break
        }
      }
    }
  }
  return candidates
}

function parseStructured(text, schema) {
  for (const candidate of jsonCandidates(text)) {
    let value
    try { value = JSON.parse(candidate) } catch { continue }
    if (validateJsonSchemaValue(schema, value).length === 0) return value
  }
  return undefined
}

function buildGuestProgram(script, args, maxTotalAgents, maxItemsPerCall) {
  return [
    'const __host = workflowHost;',
    `const args = ${JSON.stringify(args ?? {})};`,
    `const __MAX_TOTAL_AGENTS = ${maxTotalAgents};`,
    `const __MAX_ITEMS_PER_CALL = ${maxItemsPerCall};`,
    'class __WorkflowError extends Error {',
    '  constructor(message) { super(message); this.name = "WorkflowError"; this.fatal = true; }',
    '}',
    'function __renderError(error) {',
    '  try {',
    '    if (error && typeof error.message === "string" && error.message.length > 0) return error.message;',
    '    return String(error);',
    '  } catch { return "[unrenderable error]"; }',
    '}',
    'function __wrapHostError(prefix, error) { return new __WorkflowError(prefix + ": " + __renderError(error)); }',
    'function __defaultLabel(prompt) {',
    '  const newline = prompt.indexOf("\\n");',
    '  const line = newline === -1 ? prompt : prompt.slice(0, newline);',
    '  return line.length <= 48 ? line : line.slice(0, 47) + "…";',
    '}',
    'let __started = 0;',
    'let __currentPhase;',
    'let __progressError;',
    'let __progressChain = Promise.resolve();',
    'function __sendProgress(event) {',
    '  __progressChain = __progressChain.then(() => __host.progress(event)).catch(error => {',
    '    if (__progressError === undefined) __progressError = error;',
    '  });',
    '}',
    'function __readAgentOptions(rawOpts) {',
    '  if (rawOpts === undefined) return {};',
    '  if (rawOpts === null || typeof rawOpts !== "object" || Array.isArray(rawOpts)) throw new __WorkflowError("agent() options must be an object");',
    '  const opts = {};',
    '  for (const key of Object.keys(rawOpts)) {',
    `    if (!${JSON.stringify(AGENT_OPTION_KEYS)}.includes(key)) {`,
    `      if (${JSON.stringify(DEFERRED_AGENT_OPTION_KEYS)}.includes(key)) throw new __WorkflowError('agent() option "' + key + '" is deferred and not supported by this engine (supported: label, phase, schema, provider, model)');`,
    '      throw new __WorkflowError("agent() option \\"" + key + "\\" is not recognized (supported: label, phase, schema, provider, model)");',
    '    }',
    '    const value = rawOpts[key];',
    '    if (value === undefined) continue;',
    '    if (key === "schema") {',
    '      if (value === null || typeof value !== "object" || Array.isArray(value)) throw new __WorkflowError("agent() schema must be an object");',
    '    } else if (typeof value !== "string") {',
    '      throw new __WorkflowError("agent() option \\"" + key + "\\" must be a string");',
    '    }',
    '    opts[key] = value;',
    '  }',
    '  return opts;',
    '}',
    'const phase = title => {',
    '  if (typeof title !== "string" || title.length === 0) throw new __WorkflowError("phase() requires a non-empty title string");',
    '  __currentPhase = title;',
    '  __sendProgress({ type: "phase", title });',
    '};',
    'const log = message => {',
    '  if (typeof message !== "string") throw new __WorkflowError("log() requires a message string");',
    '  __sendProgress({ type: "log", message });',
    '};',
    'const agent = async (rawPrompt, rawOpts) => {',
    '  if (typeof rawPrompt !== "string" || rawPrompt.length === 0) throw new __WorkflowError("agent() requires a non-empty prompt string");',
    '  const opts = __readAgentOptions(rawOpts);',
    '  if (__started >= __MAX_TOTAL_AGENTS) throw new __WorkflowError("this run reached its total agent cap (" + __MAX_TOTAL_AGENTS + ") — a runaway-loop backstop; raise the applicable maxTotalAgents limit if the scale is intentional");',
    '  __started += 1;',
    '  const seq = __started;',
    '  const label = opts.label ?? __defaultLabel(rawPrompt);',
    '  const agentPhase = opts.phase ?? __currentPhase;',
    '  let child;',
    '  try {',
    '    child = await __host.startChild({',
    '      prompt: rawPrompt, label,',
    '      ...(agentPhase === undefined ? {} : { phase: agentPhase }),',
    '      ...(opts.schema === undefined ? {} : { schema: opts.schema }),',
    '      ...(opts.provider === undefined ? {} : { provider: opts.provider }),',
    '      ...(opts.model === undefined ? {} : { model: opts.model }),',
    '    });',
    '  } catch (error) { throw __wrapHostError("agent() could not start a child", error); }',
    '  const info = { seq, label, ...(agentPhase === undefined ? {} : { phase: agentPhase }), childId: child.childId };',
    '  __sendProgress({ type: "agent-start", info });',
    '  try {',
    '    let result;',
    '    try { result = await __host.childResult({ callId: child.callId }); }',
    '    catch (error) {',
    '      __sendProgress({ type: "agent-end", info: { ...info, outcome: "failed" } });',
    '      throw __wrapHostError("child agent run failed", error);',
    '    }',
    '    if (result.stopReason !== "completed") {',
    '      __sendProgress({ type: "agent-end", info: { ...info, outcome: "failed" } });',
    '      return null;',
    '    }',
    '    if (opts.schema !== undefined) {',
    '      if (result.structured === undefined) {',
    '        __sendProgress({ type: "agent-end", info: { seq, outcome: "failed" } });',
    '        return null;',
    '      }',
    '      __sendProgress({ type: "agent-end", info: { ...info, outcome: "completed" } });',
    '      return result.structured;',
    '    }',
    '    __sendProgress({ type: "agent-end", info: { ...info, outcome: "completed" } });',
    '    return result.text;',
    '  } finally {',
    '    await __host.disposeChild({ callId: child.callId });',
    '  }',
    '};',
    'const __isFatal = error => error instanceof __WorkflowError && error.fatal === true;',
    'const parallel = async thunks => {',
    '  if (!Array.isArray(thunks)) throw new __WorkflowError("parallel() requires an array of zero-argument functions");',
    '  if (thunks.length > __MAX_ITEMS_PER_CALL) throw new __WorkflowError("parallel() received " + thunks.length + " items — over the per-call cap (" + __MAX_ITEMS_PER_CALL + "); split the work or raise maxItemsPerCall in the engine config");',
    '  const list = thunks.map((thunk, index) => {',
    '    if (typeof thunk !== "function") throw new __WorkflowError("parallel() item " + index + " is not a function");',
    '    return thunk;',
    '  });',
    '  return Promise.all(list.map(async thunk => {',
    '    try { return await thunk(); }',
    '    catch (error) { if (__isFatal(error)) throw error; return null; }',
    '  }));',
    '};',
    'const pipeline = async (items, ...stages) => {',
    '  if (!Array.isArray(items)) throw new __WorkflowError("pipeline() requires an items array");',
    '  if (items.length > __MAX_ITEMS_PER_CALL) throw new __WorkflowError("pipeline() received " + items.length + " items — over the per-call cap (" + __MAX_ITEMS_PER_CALL + "); split the work or raise maxItemsPerCall in the engine config");',
    '  if (stages.length === 0) throw new __WorkflowError("pipeline() requires at least one stage function");',
    '  stages.forEach((stage, index) => {',
    '    if (typeof stage !== "function") throw new __WorkflowError("pipeline() stage " + index + " is not a function");',
    '  });',
    '  return Promise.all(items.map(async (item, index) => {',
    '    let value = item;',
    '    try {',
    '      for (const stage of stages) value = await stage(value, item, index);',
    '      return value;',
    '    } catch (error) { if (__isFatal(error)) throw error; return null; }',
    '  }));',
    '};',
    'const __runScript = async () => {',
    script,
    '};',
    'const __result = await __runScript();',
    'await __progressChain;',
    'if (__progressError !== undefined) throw __progressError;',
    'return __result === undefined ? null : __result;',
  ].join('\n')
}

function formatProgram(body, format) {
  switch (format) {
    case 'function-body': return body
    case 'repl':
    case 'scoped-repl': return `await (async () => {\n${body}\n})()`
    case 'script': return `(async () => {\n${body}\n})()`
    default: throw new Error(`unsupported PTC program format: ${JSON.stringify(format)}`)
  }
}

/** Own one workflow run over the shared PTC runtime and caller-delivery subagents. */
export class WorkflowRun {
  constructor(ctx, { id, meta, script, args, parent, observer, limits = {} }) {
    this.ctx = ctx
    this.id = id
    this.meta = meta
    this.parent = parent
    this.observer = observer
    this.provider = limits.provider ?? DEFAULT_SUBAGENT_PROVIDER
    this.maxTotalAgents = limits.maxTotalAgents ?? MAX_TOTAL_AGENTS
    this.maxItemsPerCall = limits.maxItemsPerCall ?? MAX_ITEMS_PER_CALL
    this.script = script
    this.args = args
    this.controller = new AbortController()
    this.children = new Map()
    this.pending = new Set()
    this.liveAgents = new Map()
    this.started = 0
    this.terminal = false
    this.cancelReason = undefined
    this.disposed = undefined
    this.cwd = ctx.workingDirectory.ensure(parent, this.controller.signal)
    this.result = Promise.resolve().then(() => this.drive())
  }

  /** Stop the program and every child it started. */
  cancel(reason = 'workflow cancelled') {
    if (this.terminal || this.cancelReason !== undefined) return
    this.cancelReason = reason
    this.controller.abort(reason)
    for (const record of this.children.values()) void this.disposeChild(record)
  }

  /** Await the settled run and all child cleanup; repeated calls share one promise. */
  dispose() {
    this.cancel('workflow disposed')
    this.disposed ??= this.result.then(() => {})
    return this.disposed
  }

  requireActive() {
    this.controller.signal.throwIfAborted()
  }

  track(task) {
    this.pending.add(task)
    void task.then(() => this.pending.delete(task), () => this.pending.delete(task))
    return task
  }

  object(value, name) {
    if (!isRecord(value)) throw new Error(`workflow binding requires ${name} object`)
    return value
  }

  text(value, name) {
    if (typeof value !== 'string') throw new Error(`workflow ${name} must be a string`)
    return value
  }

  bindings() {
    return {
      startChild: value => this.track(this.startChild(value)),
      childResult: value => this.track(this.childResult(value)),
      disposeChild: async (value) => {
        await this.disposeChild(this.child(value))
        return null
      },
      progress: (value) => {
        this.requireActive()
        this.progress(value)
        return Promise.resolve(null)
      },
    }
  }

  child(value) {
    this.requireActive()
    const callId = this.object(value, 'child handle').callId
    if (!Number.isSafeInteger(callId)) throw new Error('workflow child call id must be an integer')
    const record = this.children.get(callId)
    if (record === undefined) throw new Error('workflow child call is not active')
    return record
  }

  async startChild(value) {
    this.requireActive()
    const request = this.object(value, 'child request')
    const prompt = this.text(request.prompt, 'prompt')
    if (prompt.length === 0) throw new Error('workflow child prompt must be non-empty')
    const providerName = request.provider === undefined ? undefined : this.text(request.provider, 'provider')
    const model = request.model === undefined ? undefined : this.text(request.model, 'model')
    let schema
    if (request.schema !== undefined) {
      const candidate = this.object(request.schema, 'schema')
      assertObjectJsonSchema(candidate)
      schema = candidate
    }
    const callId = ++this.started
    if (callId > this.maxTotalAgents) throw new Error(`workflow child cap exceeded (${this.maxTotalAgents})`)
    const childPrompt = schema === undefined
      ? prompt
      : `${prompt}\n\nReturn only one JSON value matching this JSON Schema. Do not include prose or markdown fences.\n${JSON.stringify(schema)}`
    const run = await this.ctx.subagents.startActivation({
      provider: providerName ?? this.provider,
      label: `${this.meta.name} child ${callId}`,
      delivery: 'caller',
      signal: this.controller.signal,
      cwd: await this.cwd,
      prompt: [{ type: 'text', text: childPrompt }],
      parent: this.parent,
      ...providerName === undefined && model === undefined ? {} : {
        agentOptions: {
          ...providerName === undefined ? {} : { provider: providerName },
          ...model === undefined ? {} : { model },
        },
      },
    })
    const record = { callId, run, schema, childId: run.childId }
    this.children.set(callId, record)
    if (this.controller.signal.aborted) {
      await this.disposeChild(record)
      throw new Error('workflow child started after cancellation')
    }
    return { callId, childId: run.childId }
  }

  async childResult(value) {
    const record = this.child(value)
    const signal = this.controller.signal
    signal.throwIfAborted()
    const aborted = Promise.withResolvers()
    const onAbort = () => { aborted.reject(signal.reason) }
    signal.addEventListener('abort', onAbort, { once: true })
    let result
    try {
      result = await Promise.race([record.run.result, aborted.promise])
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
    const text = extractText(result.output)
    if (record.schema !== undefined) {
      let structured = result.structured
      if (structured !== undefined && validateJsonSchemaValue(record.schema, structured).length > 0) structured = undefined
      if (structured === undefined) structured = parseStructured(text, record.schema)
      return {
        stopReason: result.stopReason,
        text,
        ...structured === undefined ? {} : { structured },
      }
    }
    return { stopReason: result.stopReason, text }
  }

  disposeChild(record) {
    record.disposal ??= Promise.resolve().then(() => record.run.dispose()).catch((error) => {
      this.ctx.logger.warn(`dsh-workflow: child dispose failed: ${renderThrown(error)}`)
    }).finally(() => {
      this.children.delete(record.callId)
    })
    return record.disposal
  }

  agentInfo(value) {
    const info = this.object(value, 'agent info')
    if (!Number.isSafeInteger(info.seq) || info.seq < 1) throw new Error('workflow agent sequence must be a positive integer')
    const result = {
      seq: info.seq,
      label: this.text(info.label, 'agent label'),
      childId: this.text(info.childId, 'child id'),
    }
    if (info.phase !== undefined) result.phase = this.text(info.phase, 'agent phase')
    return result
  }

  progress(value) {
    const event = this.object(value, 'progress event')
    switch (event.type) {
      case 'phase':
        this.observer.phase(this.text(event.title, 'phase'))
        break
      case 'log':
        this.observer.log(this.text(event.message, 'log'))
        break
      case 'agent-start': {
        const info = this.agentInfo(event.info)
        this.liveAgents.set(info.seq, info)
        this.observer.agentStart(info)
        break
      }
      case 'agent-end': {
        const info = this.object(event.info, 'agent info')
        if (!Number.isSafeInteger(info.seq) || info.seq < 1) throw new Error('workflow agent sequence must be a positive integer')
        if (info.outcome !== 'completed' && info.outcome !== 'failed' && info.outcome !== 'cancelled') {
          throw new Error('invalid workflow agent outcome')
        }
        const live = this.liveAgents.get(info.seq)
        if (live !== undefined && this.liveAgents.delete(info.seq)) this.observer.agentEnd({ ...live, outcome: info.outcome })
        break
      }
      default:
        throw new Error('invalid workflow progress event')
    }
  }

  async drive() {
    let result
    try {
      const cwd = await this.cwd
      this.requireActive()
      const runtime = this.ctx.ptcRuntime
      const policy = this.ctx.get?.('sandboxPolicy')?.resolve({ session: this.parent.session })
      if (runtime.sandboxMode === undefined && policy !== undefined && policy.mode !== 'danger-full-access') {
        throw new Error(`workflow runtime cannot enforce the ${policy.mode} file policy`)
      }
      const body = buildGuestProgram(this.script, this.args, this.maxTotalAgents, this.maxItemsPerCall)
      const outcome = await runtime.run(runtime.resolve({
        program: formatProgram(body, runtime.programFormat),
        bindings: [{ global: 'workflowHost', functions: this.bindings() }],
        cwd,
        ...runtime.sandboxMode === undefined || policy === undefined ? {} : { sandboxPolicy: policy },
        timeoutMs: null,
        signal: this.controller.signal,
      }))
      this.terminal = true
      if (this.cancelReason !== undefined) {
        result = { stopReason: 'cancelled', value: null, error: `workflow run cancelled: ${this.cancelReason}`, agentsStarted: this.started }
      } else if (outcome.error !== undefined) {
        result = { stopReason: 'error', value: null, error: `workflow execution failed (${outcome.error.kind}): ${outcome.error.message}`, agentsStarted: this.started }
      } else {
        result = { stopReason: 'completed', value: outcome.value === undefined ? null : outcome.value, agentsStarted: this.started }
      }
    } catch (error) {
      this.terminal = true
      result = this.cancelReason === undefined
        ? { stopReason: 'error', value: null, error: renderThrown(error), agentsStarted: this.started }
        : { stopReason: 'cancelled', value: null, error: `workflow run cancelled: ${this.cancelReason}`, agentsStarted: this.started }
    } finally {
      this.terminal = true
      this.controller.abort('workflow settled')
      for (const record of this.children.values()) void this.disposeChild(record)
      while (this.pending.size > 0) await Promise.allSettled([...this.pending])
      await Promise.all([...this.children.values()].map(record => this.disposeChild(record)))
      this.children.clear()
      for (const info of this.liveAgents.values()) this.observer.agentEnd({ ...info, outcome: 'cancelled' })
      this.liveAgents.clear()
    }
    return result
  }
}

export function startWorkflowRun(ctx, spec) {
  return new WorkflowRun(ctx, spec)
}
