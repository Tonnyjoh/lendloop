# LendLoop

Borrow what you need. Lend what you don't.

Next.js (App Router), Clerk, Convex, n8n, TypeScript.

## Local setup

Needs Node 20.9+, Docker, a free Clerk application.

1. `npm install`
2. Clerk dashboard: activate the Convex integration, then under Sessions add `"name": "{{user.full_name}}"` and `"email": "{{user.primary_email_address}}"` to the session token claims (notifications need them). Copy the keys.
3. `cp .env.example .env`, set `WEBHOOK_SECRET`. Put the two Clerk keys in `.env.local`.
4. `npm run convex` (keep running), then in another terminal:
   ```sh
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://<your-app>.clerk.accounts.dev
   npx convex env set WEBHOOK_SECRET <same value as .env>
   npx convex env set N8N_WEBHOOK_URL http://127.0.0.1:5678/webhook/loan-events
   ```
5. n8n:
   ```sh
   docker compose up -d
   docker compose exec n8n sh -c 'for f in /workflows/*.json; do n8n import:workflow --input=$f; done
     for i in lendloopErrors01 lendloopNotify01 lendloopOverdue1; do n8n publish:workflow --id=$i; done'
   docker compose restart
   ```
6. `npm run dev`, open http://localhost:3000, sign in once, then make yourself admin:
   `npx convex run users:makeAdmin '{"email":"you@example.com"}'`

Checks: `npm test`, `npm run typecheck`. With a cloud Convex deployment, n8n's `CONVEX_SITE_URL` is the `.convex.site` URL and the webhook URL must be public HTTPS.

## Architecture

```
Browser -> Next.js -> Clerk (session)
Browser -> Convex (queries, mutations, JWT verified)
Convex mutation -> scheduled action -> signed POST -> n8n webhook -> notification
n8n daily schedule -> signed GET /overdue -> reminder -> signed POST /reminded
Any failed n8n run -> error workflow
```

## Security and data minimization

- Authorization is enforced in every Convex function. The identity comes from the verified JWT, never from arguments. The UI only hides buttons.
- Admin is granted by an internal mutation run from the CLI, so no client call can promote a user.
- The public query returns tool id, name and category, nothing about owners.
- Members see owner and borrower names, never emails. Only admins list emails.
- Both directions are signed with HMAC-SHA256 over `timestamp.body`, rejected after 5 minutes, compared in constant time.
- The notification payload holds one email address, the tool name, the dates and the event type.
- Secrets live in environment variables. The exported workflows contain none.
- n8n listens on 127.0.0.1 only. Code nodes may read environment variables (needed for the secret): acceptable for a single-owner instance, not for a shared one.

## Reliability

- Notifications are scheduled inside the mutation transaction, retried 5 times with backoff, then logged on the loan as "Notification failed".
- n8n drops an `eventId` it already handled.
- A reminder is keyed by loan and day, so retries never record it twice. If recording fails after the message went out, the next run sends it again: at least once, not exactly once.
- Notifications are mock log lines (`docker compose logs n8n`). Swap the Code node for an Email or Slack node.

## Known limits

- Days are UTC.
- Lists are capped at 100 or 200 rows, no pagination.

## For production

- Deploy Convex and n8n behind HTTPS, use Clerk production keys, keep secrets in a secret manager and rotate them.
- Real email provider, with the send keyed by `eventId` so it cannot go out twice.
- Store the neighborhood timezone, paginate lists, rate limit requests.
- Keep an audit trail of admin actions, set a retention period for loans and events, let members delete their account.
- Monitoring (Sentry, Datadog) and alerting from the error workflow.
