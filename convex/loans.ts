import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { fail, recordChange, requireAdmin, requireUser, today } from "./lib";

async function overlapsApproved(ctx: QueryCtx, toolId: Id<"tools">, start: string, end: string) {
  const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId)).collect();
  // An unreturned overdue loan still holds the tool, so its end is at least today.
  return loans.some((l) => l.status === "approved" && start <= (l.end < today() ? today() : l.end) && end >= l.start);
}

export const request = mutation({
  args: { toolId: v.id("tools"), start: v.string(), end: v.string() },
  handler: async (ctx, { toolId, start, end }) => {
    const me = await requireUser(ctx);
    const tool = (await ctx.db.get(toolId)) ?? fail("Tool not found");
    if (tool.ownerId === me._id) fail("This is your own tool");
    const isDay = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
    if (!isDay(start) || !isDay(end) || start < today() || end < start) fail("Invalid date range");
    const mine = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", me._id)).collect();
    if (mine.some((l) => l.toolId === toolId && l.status === "pending" && start <= l.end && end >= l.start)) fail("You already requested these dates");
    if (await overlapsApproved(ctx, toolId, start, end)) fail("Tool is already booked on these dates");
    const loanId = await ctx.db.insert("loans", { toolId, toolName: tool.name, ownerId: tool.ownerId, borrowerId: me._id, start, end, status: "pending" });
    await recordChange(ctx, loanId, "requested");
    return loanId;
  },
});

export const decide = mutation({
  args: { loanId: v.id("loans"), approve: v.boolean() },
  handler: async (ctx, { loanId, approve }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    if (!loan || loan.ownerId !== me._id) fail("Not your tool");
    if (loan.status !== "pending") fail("Already decided");
    if (approve && (await overlapsApproved(ctx, loan.toolId, loan.start, loan.end))) fail("Overlaps an approved loan");
    const status = approve ? "approved" : "declined";
    await ctx.db.patch(loanId, { status });
    await recordChange(ctx, loanId, status);
  },
});

export const markReturned = mutation({
  args: { loanId: v.id("loans") },
  handler: async (ctx, { loanId }) => {
    const me = await requireUser(ctx);
    const loan = await ctx.db.get(loanId);
    // The owner confirms a return: a borrower cannot clear their own overdue loan.
    if (!loan || loan.ownerId !== me._id) fail("Not your tool");
    if (loan.status !== "approved") fail("Loan is not active");
    await ctx.db.patch(loanId, { status: "returned" });
    await recordChange(ctx, loanId, "returned");
  },
});

async function withDetails(ctx: QueryCtx, loans: Doc<"loans">[]) {
  return Promise.all(loans.map(async (l) => ({
    _id: l._id, toolName: l.toolName, start: l.start, end: l.end, status: l.status,
    borrowerName: (await ctx.db.get(l.borrowerId))?.name ?? "Unknown",
    activity: (await ctx.db.query("events").withIndex("by_loan", (q) => q.eq("loanId", l._id)).order("desc").take(3))
      .map((e) => ({ _id: e._id, label: e.label, at: e._creationTime })),
  })));
}

export const mine = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const out = await ctx.db.query("loans").withIndex("by_borrower", (q) => q.eq("borrowerId", me._id)).order("desc").take(100);
    const inc = await ctx.db.query("loans").withIndex("by_owner", (q) => q.eq("ownerId", me._id)).order("desc").take(100);
    return { requests: await withDetails(ctx, out), incoming: await withDetails(ctx, inc) };
  },
});

export const all = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return withDetails(ctx, await ctx.db.query("loans").order("desc").take(200));
  },
});
