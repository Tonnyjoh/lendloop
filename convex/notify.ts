import { v } from "convex/values";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { sign } from "./sign";

const type = v.union(v.literal("requested"), v.literal("approved"), v.literal("declined"), v.literal("returned"));
const MAX_ATTEMPTS = 5;

/** Only what the notification needs: who to tell, about which tool, which dates. */
export const payload = internalQuery({
  args: { loanId: v.id("loans"), type },
  handler: async (ctx, { loanId, type }) => {
    const loan = await ctx.db.get(loanId);
    const to = loan && (await ctx.db.get(type === "requested" ? loan.ownerId : loan.borrowerId));
    return loan && to && { eventId: `${type}:${loanId}`, type, email: to.email, toolName: loan.toolName, start: loan.start, end: loan.end };
  },
});

export const markFailed = internalMutation({
  args: { loanId: v.id("loans"), type },
  handler: async (ctx, { loanId, type }) => {
    await ctx.db.insert("events", { loanId, key: `failed:${type}:${loanId}`, label: `Notification failed (${type})` });
  },
});

export const send = internalAction({
  args: { loanId: v.id("loans"), type, attempt: v.number() },
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(internal.notify.payload, { loanId: args.loanId, type: args.type });
    if (!data) return;
    try {
      const body = JSON.stringify(data);
      const timestamp = String(Date.now());
      const res = await fetch(process.env.N8N_WEBHOOK_URL!, {
        method: "POST",
        headers: { "content-type": "application/json", "x-timestamp": timestamp, "x-signature": await sign(timestamp, body) },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`n8n answered ${res.status}`);
    } catch (error) {
      console.error(`Notification ${data.eventId}, attempt ${args.attempt}:`, error);
      if (args.attempt < MAX_ATTEMPTS) await ctx.scheduler.runAfter(1000 * 4 ** args.attempt, internal.notify.send, { ...args, attempt: args.attempt + 1 });
      else await ctx.runMutation(internal.notify.markFailed, { loanId: args.loanId, type: args.type });
    }
  },
});
