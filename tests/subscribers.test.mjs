import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { csv } from "../worker/index.js";

function bucket() {
  const data = new Map();
  return {
    data,
    async put(key, value) {
      data.set(key, value);
    },
    async get(key) {
      return data.has(key)
        ? { json: async () => JSON.parse(data.get(key)) }
        : null;
    },
    async list({ cursor }) {
      const keys = [...data.keys()];
      const start = Number(cursor || 0);
      return {
        objects: keys.slice(start, start + 1).map((key) => ({ key })),
        truncated: start + 1 < keys.length,
        cursor: String(start + 1),
      };
    },
  };
}
const post = (data, origin = "http://localhost") =>
  new Request("http://localhost/api/subscribe", {
    method: "POST",
    headers: {
      Origin: origin,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(data),
  });
const valid = {
  name: "Hamish, Example",
  email: "hamish@example.com",
  consent: true,
};
test("signup validates, stores independent JSON objects, and admin follows all R2 pages", async () => {
  const env = { SUBSCRIBERS: bucket(), LOCAL_ADMIN: "true" };
  for (let i = 0; i < 2; i++)
    assert.equal((await worker.fetch(post(valid), env)).status, 200);
  assert.equal(env.SUBSCRIBERS.data.size, 2);
  const response = await worker.fetch(
    new Request("http://localhost/api/admin/subscribers"),
    env,
  );
  assert.equal((await response.json()).subscribers.length, 2);
  for (const format of ["json", "csv"]) {
    const exported = await worker.fetch(
      new Request(`http://localhost/api/admin/export?format=${format}`),
      env,
    );
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get("Content-Disposition"), /attachment/);
    assert.equal(exported.headers.get("Cache-Control"), "no-store");
  }
});
test("admin fails closed including fake JWTs and deployed local bypass", async () => {
  for (const path of [
    "/admin",
    "/admin/",
    "/admin/index.html",
    "/api/admin/subscribers",
    "/api/admin/export",
  ]) {
    const response = await worker.fetch(
      new Request(`https://example.com${path}`, {
        headers: { "Cf-Access-Jwt-Assertion": "fake" },
      }),
      { LOCAL_ADMIN: "true" },
    );
    assert.equal(response.status, 401);
  }
});
test("invalid, cross-origin, oversized and honeypot submissions never write", async () => {
  const env = { SUBSCRIBERS: bucket() };
  assert.equal(
    (await worker.fetch(post({ ...valid, consent: false }), env)).status,
    400,
  );
  assert.equal(
    (await worker.fetch(post({ ...valid, email: "bad" }), env)).status,
    400,
  );
  assert.equal(
    (await worker.fetch(post(valid, "https://other.example"), env)).status,
    403,
  );
  assert.equal(
    (await worker.fetch(post({ ...valid, name: "a".repeat(5000) }), env))
      .status,
    413,
  );
  assert.equal(
    (await worker.fetch(post({ ...valid, website: "spam" }), env)).status,
    200,
  );
  assert.equal(env.SUBSCRIBERS.data.size, 0);
});
test("CSV quotes commas, quotes, newlines and neutralises spreadsheet formula cells", () => {
  const result = csv([
    { name: "=SUM(1,2)", email: 'a"b@example.com', source: "two\nlines" },
  ]);
  assert.ok(result.includes('"\'=SUM(1,2)"'));
  assert.ok(result.includes('"a""b@example.com"'));
  assert.ok(result.includes('"two\nlines"'));
});
