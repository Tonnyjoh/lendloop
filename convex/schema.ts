import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const category = v.union(v.literal("power tools"), v.literal("garden"), v.literal("kitchen"), v.literal("camping"), v.literal("other"));
export const condition = v.union(v.literal("new"), v.literal("good"), v.literal("worn"));

export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    name: v.string(),
    email: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
    trusted: v.boolean(),
  }).index("by_token", ["tokenIdentifier"]).index("by_email", ["email"]),
  tools: defineTable({ ownerId: v.id("users"), name: v.string(), category, condition, description: v.string() })
    .index("by_owner", ["ownerId"]),
  loans: defineTable({
    toolId: v.id("tools"),
    toolName: v.string(), // kept so history survives a removed listing
    ownerId: v.id("users"),
    borrowerId: v.id("users"),
    start: v.string(), // YYYY-MM-DD, UTC
    end: v.string(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("declined"), v.literal("returned")),
  }).index("by_tool", ["toolId"]).index("by_owner", ["ownerId"]).index("by_borrower", ["borrowerId"]).index("by_status_end", ["status", "end"]),
  // Activity log. `key` makes every write idempotent.
  events: defineTable({ loanId: v.id("loans"), key: v.string(), label: v.string() })
    .index("by_key", ["key"]).index("by_loan", ["loanId"]),
});
