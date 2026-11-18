import { createBuiltWorkspace } from "./helpers/build-workspace.mjs";
// Optional UI suite. Uses the real settings API/provider with an in-memory GitHub transport.
let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  throw Error(
    "Install the optional tool: npm install --no-save --package-lock=false playwright; npx playwright install chromium",
  );
}
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { GitHubContentProvider } from "../worker/cms/github.js";
import { GitHubSettingsProvider } from "../worker/settings/provider.js";
import { settingsApi } from "../worker/settings/api.js";
import { contentApi } from "../worker/cms/api.js";
import { base64, unbase64 } from "../worker/media/provider.js";
const workspace = await createBuiltWorkspace();
const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
let settings = JSON.parse(
    await readFile(root + "/tests/fixtures/site.json", "utf8"),
  ),
  sha = "a".repeat(40),
  writes = 0,
  attempts = 0,
  origin;
const github = new GitHubContentProvider(
  { GITHUB_OWNER: "owner", GITHUB_REPO: "repo", GITHUB_BRANCH: "master" },
  async (url, options) => {
    if (url.includes("/compare/")) return Response.json({ status: "ahead" });
    if (url.includes("/contents/src/data/programme.json")) {
      const data = await readFile(
        root + "/tests/fixtures/programme.json",
        "utf8",
      );
      return Response.json({
        type: "file",
        encoding: "base64",
        sha: "e".repeat(40),
        size: Buffer.byteLength(data),
        content: base64(new TextEncoder().encode(data)),
      });
    }
    assert.ok(url.includes("/contents/src/data/site.json"));
    if (options.method === "PUT") {
      attempts++;
      const body = JSON.parse(options.body);
      if (body.sha !== sha) return new Response("", { status: 409 });
      settings = JSON.parse(new TextDecoder().decode(unbase64(body.content)));
      writes++;
      sha = (10 + writes).toString(16).padStart(40, "0");
      return Response.json({ content: { sha }, commit: { sha } });
    }
    return Response.json({
      type: "file",
      encoding: "base64",
      sha,
      size: JSON.stringify(settings).length,
      content: base64(new TextEncoder().encode(JSON.stringify(settings))),
    });
  },
);
github.accessToken = "test-token";
github.expires = Date.now() + 3600000;
const provider = new GitHubSettingsProvider(github);
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    let response;
    if (url.pathname === "/api/admin/settings") {
      const body = ["GET", "HEAD"].includes(req.method)
        ? undefined
        : await new Promise((resolve, reject) => {
            const chunks = [];
            req.on("data", (c) => chunks.push(c));
            req.on("end", () => resolve(Buffer.concat(chunks)));
            req.on("error", reject);
          });
      response = await settingsApi(
        new Request(url, { method: req.method, headers: req.headers, body }),
        {},
        provider,
      );
    } else if (url.pathname === "/api/admin/subscribers")
      response = Response.json({ subscribers: [] });
    else if (url.pathname.endsWith("/summary"))
      response = Response.json({
        collections: [
          { collection: "events", total: 0, drafts: 0 },
          { collection: "fundraising", total: 0, drafts: 0 },
        ],
        recent: [],
        liveSha: null,
      });
    else if (
      url.pathname === "/api/admin/content/events" &&
      req.method === "GET"
    )
      response = Response.json({ items: [] });
    else if (url.pathname.endsWith("/deployment"))
      response = await contentApi(
        new Request(url),
        {
          ASSETS: {
            fetch: async () => Response.json({ commit: "d".repeat(40) }),
          },
        },
        github,
      );
    if (response) {
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    const path = url.pathname;
    const data = await readFile(
      workspace.root +
        "/dist" +
        (path.endsWith("/") ? path + "index.html" : path),
    );
    res.setHeader(
      "Content-Type",
      path.endsWith(".js")
        ? "application/javascript"
        : path.endsWith(".css")
          ? "text/css"
          : "text/html",
    );
    res.end(data);
  } catch (error) {
    console.error(error);
    res.statusCode = 500;
    res.end("Test server failed");
  }
});
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
origin = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage(),
    errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("dialog", (dialog) => dialog.accept());
  await page.goto(origin + "/admin/");
  await page.locator(".cms-admin").waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Dashboard", exact: true })
      .getAttribute("data-cms-nav"),
    "dashboard",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Events", exact: true })
      .getAttribute("data-cms-nav"),
    "events",
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Site Settings", exact: true })
      .getAttribute("data-cms-nav"),
    "site-settings",
  );
  await page
    .getByRole("button", { name: "Manage events", exact: true })
    .click();
  await page.getByRole("heading", { name: "Events", exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Events", exact: true })
      .getAttribute("aria-current"),
    "page",
  );
  await page.getByRole("button", { name: "Dashboard", exact: true }).click();
  await page.getByRole("button", { name: "Subscribers", exact: true }).click();
  await page
    .getByRole("heading", { name: "Subscribers", exact: true })
    .waitFor();
  assert.equal(await page.locator(".subscriber-admin").count(), 1);
  assert.equal(await page.locator(".cms-admin").count(), 1);
  assert.equal(await page.locator(".subscriber-export-button").count(), 2);
  assert.equal(
    await page
      .getByRole("button", { name: "Subscribers", exact: true })
      .getAttribute("aria-current"),
    "page",
  );
  const exportStyle = await page
    .locator(".subscriber-export-button")
    .first()
    .evaluate((element) => ({
      weight: getComputedStyle(element).fontWeight,
      height: element.getBoundingClientRect().height,
    }));
  assert.equal(exportStyle.weight, "600");
  assert.ok(exportStyle.height >= 43);
  await page
    .getByRole("button", { name: "Site Settings", exact: true })
    .click();
  await page.getByLabel("Website title", { exact: true }).waitFor();
  assert.equal(
    await page.getByLabel("Website title", { exact: true }).inputValue(),
    settings.general.title,
  );
  await page
    .getByLabel("Website title", { exact: true })
    .fill("ACTYPAA community updates");
  await page.getByText("Homepage content", { exact: true }).click();
  await page
    .getByLabel("Main homepage heading", { exact: true })
    .fill("Together in sobriety\nTogether in A.A.");
  await page.getByText("Contact information", { exact: true }).click();
  await page
    .getByLabel("Public contact email", { exact: false })
    .fill("invalid");
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await page.getByRole("alert").waitFor();
  assert.equal(writes, 0);
  await page
    .getByLabel("Public contact email", { exact: false })
    .fill("committee@example.com");
  await page.waitForFunction(
    () => !!localStorage.getItem("actypaa:recovery:v1:settings"),
  );
  settings.general.location = "Remote Canberra update";
  sha = "9".repeat(40);
  await page.reload();
  await page
    .getByRole("button", { name: "Site Settings", exact: true })
    .click();
  await page
    .getByText("Website settings have been updated since", { exact: false })
    .waitFor();
  await page
    .getByRole("button", { name: "Review recovered changes", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Apply selected recovery", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Location", { exact: true }).inputValue(),
    "Remote Canberra update",
  );
  assert.equal(
    await page.getByLabel("Website title", { exact: true }).inputValue(),
    "ACTYPAA community updates",
  );
  assert.equal(writes, 0);
  // Leave/sign-out warning can be cancelled without losing work.
  page.removeAllListeners("dialog");
  let dialogues = 0;
  page.on("dialog", (dialog) => {
    dialogues++;
    dialog.dismiss();
  });
  await page.getByRole("link", { name: "Sign out", exact: true }).click();
  assert.equal(dialogues, 1);
  assert.ok(page.url().endsWith("/admin/"));
  page.removeAllListeners("dialog");
  page.on("dialog", (dialog) => dialog.accept());
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await page.getByRole("heading", { name: "Review public changes" }).waitFor();
  await page.waitForFunction(
    () => document.activeElement?.textContent === "Review public changes",
  );
  assert.ok(
    (
      await page
        .getByRole("region", { name: "Review settings changes" })
        .innerText()
    ).includes("ACTYPAA community updates"),
  );
  await page
    .getByRole("button", { name: "Save and publish settings" })
    .evaluate((el) => {
      el.click();
      el.click();
    });
  await page
    .getByText("Settings commit saved to GitHub.", { exact: false })
    .waitFor();
  assert.equal(writes, 1);
  assert.equal(attempts, 1);
  assert.equal(settings.contact.email, "committee@example.com");
  await page.getByText("Live deployment verified", { exact: true }).waitFor();
  assert.equal(
    await page.evaluate(() =>
      localStorage.getItem("actypaa:recovery:v1:settings"),
    ),
    null,
  );
  // A real provider SHA conflict retains local edits and pauses saving.
  await page
    .getByLabel("Website title", { exact: true })
    .fill("My unsaved committee title");
  settings.general.title = "Another committee member title";
  sha = "f".repeat(40);
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await page.getByRole("button", { name: "Save and publish settings" }).click();
  await page
    .getByRole("heading", { name: "Your local settings are preserved" })
    .waitFor();
  assert.equal(
    await page.getByLabel("Website title", { exact: true }).inputValue(),
    "My unsaved committee title",
  );
  assert.equal(writes, 1);
  assert.equal(
    await page
      .getByRole("button", { name: "Review changes", exact: true })
      .isDisabled(),
    true,
  );
  await page
    .getByRole("region", { name: "Settings conflict" })
    .getByRole("button", { name: "Copy local settings", exact: true })
    .click();
  assert.ok(
    (await page.getByLabel("Local settings to copy").inputValue()).includes(
      "My unsaved committee title",
    ),
  );
  await page
    .getByRole("button", {
      name: "Review against latest settings",
      exact: true,
    })
    .click();
  await page
    .getByText("Latest repository settings loaded.", { exact: false })
    .waitFor();
  assert.equal(
    await page
      .getByRole("button", { name: "Apply selected recovery", exact: true })
      .isDisabled(),
    true,
  );
  await page.getByLabel("Keep latest website value", { exact: true }).check();
  await page
    .getByRole("button", { name: "Apply selected recovery", exact: true })
    .click();
  assert.equal(
    await page.getByLabel("Website title", { exact: true }).inputValue(),
    "Another committee member title",
  );
  await page.getByText("Social and external links", { exact: true }).click();
  await page
    .getByLabel("Facebook URL", { exact: false })
    .fill("javascript:alert(1)");
  await page
    .getByRole("button", { name: "Review changes", exact: true })
    .click();
  await page.getByRole("alert").waitFor();
  assert.equal(writes, 1);
  await page.getByLabel("Facebook URL", { exact: false }).fill("");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
      `Overflow at ${width}`,
    );
    const box = await page.locator("form.cms-settings").evaluate((el) => ({
      width: el.getBoundingClientRect().width,
      parent: el.parentElement.getBoundingClientRect().width,
    }));
    assert.ok(Math.abs(box.width - box.parent) < 2);
    await page.screenshot({
      path: `/tmp/actypaa-settings-${width}.png`,
      fullPage: true,
    });
  }
  await page.getByLabel("Website title", { exact: true }).focus();
  await page.keyboard.press("Tab");
  assert.equal(
    await page
      .getByLabel("Website description", { exact: true })
      .evaluate((el) => el === document.activeElement),
    true,
  );
  // Storage failure is visible; editing still works.
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error("Quota exceeded");
    };
  });
  await page
    .getByLabel("Website title", { exact: true })
    .fill("A recoverable settings edit");
  await page
    .getByText(
      "Local recovery could not be saved. Copy your changes before leaving.",
      { exact: true },
    )
    .waitFor();
  await page.goto(origin + "/programme/");
  await page
    .getByText("Demonstration programme — not confirmed", { exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Saturday Illustrative day", exact: true })
    .click();
  assert.equal(await page.locator(".programme-card").count(), 3);
  await page.getByRole("button", { name: "Workshops", exact: true }).click();
  assert.equal(await page.locator(".programme-card").count(), 1);
  await page.getByRole("button", { name: "All sessions", exact: true }).click();
  await page
    .getByRole("searchbox", { name: "Search the programme" })
    .fill("zzz-no-session");
  await page.getByRole("heading", { name: "No sessions found" }).waitFor();
  await page.getByRole("button", { name: "Clear filters" }).click();
  const save = page.getByRole("button", { name: /^Save / }).first();
  const title = (await save.getAttribute("aria-label")).slice(5);
  await save.click();
  await page.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("actypaa-programme-bookmarks") || "[]")
        .length === 1,
  );
  await page.reload();
  await page
    .getByRole("button", { name: "Saturday Illustrative day", exact: true })
    .click();
  await page
    .getByRole("button", {
      name: `Remove ${title} from saved sessions`,
      exact: true,
    })
    .waitFor();
  await page
    .getByRole("button", { name: "☆ My sessions", exact: true })
    .click();
  assert.equal(await page.locator(".programme-card").count(), 1);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error("Blocked");
    };
  });
  await page
    .getByRole("button", {
      name: `Remove ${title} from saved sessions`,
      exact: true,
    })
    .click();
  await page.getByRole("heading", { name: "No sessions found" }).waitFor();
  const tabs = await browser.newContext();
  try {
    const first = await tabs.newPage(),
      second = await tabs.newPage();
    for (const tab of [first, second]) {
      tab.on("dialog", (dialog) => dialog.accept());
      await tab.goto(origin + "/admin/");
      await tab
        .getByRole("button", { name: "Site Settings", exact: true })
        .click();
      await tab.getByLabel("Website title", { exact: true }).waitFor();
    }
    await first
      .getByLabel("Website title", { exact: true })
      .fill("First tab unsaved title");
    await first.waitForFunction(
      () =>
        JSON.parse(
          sessionStorage.getItem("actypaa:recovery:v1:settings") || "null",
        )?.settings.general.title === "First tab unsaved title",
    );
    await second
      .getByLabel("Website title", { exact: true })
      .fill("Second tab unsaved title");
    await second.waitForFunction(
      () =>
        JSON.parse(
          sessionStorage.getItem("actypaa:recovery:v1:settings") || "null",
        )?.settings.general.title === "Second tab unsaved title",
    );
    for (const [tab, title] of [
      [first, "First tab unsaved title"],
      [second, "Second tab unsaved title"],
    ]) {
      await tab.reload();
      await tab
        .getByRole("button", { name: "Site Settings", exact: true })
        .click();
      await tab
        .getByRole("button", { name: "Review recovered changes", exact: true })
        .click();
      await tab
        .getByRole("button", { name: "Apply selected recovery", exact: true })
        .click();
      assert.equal(
        await tab.getByLabel("Website title", { exact: true }).inputValue(),
        title,
      );
    }
    assert.equal(writes, 1, "Recovery never commits automatically");
  } finally {
    await tabs.close();
  }
  const scheduleContext = await browser.newContext();
  try {
    const editor = await scheduleContext.newPage();
    await editor.goto(origin + "/admin/");
    await editor
      .getByRole("button", { name: "Site Settings", exact: true })
      .click();
    await editor.getByText("Convention information", { exact: true }).click();
    await editor
      .getByLabel("Convention start date", { exact: false })
      .fill("2027-11-19");
    await editor
      .getByLabel("Convention end date", { exact: false })
      .fill("2027-11-21");
    await editor.getByLabel("Start time", { exact: false }).fill("19:01");
    await editor.getByLabel("End time", { exact: false }).fill("11:00");
    const openingFeedback = editor.locator(
      "#setting-convention-startTime-schedule",
    );
    const closingFeedback = editor.locator(
      "#setting-convention-endTime-schedule",
    );
    assert.match(
      await openingFeedback.innerText(),
      /Opening.*before the convention opens/,
    );
    assert.match(
      await closingFeedback.innerText(),
      /Closing.*after the convention closes/,
    );
    assert.ok(
      (
        await editor
          .getByLabel("Start time", { exact: false })
          .getAttribute("aria-describedby")
      ).includes("startTime-schedule"),
    );
    await editor
      .getByRole("button", { name: "Review changes", exact: true })
      .click();
    const publish = editor.getByRole("button", {
      name: "Save and publish settings",
      exact: true,
    });
    assert.equal(await publish.isDisabled(), true);
    await editor
      .getByRole("checkbox", {
        name: /I understand these sessions are demonstration data/,
      })
      .check();
    assert.equal(await publish.isEnabled(), true);
    assert.equal(
      writes,
      1,
      "Reviewing time conflicts must not publish automatically",
    );
    for (const width of [1280, 390]) {
      await editor.setViewportSize({ width, height: 900 });
      assert.equal(
        await editor.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        `Schedule feedback overflow at ${width}`,
      );
    }
  } finally {
    await scheduleContext.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "PASS: settings load/validation, recovery after reload with no commits, sign-out cancellation, accessible review, duplicate prevention, real provider SHA conflict/copy/reload, deployment ancestry, storage failure, independent tab recovery, programme navigation/filtering/bookmarks and 1280/390px layouts.",
  );
} finally {
  await browser.close();
  await new Promise((resolve) => server.close(resolve));
  await workspace.dispose();
}
