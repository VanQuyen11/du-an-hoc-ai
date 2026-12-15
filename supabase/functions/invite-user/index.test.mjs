import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { createHash } from "node:crypto";

let environment;
globalThis.Deno = { env: { get: (name) => environment[name] } };
const { handler } = await import("./index.ts");
const input = { code: "test-invitation-code-1234", email: "student@example.invalid", password: "test-password-1234", display_name: "Student" };
const claim = { invitation_id: "66666666-0000-0000-0000-000000000006", claimed_at: "2026-12-15T00:00:00.123456+00:00" };
const userId = "aaaaaaaa-0000-0000-0000-000000000001";
let calls;

beforeEach(() => {
  environment = { SUPABASE_URL: "https://local.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-placeholder" };
  calls = [];
  globalThis.fetch = async () => { throw new Error("Unexpected network request"); };
});

function request(body = input, method = "POST") {
  return new Request("https://local.invalid/functions/v1/invite-user", {
    method, headers: { "Content-Type": "application/json" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}

function reply(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}

function mockResponses(responses) {
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: JSON.parse(options.body) });
    assert.ok(responses.length > 0);
    const value = responses.shift();
    if (value instanceof Error) throw value;
    return value;
  };
}

test("success hashes the code server-side and uses claim timestamp to finish", async () => {
  mockResponses([reply([claim]), reply({ id: userId }), reply(true)]);
  const result = await handler(request());
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { ok: true });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[0].body, { p_code_hash: createHash("sha256").update(input.code).digest("hex") });
  assert.ok(calls[0].url.endsWith("/rpc/claim_invitation"));
  assert.ok(calls[1].url.endsWith("/auth/v1/admin/users"));
  assert.equal(calls[1].body.email_confirm, true);
  assert.deepEqual(calls[1].body.user_metadata, { display_name: "Student" });
  assert.equal(calls[1].options.headers.Authorization, "Bearer test-placeholder");
  assert.deepEqual(calls[2].body, { p_id: claim.invitation_id, p_claimed_at: claim.claimed_at, p_user_id: userId });
});

for (const state of ["unknown", "expired", "revoked", "used"]) {
  test(`${state} invitation does not reach Auth`, async () => {
    mockResponses([reply([])]);
    const result = await handler(request());
    assert.equal(result.status, 403);
    assert.deepEqual(await result.json(), { error: "invalid_or_expired_code" });
    assert.equal(calls.length, 1);
  });
}

test("existing email releases only its own claim and returns the contract error", async () => {
  mockResponses([reply([claim]), reply({ code: "email_exists" }, 422), reply(true)]);
  const result = await handler(request());
  assert.equal(result.status, 409);
  assert.deepEqual(await result.json(), { error: "email_taken" });
  assert.ok(calls[2].url.endsWith("/rpc/release_invitation"));
  assert.deepEqual(calls[2].body, { p_id: claim.invitation_id, p_claimed_at: claim.claimed_at });
});

test("uncertain Auth outcome fails closed without releasing the claim", async () => {
  mockResponses([reply([claim]), new Error("Network timeout")]);
  const result = await handler(request());
  assert.equal(result.status, 500);
  assert.deepEqual(await result.json(), { error: "server_error" });
  assert.equal(calls.length, 2);
});

test("server failure from Auth does not release the claim", async () => {
  mockResponses([reply([claim]), reply({ code: "unexpected_failure" }, 500)]);
  assert.equal((await handler(request())).status, 500);
  assert.equal(calls.length, 2);
});

test("failed completion returns server_error without unlocking a created user", async () => {
  mockResponses([reply([claim]), reply({ id: userId }), reply(false)]);
  assert.equal((await handler(request())).status, 500);
  assert.equal(calls.length, 3);
});

test("invalid input is rejected before any server request", async () => {
  for (const body of [null, [], {}, { ...input, password: "short" }, { ...input, email: "bad" },
    { ...input, display_name: " " }, { ...input, code: "short" }, { ...input, code: ` ${input.code}` }]) {
    const result = await handler(request(body));
    assert.equal(result.status, 400);
    assert.deepEqual(await result.json(), { error: "invalid_request" });
  }
});

test("malformed and oversized JSON bodies are rejected", async () => {
  for (const body of ["{", JSON.stringify({ ...input, extra: "x".repeat(17000) })]) {
    const result = await handler(new Request("https://local.invalid", { method: "POST", headers: { "Content-Type": "application/json" }, body }));
    assert.equal(result.status, 400);
  }
});

test("missing environment returns a generic error", async () => {
  environment = {};
  const result = await handler(request());
  assert.equal(result.status, 500);
  assert.deepEqual(await result.json(), { error: "server_error" });
});

test("OPTIONS and unsupported methods never reach Auth", async () => {
  assert.equal((await handler(request(undefined, "OPTIONS"))).status, 204);
  assert.equal((await handler(request(undefined, "GET"))).status, 400);
});

test("two simultaneous requests with an atomic claim create at most one user", async () => {
  let claimed = false;
  let createdCount = 0;
  globalThis.fetch = async (url) => {
    if (url.endsWith("claim_invitation")) {
      if (claimed) return reply([]);
      claimed = true;
      return reply([claim]);
    }
    if (url.endsWith("/admin/users")) {
      createdCount++;
      return reply({ id: userId });
    }
    if (url.endsWith("finish_invitation")) return reply(true);
    throw new Error("Unexpected URL");
  };
  const results = await Promise.all([handler(request()), handler(request())]);
  assert.deepEqual(results.map((result) => result.status).sort(), [200, 403]);
  assert.equal(createdCount, 1);
});
