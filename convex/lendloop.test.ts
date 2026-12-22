/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { sign } from "./sign";

const modules = import.meta.glob("./**/*.*s");

async function setup() {
  vi.useFakeTimers(); // keeps scheduled notifications from firing during tests
  vi.stubEnv("WEBHOOK_SECRET", "s".repeat(32));
  const t = convexTest(schema, modules);
  const [ann, bob] = ["ann", "bob"].map((n) => t.withIdentity({ subject: n, name: n, email: `${n}@x.test` }));
  await ann.mutation(api.users.store);
  await bob.mutation(api.users.store);
  const toolId = await ann.mutation(api.tools.create, { name: "Drill", category: "power tools", condition: "good", description: "" });
  return { t, ann, bob, toolId };
}

const day = (offset: number) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);

test("public list hides the owner, protected functions need identity", async () => {
  const { t, toolId } = await setup();
  expect(await t.query(api.tools.publicList)).toEqual([{ _id: toolId, name: "Drill", category: "power tools" }]);
  await expect(t.query(api.tools.list)).rejects.toThrow("Sign in required");
});

test("roles and ownership are enforced on the server", async () => {
  const { ann, bob, toolId } = await setup();
  await expect(bob.mutation(api.tools.remove, { toolId })).rejects.toThrow("Not your listing");
  await expect(bob.query(api.loans.all)).rejects.toThrow("Admin only");
  const loanId = await bob.mutation(api.loans.request, { toolId, start: day(0), end: day(2) });
  await expect(bob.mutation(api.loans.decide, { loanId, approve: true })).rejects.toThrow("Not your tool");
  await ann.mutation(api.loans.decide, { loanId, approve: true });
  await expect(bob.mutation(api.loans.request, { toolId, start: day(1), end: day(3) })).rejects.toThrow("already booked");
  await expect(bob.mutation(api.loans.markReturned, { loanId })).rejects.toThrow("Not your tool");
});

test("overdue endpoint is signed and reminders are idempotent", async () => {
  const { t, ann, bob, toolId } = await setup();
  const loanId = await bob.mutation(api.loans.request, { toolId, start: day(0), end: day(0) });
  await ann.mutation(api.loans.decide, { loanId, approve: true });
  vi.setSystemTime(Date.now() + 2 * 864e5);
  expect((await t.fetch("/overdue")).status).toBe(401);
  const ts = String(Date.now());
  const res = await t.fetch("/overdue", { headers: { "x-timestamp": ts, "x-signature": await sign(ts, "") } });
  expect((await res.json()).loans).toHaveLength(1);
  expect(await t.mutation(internal.reminders.markSent, { loanId })).toBe("recorded");
  expect(await t.mutation(internal.reminders.markSent, { loanId })).toBe("duplicate");
  expect(await t.query(internal.reminders.overdue)).toHaveLength(0);
});
