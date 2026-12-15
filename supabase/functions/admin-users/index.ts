type Action = { action: "lock" | "unlock"; user_id: string };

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

async function parseRequest(request: Request): Promise<Action | null> {
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json") || !request.body) return null;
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
    if ((value.action !== "lock" && value.action !== "unlock") || typeof value.user_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.user_id)) return null;
    return { action: value.action, user_id: value.user_id.toLowerCase() };
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

export async function handler(request: Request): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "POST") return response(400, "invalid_request");
  const authorization = request.headers.get("authorization");
  if (!authorization || !/^Bearer \S+$/i.test(authorization)) return response(401, "unauthorized");
  const input = await parseRequest(request);
  if (!input) return response(400, "invalid_request");
  const url = Deno.env.get("SUPABASE_URL")?.replace(/\/$/, "");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return response(500, "server_error");
  const adminHeaders = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const send = (path: string, options: RequestInit = {}) => fetch(`${url}${path}`, {
    ...options, headers: { ...adminHeaders, ...options.headers }, signal: AbortSignal.timeout(15000),
  });
  try {
    const verified = await send("/auth/v1/user", { headers: { Authorization: authorization } });
    if (!verified.ok) return response(verified.status === 401 || verified.status === 403 ? 401 : 500,
      verified.status === 401 || verified.status === 403 ? "unauthorized" : "server_error");
    const caller = await verified.json();
    if (typeof caller.id !== "string" || !/^[0-9a-f-]{36}$/i.test(caller.id)) return response(401, "unauthorized");
    const profileResponse = await send(`/rest/v1/profiles?id=eq.${encodeURIComponent(caller.id)}&select=role,locked_at`);
    if (!profileResponse.ok) return response(500, "server_error");
    const profiles = await profileResponse.json();
    if (profiles.length !== 1 || profiles[0].role !== "admin" || profiles[0].locked_at !== null) return response(403, "forbidden");
    if (caller.id.toLowerCase() === input.user_id) return response(403, "protected_user");
    const targetResponse = await send(`/rest/v1/profiles?id=eq.${input.user_id}&select=role`);
    if (!targetResponse.ok) return response(500, "server_error");
    const targets = await targetResponse.json();
    if (targets.length !== 1) return response(404, "user_not_found");
    if (targets[0].role !== "student") return response(403, "protected_user");
    const recordLock = async (locked_at: string | null): Promise<boolean> => {
      const updated = await send(`/rest/v1/profiles?id=eq.${input.user_id}&role=eq.student&select=id`, {
        method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ locked_at }),
      });
      return updated.ok && (await updated.json()).length === 1;
    };
    if (input.action === "lock" && !await recordLock(new Date().toISOString())) return response(500, "server_error");
    const banned = await send(`/auth/v1/admin/users/${input.user_id}`, {
      method: "PUT", body: JSON.stringify({ ban_duration: input.action === "lock" ? "876000h" : "none" }),
    });
    if (!banned.ok) return response(500, "server_error");
    if (input.action === "unlock" && !await recordLock(null)) return response(500, "server_error");
    return response(200);
  } catch {
    return response(500, "server_error");
  }
}

if (import.meta.main) Deno.serve(handler);
