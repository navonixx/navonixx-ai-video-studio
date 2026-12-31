/** A problem the person can understand and fix. Everything else is logged and shown as "something went wrong". */
export class UserError extends Error {}
/** The narration doesn't fit the wanted length; a shorter text solves it. */
export class TooLong extends UserError {}
export function need(ok: unknown, message: string): asserts ok {
  if (!ok) throw new UserError(message);
}
/** The person can go on after giving an email address. */
export class NeedEmail extends UserError {}
