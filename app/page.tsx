"use client";
import { SignInButton, UserButton } from "@clerk/nextjs";
import { Authenticated, AuthLoading, Unauthenticated, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { ConvexError } from "convex/values";
import { useEffect, useState } from "react";
import { api } from "@/convex/_generated/api";

const CATEGORIES = ["power tools", "garden", "kitchen", "camping", "other"] as const;
const CONDITIONS = ["new", "good", "worn"] as const;
type Tool = FunctionReturnType<typeof api.tools.list>[number];
type Loan = FunctionReturnType<typeof api.loans.all>[number];
type Run = (action: () => Promise<unknown>) => Promise<boolean>;

export default function Home() {
  return (
    <main>
      <header>
        <div>
          <h1>LendLoop</h1>
          <p className="muted">Borrow what you need. Lend what you don&apos;t.</p>
        </div>
        <Unauthenticated>
          <SignInButton mode="modal"><button className="primary">Sign in to lend or borrow</button></SignInButton>
        </Unauthenticated>
        <Authenticated><UserButton /></Authenticated>
      </header>
      <AuthLoading><p className="muted">Loading...</p></AuthLoading>
      <Unauthenticated><PublicList /></Unauthenticated>
      <Authenticated><Dashboard /></Authenticated>
    </main>
  );
}

function PublicList() {
  const tools = useQuery(api.tools.publicList);
  return (
    <>
      <h2>Available tools</h2>
      {tools?.length === 0 && <p className="muted">No tool available yet.</p>}
      <div className="grid">
        {tools?.map((t) => <div className="card" key={t._id}><h3>{t.name}</h3><p className="muted">{t.category}</p></div>)}
      </div>
    </>
  );
}

function Dashboard() {
  const store = useMutation(api.users.store);
  const me = useQuery(api.users.me);
  const [error, setError] = useState("");
  const run: Run = async (action) => {
    setError("");
    try { await action(); return true; }
    catch (e) { setError(e instanceof ConvexError ? String(e.data) : "Something went wrong, please retry."); return false; }
  };
  useEffect(() => { store().catch(() => setError("Could not create your profile.")); }, [store]);
  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      {me ? <Views admin={me.role === "admin"} run={run} /> : <p className="muted">Loading...</p>}
    </>
  );
}

function Views({ admin, run }: { admin: boolean; run: Run }) {
  const tabs = ["All tools", "My listings", "My requests", "Incoming requests", ...(admin ? ["Admin"] : [])];
  const [tab, setTab] = useState(tabs[0]);
  const [filter, setFilter] = useState("");
  const tools = useQuery(api.tools.list);
  const loans = useQuery(api.loans.mine);
  if (!tools || !loans) return <p className="muted">Loading...</p>;
  const shown = tools.filter((t) => (tab !== "My listings" || t.mine) && (!filter || t.category === filter));
  return (
    <>
      <nav className="row">
        {tabs.map((t) => <button key={t} aria-pressed={t === tab} onClick={() => setTab(t)}>{t}</button>)}
      </nav>
      {(tab === "All tools" || tab === "My listings") && (
        <>
          {tab === "My listings" && <><h2>List a tool</h2><ToolForm run={run} /></>}
          <h2>{tab}</h2>
          <p>
            <select aria-label="Filter by category" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">All categories</option>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </p>
          {shown.length === 0 && <p className="muted">Nothing here yet.</p>}
          <div className="grid">{shown.map((t) => <ToolCard key={t._id} tool={t} admin={admin} run={run} />)}</div>
        </>
      )}
      {tab === "My requests" && <Loans title={tab} loans={loans.requests} run={run} />}
      {tab === "Incoming requests" && <Loans title={tab} loans={loans.incoming} run={run} owner />}
      {tab === "Admin" && <Admin run={run} />}
    </>
  );
}

function ToolForm({ tool, run, done }: { tool?: Tool; run: Run; done?: () => void }) {
  const create = useMutation(api.tools.create);
  const update = useMutation(api.tools.update);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = Object.fromEntries(new FormData(form)) as { name: string; category: Tool["category"]; condition: Tool["condition"]; description: string };
    if (await run(() => (tool ? update({ toolId: tool._id, ...data }) : create(data)))) { form.reset(); done?.(); }
  }
  return (
    <form className="card" onSubmit={submit}>
      <label>Name<input name="name" required maxLength={80} defaultValue={tool?.name} /></label>
      <label>Category<select name="category" defaultValue={tool?.category}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Condition<select name="condition" defaultValue={tool?.condition ?? "good"}>{CONDITIONS.map((c) => <option key={c}>{c}</option>)}</select></label>
      <label>Description<textarea name="description" maxLength={500} defaultValue={tool?.description} /></label>
      <button className="primary">{tool ? "Save" : "List tool"}</button>
    </form>
  );
}

function ToolCard({ tool, admin, run }: { tool: Tool; admin: boolean; run: Run }) {
  const request = useMutation(api.loans.request);
  const remove = useMutation(api.tools.remove);
  const [editing, setEditing] = useState(false);
  const [sent, setSent] = useState(false);
  const day = new Date().toISOString().slice(0, 10);
  if (editing) return <div><ToolForm tool={tool} run={run} done={() => setEditing(false)} /><button onClick={() => setEditing(false)}>Cancel</button></div>;
  return (
    <div className="card">
      <h3>{tool.name}</h3>
      <p className="muted">{tool.category} · {tool.condition} · {tool.available ? "Available" : "On loan"}</p>
      <p className="muted">Lent by {tool.mine ? "you" : tool.ownerName}{tool.ownerTrusted && " (Trusted Lender)"}</p>
      {tool.description && <p>{tool.description}</p>}
      {!tool.mine && (
        <form className="row" onSubmit={async (e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          setSent(await run(() => request({ toolId: tool._id, start: String(d.get("start")), end: String(d.get("end")) })));
        }}>
          <label>From<input type="date" name="start" min={day} required /></label>
          <label>To<input type="date" name="end" min={day} required /></label>
          <button className="primary">Request</button>
          {sent && <span className="muted" role="status">Request sent</span>}
        </form>
      )}
      <div className="row">
        {tool.mine && <button onClick={() => setEditing(true)}>Edit</button>}
        {(tool.mine || admin) && <button onClick={() => confirm(`Remove "${tool.name}"?`) && run(() => remove({ toolId: tool._id }))}>Remove</button>}
      </div>
    </div>
  );
}

function ago(at: number) {
  const days = Math.floor((Date.now() - at) / 864e5);
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

function Loans({ title, loans, run, owner }: { title: string; loans: Loan[]; run: Run; owner?: boolean }) {
  const decide = useMutation(api.loans.decide);
  const markReturned = useMutation(api.loans.markReturned);
  return (
    <>
      <h2>{title}</h2>
      {loans.length === 0 && <p className="muted">Nothing here yet.</p>}
      <div className="grid">
        {loans.map((l) => (
          <div className="card" key={l._id}>
            <h3>{l.toolName}</h3>
            <p className="muted">{l.start} to {l.end} · {l.status} · borrower: {l.borrowerName}</p>
            {l.activity.map((a) => <p className="muted" key={a._id}>{a.label} {ago(a.at)}</p>)}
            {owner && l.status === "pending" && (
              <div className="row">
                <button className="primary" onClick={() => run(() => decide({ loanId: l._id, approve: true }))}>Approve</button>
                <button onClick={() => run(() => decide({ loanId: l._id, approve: false }))}>Decline</button>
              </div>
            )}
            {owner && l.status === "approved" && <button onClick={() => run(() => markReturned({ loanId: l._id }))}>Mark as returned</button>}
          </div>
        ))}
      </div>
    </>
  );
}

function Admin({ run }: { run: Run }) {
  const loans = useQuery(api.loans.all);
  const users = useQuery(api.users.list);
  const setTrusted = useMutation(api.users.setTrusted);
  return (
    <>
      <h2>Members</h2>
      <div className="grid">
        {users?.map((u) => (
          <div className="card" key={u._id}>
            <h3>{u.name}</h3>
            <p className="muted">{u.email}</p>
            <button aria-pressed={u.trusted} onClick={() => run(() => setTrusted({ userId: u._id, trusted: !u.trusted }))}>Trusted Lender</button>
          </div>
        ))}
      </div>
      {loans && <Loans title="All loans" loans={loans} run={run} />}
    </>
  );
}
