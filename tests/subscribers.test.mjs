import { test } from "node:test";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import assert from "node:assert/strict";
import worker, { csv } from "../worker/index.js";
import { subscribeContact } from "../worker/subscribers.js";
import {
  prepareMigration,
  runMigration,
} from "../scripts/migrate-subscribers.mjs";
const env = {
  RESEND_API_KEY: "secret-resend",
  RESEND_SEGMENT_ID: "segment",
  TURNSTILE_SECRET_KEY: "secret-turnstile",
  LOCAL_ADMIN: "true",
};
const valid = {
  name: "Example Person",
  email: "PERSON@example.com",
  consent: true,
  "cf-turnstile-response": "token",
};
const c = (extra = {}) => ({
  object: "contact",
  id: "contact",
  email: "person@example.com",
  first_name: "Example Person",
  last_name: "",
  created_at: "2026-01-01 00:00:00.000+00",
  unsubscribed: false,
  ...extra,
});
const post = (data = valid, headers = {}) =>
  new Request("http://localhost/api/subscribe", {
    method: "POST",
    headers: {
      Origin: "http://localhost",
      "Content-Type": "application/json",
      Accept: "application/json",
      ...headers,
    },
    body: JSON.stringify(data),
  });
const admin = (path) => new Request(`http://localhost/api/admin/${path}`);
function mock(t, responses) {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({ url: String(url), options });
    assert.ok(options.signal, "external requests must have bounded timeouts");
    const next = responses.shift();
    assert.notEqual(next, undefined, "unexpected external call");
    if (next instanceof Error) throw next;
    return typeof next === "function"
      ? next(url, options)
      : Response.json(next[1], { status: next[0] });
  });
  return calls;
}
const challenge = [
  200,
  { success: true, hostname: "localhost", action: "subscribe" },
];
test("valid challenge creates normalized contact, reads status and confirms segment before success", async (t) => {
  const calls = mock(t, [
    challenge,
    [404, {}],
    [201, { object: "contact", id: "contact" }],
    [200, c()],
    [200, { id: "contact" }],
  ]);
  const response = await worker.fetch(post(), env);
  assert.equal(response.status, 200);
  assert.equal(calls.length, 5);
  assert.equal(calls[0].options.body.get("secret"), env.TURNSTILE_SECRET_KEY);
  assert.equal(calls[0].options.body.get("response"), "token");
  assert.deepEqual(JSON.parse(calls[2].options.body), {
    email: "person@example.com",
    first_name: valid.name,
  });
  assert.match(calls[4].url, /contacts\/contact\/segments\/segment$/);
});
test("existing and unsubscribed contacts get indistinguishable public responses without status writes", async (t) => {
  const calls = mock(t, [
    challenge,
    [200, c()],
    [200, { id: "contact" }],
    challenge,
    [200, c({ unsubscribed: true })],
  ]);
  const active = await worker.fetch(post(), env);
  const unsubscribed = await worker.fetch(post(), env);
  assert.deepEqual(await active.json(), await unsubscribed.json());
  assert.equal(calls.length, 5);
  assert.equal(
    calls.some((call) => call.options.method === "PATCH"),
    false,
  );
});
test("duplicate creation race reads existing unsubscribe status without resubscribing", async (t) => {
  const calls = mock(t, [
    [404, {}],
    [409, {}],
    [200, c({ unsubscribed: true })],
  ]);
  assert.equal(
    await subscribeContact(env, valid.name, valid.email),
    "unsubscribed",
  );
  assert.equal(calls.length, 3);
});
for (const code of [
  "invalid-input-response",
  "timeout-or-duplicate",
  "expired",
  "reused",
]) {
  test(`challenge rejected: ${code}`, async (t) => {
    const calls = mock(t, [[200, { success: false, "error-codes": [code] }]]);
    assert.equal((await worker.fetch(post(), env)).status, 400);
    assert.equal(calls.length, 1);
  });
}
test("missing token never contacts either provider", async (t) => {
  const calls = mock(t, []);
  assert.equal(
    (await worker.fetch(post({ ...valid, "cf-turnstile-response": "" }), env))
      .status,
    400,
  );
  assert.equal(calls.length, 0);
});
for (const result of [
  [200, { success: true, hostname: "evil.example", action: "subscribe" }],
  [200, { success: true, hostname: "localhost", action: "other" }],
  [500, {}],
  [200, {}],
  new Error("sensitive upstream content"),
  new DOMException("timeout", "TimeoutError"),
]) {
  test("challenge mismatch or service failure fails closed", async (t) => {
    const calls = mock(t, [result]);
    assert.ok((await worker.fetch(post(), env)).status >= 400);
    assert.equal(calls.length, 1);
  });
}
for (const key of [
  "RESEND_API_KEY",
  "RESEND_SEGMENT_ID",
  "TURNSTILE_SECRET_KEY",
]) {
  test(`missing configuration: ${key}`, async (t) => {
    mock(t, []);
    assert.equal(
      (await worker.fetch(post(), { ...env, [key]: "" })).status,
      503,
    );
  });
}
for (const result of [
  [401, {}],
  [403, {}],
  [422, {}],
  [429, {}],
  [500, {}],
  [200, {}],
  new Error("email secret"),
  new DOMException("timeout", "TimeoutError"),
]) {
  test("Resend error or ambiguous response never produces success or retries", async (t) => {
    const calls = mock(t, [challenge, result]);
    const response = await worker.fetch(post(), env);
    assert.equal(
      response.status,
      Array.isArray(result) && result[0] === 429 ? 429 : 503,
    );
    assert.equal(calls.length, 2);
  });
}
test("segment write failure is not success", async (t) => {
  mock(t, [challenge, [200, c()], [429, {}]]);
  assert.equal((await worker.fetch(post(), env)).status, 429);
});
test("native urlencoded form redirects only after confirmed operation", async (t) => {
  mock(t, [challenge, [200, c()], [200, { id: "contact" }]]);
  const response = await worker.fetch(
    new Request("http://localhost/api/subscribe", {
      method: "POST",
      headers: { Origin: "http://localhost" },
      body: new URLSearchParams({ ...valid, consent: "on" }),
    }),
    env,
  );
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/subscribe/?success=1");
});
test("admin listing and exports retrieve every segment page, sort and retain unsubscribe status", async (t) => {
  const pages = () => [
    [200, { data: [c()], has_more: true }],
    [
      200,
      {
        data: [
          c({
            id: "second",
            created_at: "2026-02-01T00:00:00Z",
            unsubscribed: true,
          }),
        ],
        has_more: false,
      },
    ],
  ];
  const calls = mock(t, [...pages(), ...pages(), ...pages()]);
  const response = await worker.fetch(admin("subscribers"), env);
  const rows = (await response.json()).subscribers;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].status, "unsubscribed");
  assert.equal(new URL(calls[0].url).searchParams.get("segment_id"), "segment");
  assert.equal(new URL(calls[1].url).searchParams.get("after"), "contact");
  for (const format of ["json", "csv"]) {
    const exported = await worker.fetch(admin(`export?format=${format}`), env);
    assert.equal(exported.status, 200);
    assert.match(exported.headers.get("Content-Disposition"), /attachment/);
    assert.equal(exported.headers.get("Cache-Control"), "no-store");
    assert.match(await exported.text(), /unsubscribed/);
  }
});
test("partial pagination and invalid schemas fail rather than report incomplete totals", async (t) => {
  mock(t, [
    [200, { data: [c()], has_more: true }],
    [500, {}],
  ]);
  assert.equal((await worker.fetch(admin("subscribers"), env)).status, 503);
});
test("admin fails closed including fake JWTs and deployed local bypass", async (t) => {
  mock(t, []);
  for (const path of [
    "/admin",
    "/admin/",
    "/admin/index.html",
    "/api/admin/subscribers",
    "/api/admin/export",
  ]) {
    assert.equal(
      (
        await worker.fetch(
          new Request(`https://example.com${path}`, {
            headers: { "Cf-Access-Jwt-Assertion": "fake" },
          }),
          { LOCAL_ADMIN: "true" },
        )
      ).status,
      401,
    );
  }
});
test("validation, cross-origin, size and honeypot checks never call providers", async (t) => {
  mock(t, []);
  for (const [data, expected] of [
    [{ ...valid, consent: false }, 400],
    [{ ...valid, email: "bad" }, 400],
    [{ ...valid, name: "a".repeat(5000) }, 413],
    [{ ...valid, website: "spam" }, 200],
  ])
    assert.equal((await worker.fetch(post(data), env)).status, expected);
  assert.equal(
    (await worker.fetch(post(valid, { Origin: "https://other.example" }), env))
      .status,
    403,
  );
  assert.equal(
    (await worker.fetch(post(valid, { "Content-Type": "text/plain" }), env))
      .status,
    415,
  );
  assert.equal(
    (await worker.fetch(new Request("http://localhost/api/subscribe"), env))
      .status,
    405,
  );
});
test("diagnostics and public errors contain no PII, credentials, tokens or upstream body", async (t) => {
  const logs = [];
  t.mock.method(console, "warn", (...args) => logs.push(args.join(" ")));
  mock(t, [challenge, new Error(JSON.stringify({ ...valid, ...env }))]);
  const response = await worker.fetch(post(), env);
  const output = JSON.stringify(logs) + (await response.text());
  for (const secret of [
    valid.name,
    valid.email,
    "token",
    env.RESEND_API_KEY,
    env.TURNSTILE_SECRET_KEY,
  ])
    assert.ok(!output.includes(secret));
  assert.ok(logs.length);
});
test("CSV neutralizes formulas and quotes correctly", () => {
  const result = csv([
    { name: "=SUM(1,2)", email: 'a"b@example.com', source: "two\nlines" },
  ]);
  assert.ok(result.includes('"\'=SUM(1,2)"'));
  assert.ok(result.includes('"a""b@example.com"'));
  assert.ok(result.includes('"two\nlines"'));
});
test("migration deduplicates only reviewed consent and opts out conservatively", () => {
  const row = {
    id: "a",
    name: "Example",
    email: "Person@example.com",
    subscribedAt: "2025-01-01",
  };
  assert.equal(prepareMigration([row], []).eligible.length, 0);
  assert.equal(
    prepareMigration(
      [row, { ...row, id: "b", email: "person@example.com" }],
      ["a", "b"],
    ).eligible.length,
    1,
  );
  assert.equal(
    prepareMigration([row, { ...row, id: "b", unsubscribed: true }], ["a"])
      .eligible.length,
    0,
  );
});

test("migration dry run makes no network calls; apply is safe to rerun without duplicate creation", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "actypaa-migration-test-"));
  const records = join(directory, "records.json");
  const consent = join(directory, "consent.json");
  const logs = [];
  t.mock.method(console, "log", (line) => logs.push(line));
  t.mock.method(globalThis, "setTimeout", (fn) => {
    fn();
    return 0;
  });
  const calls = mock(t, []);
  try {
    await writeFile(
      records,
      JSON.stringify([
        {
          id: "approved",
          name: "Example Person",
          email: "person@example.com",
          subscribedAt: "2026-01-01",
        },
      ]),
    );
    await writeFile(consent, JSON.stringify(["approved"]));
    const dry = await runMigration([records, consent], {});
    assert.equal(dry.eligible, 1);
    assert.equal(calls.length, 0);
    let stored = false;
    let creates = 0;
    t.mock.method(globalThis, "fetch", async (url, options) => {
      if (url.endsWith("/contacts") && options.method === "POST") {
        creates++;
        stored = true;
        return Response.json({ id: "contact" });
      }
      if (url.endsWith("/segments/segment"))
        return Response.json({ id: "segment" });
      return stored ? Response.json(c()) : Response.json({}, { status: 404 });
    });
    assert.equal(
      (await runMigration([records, consent, "--apply"], env)).created,
      1,
    );
    assert.equal(
      (await runMigration([records, consent, "--apply"], env)).existing,
      1,
    );
    assert.equal(creates, 1);
    assert.ok(logs.every((line) => !line.includes("person@example.com")));
  } finally {
    // The only deletion target is the freshly-created temporary test directory.
    assert.equal(resolve(dirname(directory)), resolve(tmpdir()));
    assert.ok(directory.includes("actypaa-migration-test-"));
    await rm(directory, { recursive: true, force: true });
  }
});
test("malformed JSON, array payloads, missing consent and missing origin are rejected without providers", async (t) => {
  mock(t, []);
  assert.equal((await worker.fetch(post([]), env)).status, 400);
  assert.equal((await worker.fetch(post(null), env)).status, 400);
  assert.equal(
    (await worker.fetch(post({ ...valid, consent: undefined }), env)).status,
    400,
  );
  assert.equal(
    (
      await worker.fetch(
        new Request("http://localhost/api/subscribe", {
          method: "POST",
          headers: {
            Origin: "http://localhost",
            "Content-Type": "application/json",
          },
          body: "{",
        }),
        env,
      )
    ).status,
    400,
  );
  const request = post();
  request.headers.delete("Origin");
  assert.equal((await worker.fetch(request, env)).status, 403);
});
test("trusted Cloudflare IP is forwarded but untrusted header alone is ignored", async (t) => {
  const calls = mock(t, [
    challenge,
    [200, c({ unsubscribed: true })],
    challenge,
    [200, c({ unsubscribed: true })],
  ]);
  const trusted = post(valid, { "CF-Connecting-IP": "192.0.2.1" });
  Object.defineProperty(trusted, "cf", { value: { colo: "TEST" } });
  assert.equal((await worker.fetch(trusted, env)).status, 200);
  assert.equal(calls[0].options.body.get("remoteip"), "192.0.2.1");
  assert.equal(
    (await worker.fetch(post(valid, { "CF-Connecting-IP": "192.0.2.2" }), env))
      .status,
    200,
  );
  assert.equal(calls[2].options.body.has("remoteip"), false);
});
test("repeated pagination cursor and malformed contact status fail closed", async (t) => {
  mock(t, [
    [200, { data: [c()], has_more: true }],
    [200, { data: [c()], has_more: true }],
    [200, { data: [c({ unsubscribed: undefined })], has_more: false }],
  ]);
  assert.equal((await worker.fetch(admin("subscribers"), env)).status, 503);
  assert.equal(
    (await worker.fetch(admin("export?format=json"), env)).status,
    503,
  );
});

// Resend docs show a Segment ID in this example, but the official SDK's
// contact-segments.spec.ts uses a Contact ID. Neither schema guarantees equality.
for (const id of ["contact", "segment", "opaque-membership-acknowledgement"]) {
  test(`segment acknowledgement validates its schema without assuming ID semantics: ${id}`, async (t) => {
    const calls = mock(t, [
      challenge,
      [200, c({ first_name: null, last_name: null, properties: {} })],
      [200, { id }],
    ]);
    assert.equal((await worker.fetch(post(), env)).status, 200);
    assert.equal(calls.length, 3);
    assert.equal(
      calls[2].url,
      "https://api.resend.com/contacts/contact/segments/segment",
    );
  });
}
test("new and already-associated contacts both accept the SDK segment response", async (t) => {
  const calls = mock(t, [
    challenge,
    [404, {}],
    [201, { object: "contact", id: "contact" }],
    [200, c()],
    [200, { id: "contact" }],
    challenge,
    [200, c()],
    [200, { id: "contact" }],
  ]);
  assert.equal((await worker.fetch(post(), env)).status, 200);
  assert.equal((await worker.fetch(post(), env)).status, 200);
  assert.equal(
    calls.filter(
      (call) =>
        call.options.method === "POST" && call.url.endsWith("/contacts"),
    ).length,
    1,
  );
  assert.equal(calls.length, 8);
});
test("active duplicate-create race retrieves authoritative contact and confirms membership", async (t) => {
  const calls = mock(t, [
    [404, {}],
    [409, {}],
    [200, c()],
    [200, { id: "contact" }],
  ]);
  assert.equal(
    await subscribeContact(env, valid.name, valid.email),
    "existing",
  );
  assert.equal(calls.length, 4);
});
test("unsubscribe discovered after successful creation prevents segment writes", async (t) => {
  const calls = mock(t, [
    [404, {}],
    [201, { object: "contact", id: "contact" }],
    [200, c({ unsubscribed: true })],
  ]);
  assert.equal(
    await subscribeContact(env, valid.name, valid.email),
    "unsubscribed",
  );
  assert.equal(calls.length, 3);
});
for (const failure of [
  [429, {}],
  [500, {}],
  [200, {}],
  new DOMException("private timeout detail", "TimeoutError"),
]) {
  test("contact created before failed association is reused by a safe subsequent submission", async (t) => {
    const calls = mock(t, [
      challenge,
      [404, {}],
      [201, { object: "contact", id: "contact" }],
      [200, c()],
      failure,
      challenge,
      [200, c()],
      [200, { id: "contact" }],
    ]);
    assert.equal(
      (await worker.fetch(post(), env)).status,
      Array.isArray(failure) && failure[0] === 429 ? 429 : 503,
    );
    assert.equal(calls.length, 5, "no automatic write retry");
    assert.equal((await worker.fetch(post(), env)).status, 200);
    assert.equal(calls.length, 8);
    assert.equal(
      calls.filter(
        (call) =>
          call.url.endsWith("/contacts") && call.options.method === "POST",
      ).length,
      1,
    );
  });
}
for (const status of [201, 409]) {
  test(`missing post-create contact after HTTP ${status} cannot become success`, async (t) => {
    const logs = [];
    t.mock.method(console, "warn", (...args) => logs.push(args));
    const calls = mock(t, [
      [404, {}],
      [status, { id: "contact" }],
      [404, {}],
    ]);
    await assert.rejects(subscribeContact(env, valid.name, valid.email));
    assert.equal(calls.length, 3);
    const log = logs.find((row) => row[0] === "subscriber_response_invalid");
    assert.equal(log[1], "retrieve_created_contact");
    assert.equal(log[2].status, 404);
    assert.equal(log[2].reason, "missing_after_create");
  });
}
const invalidCases = [
  ["retrieve_contact", [], {}, ["id", "email", "unsubscribed", "created_at"]],
  ["retrieve_contact", [], c({ unsubscribed: null }), ["unsubscribed"]],
  ["retrieve_contact", [], c({ created_at: "invalid" }), ["created_at"]],
  ["retrieve_contact", [], c({ email: "other@example.com" }), ["email"]],
  ["create_contact", [[404, {}]], { object: "contact" }, ["id"]],
  [
    "retrieve_created_contact",
    [
      [404, {}],
      [201, { id: "contact", object: "contact" }],
    ],
    c({ unsubscribed: undefined }),
    ["unsubscribed"],
  ],
  ["add_to_segment", [[200, c()]], { id: "" }, ["id"]],
  ["add_to_segment", [[200, c()]], { id: 42 }, ["id"]],
  ["add_to_segment", [[200, c()]], { data: { id: "contact" } }, ["id"]],
];
for (const [operation, prefix, data, fields] of invalidCases) {
  test(`invalid ${operation} response identifies operation/status/fields without leaking data`, async (t) => {
    const logs = [];
    t.mock.method(console, "warn", (...args) => logs.push(args));
    const privatePayload = {
      ...data,
      [valid.email]: env.RESEND_API_KEY,
      name: valid.name,
      token: valid["cf-turnstile-response"],
      authorization: env.TURNSTILE_SECRET_KEY,
    };
    const calls = mock(t, [challenge, ...prefix, [200, privatePayload]]);
    const response = await worker.fetch(post(), env);
    assert.equal(response.status, 503);
    assert.equal(calls.length, prefix.length + 2);
    const diagnostic = logs.find(
      (row) => row[0] === "subscriber_response_invalid",
    );
    assert.equal(diagnostic[1], operation);
    assert.equal(diagnostic[2].status, 200);
    assert.deepEqual(diagnostic[2].invalidFields, fields);
    const output = JSON.stringify(logs) + (await response.text());
    for (const secret of [
      valid.email,
      valid.email.toLowerCase(),
      valid.name,
      valid["cf-turnstile-response"],
      env.RESEND_API_KEY,
      env.TURNSTILE_SECRET_KEY,
      "other@example.com",
    ])
      assert.ok(!output.includes(secret));
    assert.ok(!output.includes("authorization"));
  });
}
for (const data of [null, [], "unexpected", { id: "   " }]) {
  test("non-object and blank-ID acknowledgements fail closed", async (t) => {
    mock(t, [challenge, [200, c()], [200, data]]);
    assert.equal((await worker.fetch(post(), env)).status, 503);
  });
}
for (const operation of [
  "retrieve_contact",
  "create_contact",
  "retrieve_created_contact",
  "add_to_segment",
]) {
  const prefix = {
    retrieve_contact: [],
    create_contact: [[404, {}]],
    retrieve_created_contact: [
      [404, {}],
      [201, { id: "contact" }],
    ],
    add_to_segment: [[200, c()]],
  }[operation];
  for (const failure of [
    [401, {}],
    [429, {}],
    new Error("private upstream failure"),
    new DOMException("private timeout", "TimeoutError"),
  ]) {
    test(`${operation} HTTP/network failure is labelled and never retried`, async (t) => {
      const logs = [];
      t.mock.method(console, "warn", (...args) => logs.push(args));
      const calls = mock(t, [challenge, ...prefix, failure]);
      const response = await worker.fetch(post(), env);
      assert.equal(
        response.status,
        Array.isArray(failure) && failure[0] === 429 ? 429 : 503,
      );
      assert.equal(calls.length, prefix.length + 2);
      assert.ok(
        logs.some(
          (row) =>
            row[0] === "subscriber_service_failure" && row.at(-1) === operation,
        ),
      );
      assert.ok(!JSON.stringify(logs).includes("private"));
    });
  }
}
for (const operation of [
  "retrieve_contact",
  "create_contact",
  "retrieve_created_contact",
  "add_to_segment",
  "list_contacts",
]) {
  test(`malformed JSON gets response diagnostics for ${operation}`, async (t) => {
    const logs = [];
    t.mock.method(console, "warn", (...args) => logs.push(args));
    const prefix = {
      retrieve_contact: [],
      create_contact: [[404, {}]],
      retrieve_created_contact: [
        [404, {}],
        [201, { id: "contact" }],
      ],
      add_to_segment: [[200, c()]],
      list_contacts: [],
    }[operation];
    mock(t, [
      ...(operation === "list_contacts" ? [] : [challenge]),
      ...prefix,
      () => new Response('{"email":"private@example.com"', { status: 200 }),
    ]);
    const response = await worker.fetch(
      operation === "list_contacts" ? admin("subscribers") : post(),
      env,
    );
    assert.equal(response.status, 503);
    const log = logs.find((row) => row[0] === "subscriber_response_invalid");
    assert.equal(log[1], operation);
    assert.equal(log[2].reason, "invalid_json");
    assert.ok(!JSON.stringify(logs).includes("private@example.com"));
  });
}
test("documented contact list timestamps and nullable names produce usable sorted exports", async (t) => {
  mock(t, [
    [
      200,
      {
        object: "list",
        has_more: false,
        data: [
          c({
            first_name: null,
            last_name: null,
            created_at: "2026-10-06 23:47:56.678+00",
          }),
        ],
      },
    ],
  ]);
  const response = await worker.fetch(admin("subscribers"), env);
  assert.equal(response.status, 200);
  const row = (await response.json()).subscribers[0];
  assert.equal(row.subscribedAt, "2026-10-06T23:47:56.678Z");
  assert.equal(row.name, "");
});
