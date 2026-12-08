// Optional UI suite: real static Astro build, mocked Turnstile script and Worker responses.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { createBuildWorkspace } from "./helpers/build-workspace.mjs";
let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  throw Error(
    "Install optional tooling: npm install --no-save --package-lock=false playwright; npx playwright install chromium",
  );
}
const workspace = await createBuildWorkspace();
let browser;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const path = url.pathname;
    const file = path.endsWith("/") ? `${path}index.html` : path;
    res.setHeader(
      "Content-Type",
      path.endsWith(".js")
        ? "application/javascript"
        : path.endsWith(".css")
          ? "text/css"
          : "text/html",
    );
    let data = await readFile(workspace.root + "/dist" + file);
    if (url.searchParams.has("native"))
      data = Buffer.from(
        data
          .toString()
          .replace(/<script\b[^>]*type="module"[^>]*>[\s\S]*?<\/script>/g, ""),
      );
    res.end(data);
  } catch {
    res.writeHead(404).end();
  }
});
try {
  await workspace.write(".env", "PUBLIC_TURNSTILE_SITE_KEY=mock-public-key\n");
  workspace.build();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // No Cloudflare request is sent. Simulate its official hidden-field contract/reset API.
  await page.route("https://challenges.cloudflare.com/**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `
    function render() {
      if (typeof window.actypaaChallengeExpired !== 'function' || typeof window.actypaaChallengeError !== 'function') {
        throw new Error('Turnstile callbacks must exist before widget rendering');
      }
      document.querySelectorAll('.cf-turnstile').forEach(widget => {
        const token = document.createElement('input');
        token.type = 'hidden'; token.name = 'cf-turnstile-response'; token.value = 'mock-token';
        widget.append(token);
        widget.style.height = '65px';
      });
      window.turnstile = { reset(widget) { widget.querySelector('input').value = ''; window.resetCount = (window.resetCount || 0) + 1; } };
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', render); else render();
  `,
    }),
  );
  // Block all unrelated external requests (fonts, analytics, etc.).
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (
      url.startsWith(origin) ||
      url.startsWith("https://challenges.cloudflare.com/")
    )
      return route.fallback();
    return route.abort();
  });
  const fill = async () => {
    await page.locator("[name=name]").fill("Example Person");
    await page.locator("[name=email]").fill("person@example.com");
    await page.locator("[name=consent]").check();
  };
  for (const path of ["/", "/subscribe/"]) {
    await page.goto(origin + path);
    await page.waitForFunction(() => !!window.turnstile);
    await fill();
    assert.equal(
      await page.locator("[name=cf-turnstile-response]").inputValue(),
      "mock-token",
    );
    await page.locator(".cf-turnstile").evaluate((widget) => {
      widget.querySelector("input").value = "";
    });
    await page.locator("button[type=submit]").click();
    await page
      .getByRole("status")
      .filter({ hasText: "Please complete the security check" })
      .waitFor();
    assert.equal(
      await page.locator("[name=name]").inputValue(),
      "Example Person",
    );
    await page.locator(".cf-turnstile").evaluate((widget) => {
      widget.querySelector("input").value = "mock-token";
    });
    let finish;
    let requests = 0;
    await page.route("**/api/subscribe", async (route) => {
      requests++;
      const body = new URLSearchParams(route.request().postData());
      assert.equal(body.get("cf-turnstile-response"), "mock-token");
      assert.equal(body.get("consent"), "on");
      await new Promise((resolve) => {
        finish = resolve;
      });
      await route.fulfill({
        status: 503,
        json: { error: "Please try again later." },
      });
    });
    await page.locator("button[type=submit]").click();
    await page.waitForFunction(
      () => document.querySelector("form").getAttribute("aria-busy") === "true",
    );
    assert.equal(await page.locator("button[type=submit]").isDisabled(), true);
    // Synthetic repeated submit exercises the in-flight guard too.
    await page
      .locator("form")
      .evaluate((form) =>
        form.dispatchEvent(new Event("submit", { cancelable: true })),
      );
    assert.equal(requests, 1);
    finish();
    await page
      .getByRole("status")
      .filter({ hasText: "Please try again later." })
      .waitFor();
    assert.equal(
      await page.locator("[name=name]").inputValue(),
      "Example Person",
    );
    assert.equal(
      await page.locator("[name=cf-turnstile-response]").inputValue(),
      "",
    );
    assert.equal(await page.locator("button[type=submit]").isEnabled(), true);
    await page.unroute("**/api/subscribe");
    await page.locator(".cf-turnstile").evaluate((widget) => {
      widget.querySelector("input").value = "fresh-token";
    });
    await page.route("**/api/subscribe", (route) =>
      route.fulfill({
        json: { ok: true, message: "Your request has been processed." },
      }),
    );
    await page.locator("button[type=submit]").click();
    await page
      .getByRole("status")
      .filter({ hasText: "Your request has been processed." })
      .waitFor();
    assert.equal(page.url(), origin + path);
    assert.equal(await page.locator("[name=name]").inputValue(), "");
    assert.equal(await page.locator("[name=consent]").isChecked(), false);
    await page.evaluate(() => window.actypaaChallengeExpired());
    await page
      .getByRole("status")
      .filter({ hasText: "Security check expired" })
      .waitFor();
    await page.evaluate(() => window.actypaaChallengeError());
    await page
      .getByRole("status")
      .filter({ hasText: "Security check unavailable" })
      .waitFor();
    await page.unroute("**/api/subscribe");
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      const box = await page.locator(".cf-turnstile").boundingBox();
      assert.ok(
        box.x >= 0 && box.x + box.width <= width + 1,
        "widget stays within viewport",
      );
      assert.equal(
        await page.getByRole("status").getAttribute("aria-live"),
        "polite",
      );
    }
  }
  // Enhancement unavailable, widget script still runs: browser submits the native form.
  await page.goto(origin + "/subscribe/?native=1");
  await page.waitForFunction(() => !!window.turnstile);
  await page.evaluate(() => window.actypaaChallengeExpired());
  await page
    .getByRole("status")
    .filter({ hasText: "Security check expired" })
    .waitFor();
  await fill();
  let nativeBody;
  await page.route("**/api/subscribe", async (route) => {
    nativeBody = new URLSearchParams(route.request().postData());
    await route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<p>Native submission received</p>",
    });
  });
  await Promise.all([
    page.waitForURL("**/api/subscribe"),
    page.locator("button[type=submit]").click(),
  ]);
  assert.equal(nativeBody.get("cf-turnstile-response"), "mock-token");
  assert.equal(nativeBody.get("name"), "Example Person");
  assert.deepEqual(errors, []);
  console.log(
    "Subscriber browser checks passed: both forms, field preservation, duplicate guard, reset, success, callbacks, responsive layout and native fallback.",
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
  await workspace.dispose();
}
