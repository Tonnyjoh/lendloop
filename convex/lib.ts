import { ConvexError } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";

export const today = () => new Date().toISOString().slice(0, 10); // UTC day; a per-neighborhood timezone would be needed in production

export function fail(message: string): never {
  throw new ConvexError(message);
}

/** Every protected function goes through here: identity comes from the verified JWT, never from arguments. */
export async function requireUser(ctx: QueryCtx | MutationCtx): Promise<Doc<"users">> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) fail("Sign in required");
  const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", identity.tokenIdentifier)).unique();
  return user ?? fail("Profile not created yet");
}

export async function requireAdmin(ctx: QueryCtx | MutationCtx) {
  const user = await requireUser(ctx);
  if (user.role !== "admin") fail("Admin only");
  return user;
}

export type LoanEvent = "requested" | "approved" | "declined" | "returned";

/** Records the change and notifies n8n after the transaction commits. */
export async function recordChange(ctx: MutationCtx, loanId: Id<"loans">, type: LoanEvent) {
  const key = `${type}:${loanId}`;
  await ctx.db.insert("events", { loanId, key, label: type[0].toUpperCase() + type.slice(1) });
  await ctx.scheduler.runAfter(0, internal.notify.send, { loanId, type, attempt: 1 });
}
