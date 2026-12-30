import { WorklogError } from './errors.js'

const ENDPOINTS = new Set([
  'state',
  'createTask',
  'updateTask',
  'completeTask',
  'reopenTask',
  'deleteTask',
])

function failure(code, message) {
  return { ok: false, error: { code, message, details: {} } }
}

/**
 * Build the owner-only Worklog RPC dispatcher.
 * @param {import('./service.js').WorklogService} service - Worklog domain service.
 * @returns {(endpoint: string, payload: unknown, signal: AbortSignal, peer: object) => Promise<object>} dispatcher.
 */
export function createWorklogRpcHandler(service) {
  const handlers = {
    state: () => ({ state: service.snapshot() }),
    createTask: payload => service.createTask(payload),
    updateTask: payload => service.updateTask(payload),
    completeTask: payload => service.completeTask(payload),
    reopenTask: payload => service.reopenTask(payload),
    deleteTask: payload => service.deleteTask(payload),
  }
  return async (endpoint, payload, signal, peer) => {
    if (peer === undefined || peer === null || peer.principal?.kind !== 'owner') {
      return failure('worklog/forbidden', 'Worklog 仅对当前用户开放。')
    }
    if (signal?.aborted) return failure('worklog/cancelled', '请求已取消。')
    const handler = handlers[endpoint]
    if (handler === undefined) return failure('worklog/not-found', `未知的 Worklog 接口：${endpoint}`)
    try {
      const value = await handler(payload, signal)
      return { ok: true, value }
    } catch (error) {
      if (error instanceof WorklogError) return failure(error.code, error.message)
      return failure('worklog/internal', error instanceof Error ? error.message : String(error))
    }
  }
}

/**
 * Register the Worklog RPC route on the existing authenticated Connection bridge.
 * @param {object} ctx - Cordis plugin context.
 * @param {import('./service.js').WorklogService} service - Worklog domain service.
 * @returns {() => unknown} route disposer.
 */
export function registerWorklogRpc(ctx, service) {
  const handler = createWorklogRpcHandler(service)
  return ctx.webServer.register({
    kind: 'prefix',
    path: '/worklog',
    handler: async (request, response, peer) => {
      let admittedPeer = peer
      if (admittedPeer === undefined || admittedPeer === null) {
        const admission = ctx.connection.admit(request)
        if ('rejection' in admission) {
          response.writeHead(admission.rejection).end(admission.rejection === 401 ? 'unauthorized' : 'forbidden')
          return
        }
        admittedPeer = admission.peer
      }
      if (admittedPeer.principal?.kind !== 'owner') {
        response.writeHead(403).end('forbidden')
        return
      }
      if (request.method !== 'POST') {
        response.writeHead(405, { allow: 'POST' }).end('method not allowed')
        return
      }
      const pathname = new URL(request.url ?? '/', 'http://localhost').pathname
      const prefix = '/worklog/'
      const endpoint = pathname.startsWith(prefix) ? pathname.slice(prefix.length) : ''
      if (!ENDPOINTS.has(endpoint)) {
        response.writeHead(404).end('not found')
        return
      }
      let body
      try {
        body = await readJson(request)
      } catch {
        response.writeHead(400).end('invalid request body')
        return
      }
      if (body === null || typeof body !== 'object' || Array.isArray(body)
        || body.type !== 'client-request' || typeof body.rpcId !== 'string' || typeof body.method !== 'string') {
        response.writeHead(400).end('invalid client-request message')
        return
      }
      if (body.method !== endpoint) {
        writeJson(response, 200, {
          type: 'server-response',
          rpcId: body.rpcId,
          result: failure('gateway/bad-request', `method ${JSON.stringify(body.method)} does not match endpoint ${JSON.stringify(endpoint)}`),
        })
        return
      }
      const controller = new AbortController()
      response.on('close', () => controller.abort())
      let result
      try {
        result = await handler(endpoint, body.payload, controller.signal, admittedPeer)
      } catch (error) {
        result = failure('worklog/internal', error instanceof Error ? error.message : String(error))
      }
      writeJson(response, 200, { type: 'server-response', rpcId: body.rpcId, result })
    },
  })
}

async function readJson(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.byteLength
    if (size > 1024 * 1024) {
      request.destroy()
      throw new Error('request body exceeds 1 MiB')
    }
    chunks.push(chunk)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

function writeJson(response, status, body) {
  if (response.destroyed || response.writableEnded) return
  response.writeHead(status, { 'content-type': 'application/json' })
  response.end(JSON.stringify(body))
}
