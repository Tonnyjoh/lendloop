import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { today } from "./lib";

const key = (loanId: string) => `reminder:${loanId}:${today()}`;

export const overdue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const loans = await ctx.db.query("loans").withIndex("by_status_end", (q) => q.eq("status", "approved").lt("end", today())).take(200);
    const rows = await Promise.all(loans.map(async (l) => {
      if (await ctx.db.query("events").withIndex("by_key", (q) => q.eq("key", key(l._id))).first()) return null;
      const borrower = await ctx.db.get(l.borrowerId);
      return borrower && { loanId: l._id, email: borrower.email, toolName: l.toolName, end: l.end };
    }));
    return rows.filter((r) => r !== null);
  },
});

/** Idempotent: one reminder per loan per day, however many times n8n retries. */
export const markSent = internalMutation({
  args: { loanId: v.string() },
  handler: async (ctx, args) => {
    const loanId = ctx.db.normalizeId("loans", args.loanId);
    if (!loanId || !(await ctx.db.get(loanId))) return "unknown";
    if (await ctx.db.query("events").withIndex("by_key", (q) => q.eq("key", key(loanId))).first()) return "duplicate";
    await ctx.db.insert("events", { loanId, key: key(loanId), label: "Reminder sent" });
    return "recorded";
  },
});
