import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { fail, requireAdmin } from "./lib";

export const store = mutation({
  args: {},
  handler: async (ctx) => {
    const id = await ctx.auth.getUserIdentity();
    if (!id) fail("Sign in required");
    const profile = { name: id.name ?? "Neighbor", email: id.email ?? "" };
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", id.tokenIdentifier)).unique();
    if (user) await ctx.db.patch(user._id, profile);
    else await ctx.db.insert("users", { ...profile, tokenIdentifier: id.tokenIdentifier, role: "user", trusted: false });
  },
});

export const me = query({
  args: {},
  handler: async (ctx) => {
    const id = await ctx.auth.getUserIdentity();
    if (!id) return null;
    const user = await ctx.db.query("users").withIndex("by_token", (q) => q.eq("tokenIdentifier", id.tokenIdentifier)).unique();
    return user && { _id: user._id, name: user.name, role: user.role };
  },
});

export const list = query({
  args: {},
  handler: async (ctx) => {
    await requireAdmin(ctx);
    return (await ctx.db.query("users").take(200)).map(({ _id, name, email, trusted }) => ({ _id, name, email, trusted }));
  },
});

export const setTrusted = mutation({
  args: { userId: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, { userId, trusted }) => {
    await requireAdmin(ctx);
    await ctx.db.patch(userId, { trusted });
  },
});

// Internal only: run from the CLI, so no client can promote itself.
export const makeAdmin = internalMutation({
  args: { email: v.string() },
  handler: async (ctx, { email }) => {
    const user = await ctx.db.query("users").withIndex("by_email", (q) => q.eq("email", email)).first();
    if (!user) fail("No such user, sign in once first");
    await ctx.db.patch(user._id, { role: "admin" });
  },
});
