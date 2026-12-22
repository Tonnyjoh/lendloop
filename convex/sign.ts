// HMAC-SHA256 over "<timestamp>.<body>", shared with the n8n workflows.
const enc = new TextEncoder();

async function key() {
  const secret = process.env.WEBHOOK_SECRET;
  if (!secret || secret.length < 32) throw new Error("WEBHOOK_SECRET missing or shorter than 32 characters");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function sign(timestamp: string, body: string) {
  const mac = await crypto.subtle.sign("HMAC", await key(), enc.encode(`${timestamp}.${body}`));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verify(headers: Headers, body: string) {
  const timestamp = headers.get("x-timestamp") ?? "";
  const signature = headers.get("x-signature") ?? "";
  if (!(Math.abs(Date.now() - Number(timestamp)) < 5 * 60_000) || !/^[0-9a-f]{64}$/.test(signature)) return false;
  const bytes = Uint8Array.from(signature.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", await key(), bytes, enc.encode(`${timestamp}.${body}`)); // constant time
}
