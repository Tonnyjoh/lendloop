import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { category, condition } from "./schema";
import { fail, requireUser, today } from "./lib";

/** Public: name and category only. */
export const publicList = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").take(100); // capped at 100; paginate when the neighborhood grows
    const free = await Promise.all(tools.map(async (t) => {
      const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", t._id)).collect();
      return !loans.some((l) => l.status === "approved" && l.start <= today());
    }));
    return tools.filter((_, i) => free[i]).map(({ _id, name, category }) => ({ _id, name, category }));
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const tools = await ctx.db.query("tools").take(100);
    return Promise.all(tools.map(async ({ ownerId, ...tool }) => {
      const owner = await ctx.db.get(ownerId);
      const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", tool._id)).collect();
      return {
        ...tool,
        mine: ownerId === me._id,
        ownerName: owner?.name ?? "Unknown",
        ownerTrusted: owner?.trusted ?? false,
        available: !loans.some((l) => l.status === "approved" && l.start <= today()),
      };
    }));
  },
});

const fields = { name: v.string(), category, condition, description: v.string() };

function clean<T extends { name: string; description: string }>(args: T): T {
  const name = args.name.trim();
  const description = args.description.trim();
  if (!name || name.length > 80) fail("Name must be 1 to 80 characters");
  if (description.length > 500) fail("Description is limited to 500 characters");
  return { ...args, name, description };
}

export const create = mutation({
  args: fields,
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    return ctx.db.insert("tools", { ...clean(args), ownerId: me._id });
  },
});

export const update = mutation({
  args: { toolId: v.id("tools"), ...fields },
  handler: async (ctx, { toolId, ...args }) => {
    const me = await requireUser(ctx);
    if ((await ctx.db.get(toolId))?.ownerId !== me._id) fail("Not your listing");
    await ctx.db.patch(toolId, clean(args));
  },
});

export const remove = mutation({
  args: { toolId: v.id("tools") },
  handler: async (ctx, { toolId }) => {
    const me = await requireUser(ctx);
    const tool = await ctx.db.get(toolId);
    if (!tool || (tool.ownerId !== me._id && me.role !== "admin")) fail("Not your listing");
    const loans = await ctx.db.query("loans").withIndex("by_tool", (q) => q.eq("toolId", toolId)).collect();
    if (me.role !== "admin" && loans.some((l) => l.status === "approved")) fail("Mark the loan as returned first");
    for (const l of loans) if (l.status === "pending") await ctx.db.patch(l._id, { status: "declined" });
    await ctx.db.delete(toolId);
  },
});
