import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";

let environment;
globalThis.Deno = { env: { get: (name) => environment[name] } };
const { handler } = await import("./index.ts");
const adminId = "aaaaaaaa-0000-0000-0000-000000000001";
const studentId = "bbbbbbbb-0000-0000-0000-000000000002";
const input = { action: "lock", user_id: studentId };
let calls;

beforeEach(() => {
  environment = { SUPABASE_URL: "https://local.invalid", SUPABASE_SERVICE_ROLE_KEY: "test-placeholder" };
  calls = [];
  globalThis.fetch = async () => { throw new Error("Unexpected request"); };
});

function request(body = input, authorization = "Bearer caller-jwt", method = "POST") {
  return new Request("https://local.invalid/functions/v1/admin-users", {
    method, headers: { "Content-Type": "application/json", ...(authorization ? { Authorization: authorization } : {}) },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
}
function reply(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}
function mockResponses(responses) {
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options, body: options.body ? JSON.parse(options.body) : undefined });
    assert.ok(responses.length);
    const result = responses.shift();
    if (result instanceof Error) throw result;
    return result;
  };
}
function allowed() {
  return [reply({ id: adminId }), reply([{ role: "admin", locked_at: null }]), reply([{ role: "student" }])];
}

test("lock verifies the caller and records the lock before banning", async () => {
  mockResponses([...allowed(), reply([{ id: studentId }]), reply({ id: studentId })]);
  const result = await handler(request());
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { ok: true });
  assert.ok(calls[0].url.endsWith("/auth/v1/user"));
  assert.equal(calls[0].options.headers.Authorization, "Bearer caller-jwt");
  assert.equal(calls[1].options.headers.Authorization, "Bearer test-placeholder");
  assert.ok(calls[1].url.includes(adminId));
  assert.ok(calls[2].url.includes(studentId));
  assert.equal(calls[3].options.method, "PATCH");
  assert.ok(calls[3].url.includes("role=eq.student"));
  assert.ok(Number.isFinite(Date.parse(calls[3].body.locked_at)));
  assert.ok(calls[4].url.endsWith(`/auth/v1/admin/users/${studentId}`));
  assert.equal(calls[4].options.method, "PUT");
  assert.deepEqual(calls[4].body, { ban_duration: "876000h" });
  for (const call of calls) assert.ok(call.options.signal instanceof AbortSignal);
});

test("unlock removes the ban before clearing the database lock", async () => {
  mockResponses([...allowed(), reply({ id: studentId }), reply([{ id: studentId }])]);
  assert.equal((await handler(request({ ...input, action: "unlock" }))).status, 200);
  assert.deepEqual(calls[3].body, { ban_duration: "none" });
  assert.deepEqual(calls[4].body, { locked_at: null });
});

test("missing and malformed bearer tokens are rejected before network calls", async () => {
  for (const token of ["", "Basic abc", "Bearer a b"]) {
    assert.equal((await handler(request(input, token))).status, 401);
  }
  assert.equal(calls.length, 0);
});

test("invalid JWT is rejected by Auth", async () => {
  mockResponses([reply({ error: "invalid" }, 401)]);
  assert.equal((await handler(request())).status, 401);
  assert.equal(calls.length, 1);
});

for (const profile of [{ role: "student", locked_at: null }, { role: "admin", locked_at: "2026-12-15" }]) {
  test(`denies ${profile.role} caller with locked_at=${profile.locked_at}`, async () => {
    mockResponses([reply({ id: adminId }), reply([profile])]);
    assert.equal((await handler(request())).status, 403);
    assert.equal(calls.length, 2);
  });
}

test("self target is refused", async () => {
  mockResponses([reply({ id: adminId }), reply([{ role: "admin", locked_at: null }])]);
  assert.equal((await handler(request({ ...input, user_id: adminId }))).status, 403);
  assert.equal(calls.length, 2);
});

test("another admin target is refused for both actions", async () => {
  for (const action of ["lock", "unlock"]) {
    mockResponses([reply({ id: adminId }), reply([{ role: "admin", locked_at: null }]), reply([{ role: "admin" }])]);
    assert.equal((await handler(request({ ...input, action }))).status, 403);
  }
  assert.equal(calls.length, 6);
});

test("missing target is reported without mutation", async () => {
  mockResponses([reply({ id: adminId }), reply([{ role: "admin", locked_at: null }]), reply([])]);
  assert.equal((await handler(request())).status, 404);
  assert.equal(calls.length, 3);
});

test("invalid input and injection attempts never reach network", async () => {
  for (const body of [null, [], {}, { ...input, action: "delete" }, { ...input, user_id: `${studentId}&role=eq.admin` }]) {
    assert.equal((await handler(request(body))).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("oversized and malformed JSON is rejected", async () => {
  for (const body of ["{", JSON.stringify({ ...input, extra: "x".repeat(17000) })]) {
    const result = await handler(new Request("https://local.invalid", {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer caller-jwt" }, body,
    }));
    assert.equal(result.status, 400);
  }
});

test("failed lock record prevents Auth ban", async () => {
  mockResponses([...allowed(), reply([], 200)]);
  assert.equal((await handler(request())).status, 500);
  assert.equal(calls.length, 4);
});

test("failed Auth ban keeps the recorded database lock", async () => {
  mockResponses([...allowed(), reply([{ id: studentId }]), reply({}, 500)]);
  assert.equal((await handler(request())).status, 500);
  assert.equal(calls.length, 5);
  assert.notEqual(calls[3].body.locked_at, null);
});

test("uncertain ban outcome keeps the recorded lock", async () => {
  mockResponses([...allowed(), reply([{ id: studentId }]), new Error("timeout")]);
  assert.equal((await handler(request())).status, 500);
  assert.equal(calls.length, 5);
});

test("failed unban never clears locked_at", async () => {
  mockResponses([...allowed(), reply({}, 500)]);
  assert.equal((await handler(request({ ...input, action: "unlock" }))).status, 500);
  assert.equal(calls.length, 4);
});

test("failed unlock record reports error after unban, without claiming success", async () => {
  mockResponses([...allowed(), reply({ id: studentId }), reply({}, 500)]);
  assert.equal((await handler(request({ ...input, action: "unlock" }))).status, 500);
});

test("missing configuration returns a generic error", async () => {
  environment = {};
  assert.equal((await handler(request())).status, 500);
});

test("missing caller profile and profile lookup failures fail closed", async () => {
  for (const result of [reply([]), reply({}, 500)]) {
    mockResponses([reply({ id: adminId }), result]);
    assert.ok([403, 500].includes((await handler(request())).status));
  }
});

test("OPTIONS provides CORS and methods are limited", async () => {
  const result = await handler(request(undefined, "", "OPTIONS"));
  assert.equal(result.status, 204);
  assert.equal(result.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(result.headers.get("Cache-Control"), "no-store");
  assert.equal((await handler(request(undefined, "", "GET"))).status, 400);
});
