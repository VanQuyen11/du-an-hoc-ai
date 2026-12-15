type Signup = { code: string; email: string; password: string; display_name: string };
type Claim = { invitation_id: string; claimed_at: string };

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function response(status: number, error?: string): Response {
  return new Response(JSON.stringify(error ? { error } : { ok: true }), { status, headers });
}

async function parseRequest(request: Request): Promise<Signup | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16384) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    const body: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    const value = body as Record<string, unknown>;
    if (!["code", "email", "password", "display_name"].every((key) => typeof value[key] === "string")) return null;
    const input = value as Signup;
    if (input.code.length < 16 || input.code.length > 256 || input.code !== input.code.trim()) return null;
    if (input.email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) return null;
    if (input.password.length < 8 || input.password.length > 128) return null;
    if (!input.display_name.trim() || input.display_name.length > 100) return null;
    return { ...input, display_name: input.display_name.trim() };
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function handler(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return response(400, "invalid_request");
  const input = await parseRequest(request);
  if (!input) return response(400, "invalid_request");
  const url = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return response(500, "server_error");
  const adminHeaders = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const rpc = async (name: string, payload: object): Promise<Response> =>
    await fetch(`${url}/rest/v1/rpc/${name}`, {
      method: "POST", headers: adminHeaders, body: JSON.stringify(payload), signal: AbortSignal.timeout(15000),
    });
  try {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.code));
    const codeHash = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const claimed = await rpc("claim_invitation", { p_code_hash: codeHash });
    if (!claimed.ok) return response(500, "server_error");
    const claims: Claim[] = await claimed.json();
    const claim = claims[0];
    if (!claim) return response(403, "invalid_or_expired_code");
    const created = await fetch(`${url}/auth/v1/admin/users`, {
      method: "POST", headers: adminHeaders, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ email: input.email, password: input.password, email_confirm: true,
        user_metadata: { display_name: input.display_name } }),
    });
    const user = await created.json();
    if (!created.ok) {
      const duplicate = user.code === "email_exists" || user.error_code === "email_exists";
      const rejected = duplicate || user.code === "weak_password" || user.error_code === "weak_password" ||
        user.code === "email_address_invalid" || user.error_code === "email_address_invalid";
      if (rejected) await rpc("release_invitation", { p_id: claim.invitation_id, p_claimed_at: claim.claimed_at });
      return duplicate ? response(409, "email_taken") : response(rejected ? 400 : 500, rejected ? "invalid_request" : "server_error");
    }
    if (typeof user.id !== "string") return response(500, "server_error");
    const finished = await rpc("finish_invitation", {
      p_id: claim.invitation_id, p_claimed_at: claim.claimed_at, p_user_id: user.id,
    });
    if (!finished.ok || await finished.json() !== true) return response(500, "server_error");
    return response(200);
  } catch {
    return response(500, "server_error");
  }
}

if (import.meta.main) Deno.serve(handler);
