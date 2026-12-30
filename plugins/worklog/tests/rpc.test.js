import assert from 'node:assert/strict'
import test from 'node:test'
import { WorklogError } from '../lib/errors.js'
import { createWorklogRpcHandler, registerWorklogRpc } from '../lib/rpc.js'

const owner = { principal: { kind: 'owner' } }
const guest = { principal: { kind: 'guest' } }

function makeService() {
  return {
    snapshot: () => ({ tasks: [] }),
    createTask: async () => { throw new WorklogError('worklog/test-failure', 'expected failure') },
    completeTask: async () => { throw new Error('unexpected failure') },
  }
}

function makeRequest(body, method = 'POST', url = '/worklog/state') {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return {
    method,
    url,
    headers: {},
    async *[Symbol.asyncIterator]() {
      yield Buffer.from(text)
    },
  }
}

function makeResponse() {
  return {
    destroyed: false,
    writableEnded: false,
    status: 0,
    headers: {},
    body: '',
    writeHead(status, headers) {
      this.status = status
      this.headers = headers || {}
      return this
    },
    end(body) {
      this.body = body || ''
      this.writableEnded = true
      return this
    },
    on() {
      return this
    },
  }
}

function envelope(overrides = {}) {
  return { type: 'client-request', rpcId: 'rpc-1', method: 'state', payload: null, ...overrides }
}

test('RPC dispatcher restricts access, reports stable errors, and handles unknown endpoints', async () => {
  const dispatch = createWorklogRpcHandler(makeService())
  const forbidden = await dispatch('state', null, new AbortController().signal, guest)
  assert.equal(forbidden.ok, false)
  assert.equal(forbidden.error.code, 'worklog/forbidden')

  const ok = await dispatch('state', null, new AbortController().signal, owner)
  assert.deepEqual(ok, { ok: true, value: { state: { tasks: [] } } })

  const unknown = await dispatch('missing', null, new AbortController().signal, owner)
  assert.equal(unknown.error.code, 'worklog/not-found')

  const aborted = await dispatch('state', null, AbortSignal.abort(), owner)
  assert.equal(aborted.error.code, 'worklog/cancelled')

  const failure = await dispatch('createTask', null, new AbortController().signal, owner)
  assert.equal(failure.error.code, 'worklog/test-failure')
  assert.equal(failure.error.message, 'expected failure')

  const crash = await dispatch('completeTask', null, new AbortController().signal, owner)
  assert.equal(crash.error.code, 'worklog/internal')
})

test('route uses the WebServer-admitted peer when supplied', async () => {
  let registered
  let admitCalls = 0
  const ctx = {
    webServer: {
      register(route) {
        registered = route
        return () => {}
      },
    },
    connection: {
      admit() {
        admitCalls += 1
        return { rejection: 401 }
      },
    },
  }
  registerWorklogRpc(ctx, makeService())
  assert.equal(registered.kind, 'prefix')
  assert.equal(registered.path, '/worklog')

  const response = makeResponse()
  await registered.handler(makeRequest(envelope()), response, owner)
  assert.equal(admitCalls, 0)
  assert.equal(response.status, 200)
  assert.deepEqual(JSON.parse(response.body), {
    type: 'server-response',
    rpcId: 'rpc-1',
    result: { ok: true, value: { state: { tasks: [] } } },
  })
})

test('route falls back to connection.admit when the WebServer passes no peer', async () => {
  let registered
  let admitCalls = 0
  const ctx = {
    webServer: {
      register(route) {
        registered = route
        return () => {}
      },
    },
    connection: {
      admit(request) {
        admitCalls += 1
        assert.equal(request.method, 'POST')
        return { peer: owner }
      },
    },
  }
  registerWorklogRpc(ctx, makeService())
  const response = makeResponse()
  await registered.handler(makeRequest(envelope()), response)
  assert.equal(admitCalls, 1)
  assert.equal(response.status, 200)
  assert.equal(JSON.parse(response.body).result.ok, true)
})

test('route maps admission rejections and request validation failures', async () => {
  let registered
  const ctx = {
    webServer: {
      register(route) {
        registered = route
        return () => {}
      },
    },
    connection: {
      admit() {
        return { rejection: 401 }
      },
    },
  }
  registerWorklogRpc(ctx, makeService())

  const rejected = makeResponse()
  await registered.handler(makeRequest(envelope()), rejected)
  assert.equal(rejected.status, 401)

  const notPost = makeResponse()
  await registered.handler(makeRequest(envelope(), 'GET'), notPost, owner)
  assert.equal(notPost.status, 405)

  const notFound = makeResponse()
  await registered.handler(makeRequest(envelope(), 'POST', '/worklog/missing'), notFound, owner)
  assert.equal(notFound.status, 404)

  const invalidJson = makeResponse()
  await registered.handler(makeRequest('not json'), invalidJson, owner)
  assert.equal(invalidJson.status, 400)

  const invalidEnvelope = makeResponse()
  await registered.handler(makeRequest({ type: 'wrong' }), invalidEnvelope, owner)
  assert.equal(invalidEnvelope.status, 400)

  const mismatch = makeResponse()
  await registered.handler(makeRequest(envelope({ method: 'createTask' })), mismatch, owner)
  assert.equal(mismatch.status, 200)
  assert.equal(JSON.parse(mismatch.body).result.ok, false)
  assert.equal(JSON.parse(mismatch.body).result.error.code, 'gateway/bad-request')
})

test('route rejects a non-owner admitted peer', async () => {
  let registered
  const ctx = {
    webServer: {
      register(route) {
        registered = route
        return () => {}
      },
    },
    connection: {
      admit() {
        return { peer: guest }
      },
    },
  }
  registerWorklogRpc(ctx, makeService())
  const response = makeResponse()
  await registered.handler(makeRequest(envelope()), response)
  assert.equal(response.status, 403)
})
