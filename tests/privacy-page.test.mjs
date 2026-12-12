import { test } from "node:test";
import assert from "node:assert/strict";

import { createBuiltWorkspace } from "./helpers/build-workspace.mjs";

test("privacy page is generated from CMS-managed Markdown", async () => {
  const workspace = await createBuiltWorkspace();

  try {
    const html = await workspace.read("dist/privacy/index.html");

    // Page title is taken from Markdown frontmatter.
    assert.match(html, /<title>Privacy Policy \| ACTYPAA<\/title>/);

    // Main page heading is rendered.
    assert.match(html, /<h1>Privacy Policy<\/h1>/);

    // Markdown content is rendered.
    assert.match(html, /Information we collect/);

    // Third-party service disclosure is rendered.
    assert.match(html, /Cloudflare, Resend and Google Analytics/);
  } finally {
    await workspace.dispose();
  }
});

test("public pages link to the privacy policy", async () => {
  const workspace = await createBuiltWorkspace();

  try {
    const homepage = await workspace.read("dist/index.html");
    const privacy = await workspace.read("dist/privacy/index.html");

    assert.match(homepage, /href="\/privacy\/"/);

    assert.match(privacy, /href="\/privacy\/"/);
  } finally {
    await workspace.dispose();
  }
});
