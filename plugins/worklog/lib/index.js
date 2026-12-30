import { worklogDomain } from './domain.js'
import { registerWorklogRpc } from './rpc.js'
import { WorklogService } from './service.js'
import { createWorklogSkillProvider } from './skills.js'
import { createWorklogToolDefinitions } from './tools.js'

export const name = 'worklog'

export const inject = ['storageDomain', 'connection', 'webServer', 'tools', 'skills']

/**
 * Open the Worklog storage domain, register the bundled report skills, and expose its owner-only RPC route.
 * @param {object} ctx - Cordis plugin context.
 */
export async function apply(ctx) {
  const domain = await ctx.storageDomain.open(worklogDomain)
  ctx.effect(() => () => domain.close(), 'worklog: storage domain')
  const service = new WorklogService({
    domain,
  })
  ctx.effect(() => ctx.skills.registerProvider(() => createWorklogSkillProvider()), 'worklog: skills provider')
  ctx.effect(() => registerWorklogRpc(ctx, service), 'worklog: rpc')
  for (const definition of createWorklogToolDefinitions(service)) {
    ctx.effect(() => ctx.tools.register(definition), 'worklog: tool ' + definition.name)
  }
}
