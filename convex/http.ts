import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { verify } from "./sign";

const http = httpRouter();

http.route({
  path: "/overdue",
  method: "GET",
  handler: httpAction(async (ctx, req) => {
    if (!(await verify(req.headers, ""))) return new Response("Bad signature", { status: 401 });
    return Response.json({ loans: await ctx.runQuery(internal.reminders.overdue, {}) });
  }),
});

http.route({
  path: "/reminded",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    const body = await req.text();
    if (!(await verify(req.headers, body))) return new Response("Bad signature", { status: 401 });
    let loanId: unknown;
    try { loanId = JSON.parse(body).loanId; } catch {}
    if (typeof loanId !== "string") return new Response("loanId required", { status: 400 });
    const result = await ctx.runMutation(internal.reminders.markSent, { loanId });
    return Response.json({ result }, { status: result === "unknown" ? 404 : 200 });
  }),
});

export default http;
