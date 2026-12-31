/** A problem the person can understand and fix. Everything else is logged and shown as "something went wrong". */
export class UserError extends Error {}
export function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new UserError(message);
}
