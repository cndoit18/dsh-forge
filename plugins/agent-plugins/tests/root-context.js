import { Context } from '@deepseek-ai/cordis'

/**
 * Create the root Context for Host `apply` tests.
 *
 * The Host entry reads the root context through `ctx[Context.root]`. The development
 * Cordis pinned by the lockfile predates that symbol and still stores the root as a plain
 * property, so expose the same symbol-keyed root that current Cordis provides.
 */
export function createRootContext() {
  const ctx = new Context()
  if (Context.root === undefined) {
    Context.root = Symbol.for('cordis.root')
    Object.defineProperty(ctx, Context.root, { value: ctx })
  }
  return ctx
}
