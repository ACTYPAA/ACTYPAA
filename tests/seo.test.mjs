import assert from "node:assert/strict";
import { access, readFile, readdir } from "node:fs/promises";
import { relative, join, sep } from "node:path";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { parse, walkSync } from "ultrahtml";
import sharp from "sharp";
import {
  canonicalUrl,
  footerLinks,
  isIndexable,
  siteOrigin,
} from "../src/data/site-identity.mjs";
import { headMetadata } from "../src/lib/sitemap-pages.mjs";
import { metadataSchemas } from "../src/lib/content.js";
import { eventDate, upcomingEvents } from "../src/lib/event-dates.mjs";
import { serialiseJsonLd } from "../src/lib/json-ld.mjs";
import worker from "../worker/index.js";
import { createBuildWorkspace } from "./helpers/build-workspace.mjs";

function find(node, name, attributes = {}) {
  const matches = [];
  walkSync(node, (element) => {
    if (
      element.name === name &&
      Object.entries(attributes).every(
        ([key, value]) => element.attributes[key] === value,
      )
    )
      matches.push(element);
  });
  return matches;
}

function one(node, name, attributes) {
  const matches = find(node, name, attributes);
  assert.equal(matches.length, 1, `${name} ${JSON.stringify(attributes)}`);
  return matches[0];
}

const contents = (node) => node.children.map(({ value }) => value).join("");
const meta = (node, name, key = "name") =>
  one(node, "meta", { [key]: name }).attributes.content;
const og = (node, property) => meta(node, "og:" + property, "property");
const pageFile = (pathname) => `dist${pathname}index.html`;
const read = (path) => readFile(path, "utf8");
const publicPage = async (pathname) => parse(await read(pageFile(pathname)));
const structured = (node) =>
  find(node, "script", { type: "application/ld+json" }).map((script) =>
    JSON.parse(contents(script)),
  );
const locations = (xml) =>
  [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

const isCmsPage = (path) =>
  path === "/privacy/" || /^\/(events|fundraising)\/.+\/$/.test(path);

function checkDuplicateMetadata(entries, warn) {
  for (const [field, values] of Object.entries(entries)) {
    for (const paths of values.values()) {
      if (paths.length < 2) continue;
      const message = `Duplicate SEO ${field} on ${paths.join(", ")}`;
      assert.ok(paths.filter((path) => !isCmsPage(path)).length < 2, message);
      warn(message);
    }
  }
}

async function builtRoutes(files, readOutput) {
  const pages = new Map();
  for (const file of files) {
    if (!file.endsWith(".html")) continue;
    const path = canonicalUrl("/" + file).pathname;
    const document = parse(await readOutput(file));
    pages.set(path, { document, ...headMetadata(document) });
  }
  return pages;
}

function checkInternalLinks(page, path, pages, files) {
  for (const { attributes } of find(page, "a")) {
    if (attributes.href == null) continue;
    const href = attributes.href.replaceAll("&amp;", "&");
    const url = new URL(href, siteOrigin + path);
    if (url.origin !== siteOrigin) continue;
    const canonical = canonicalUrl(url).pathname;
    const message = `${path} links to ${href}`;
    assert.doesNotMatch(canonical, /^\/(admin|mcp)\//, message);
    assert.doesNotMatch(canonical, /^\/api\/admin\//, message);

    const target = pages.get(canonical);
    if (target) {
      if (target.canonicals.length)
        assert.equal(
          url.pathname,
          new URL(target.canonicals[0]).pathname,
          message + " using a non-canonical path",
        );
      const fragment = decodeURIComponent(url.hash.slice(1)).split(":~:")[0];
      if (fragment && fragment.toLowerCase() !== "top") {
        let found = false;
        walkSync(target.document, (node) => {
          if (
            node.attributes?.id === fragment ||
            (node.name === "a" && node.attributes.name === fragment)
          )
            found = true;
        });
        assert.ok(found, message + " with a missing fragment target");
      }
    } else {
      assert.ok(
        files.has(url.pathname.slice(1)) ||
          files.has(decodeURIComponent(url.pathname.slice(1))),
        message + " with a missing target",
      );
    }
  }
}

async function checkSocialDimensions(head, asset, manifest, readImage) {
  const dimensions = await sharp(await readImage(asset.pathname)).metadata();
  assert.ok(
    dimensions.width && dimensions.height,
    `Invalid image ${asset.pathname}`,
  );
  const widths = find(head, "meta", { property: "og:image:width" });
  const heights = find(head, "meta", { property: "og:image:height" });
  assert.equal(
    widths.length,
    heights.length,
    `Incomplete dimensions for ${asset.pathname}`,
  );
  const filename = /^\/uploads\/([^/]+)$/.exec(asset.pathname)?.[1];
  if (
    widths.length ||
    asset.pathname === "/actypaa-social.png" ||
    (filename && Object.hasOwn(manifest.items, filename))
  ) {
    assert.equal(Number(og(head, "image:width")), dimensions.width);
    assert.equal(Number(og(head, "image:height")), dimensions.height);
  }
}

test("production sitemap, document metadata, links and image assets agree", async (t) => {
  assert.deepEqual(locations(await read("dist/sitemap-index.xml")), [
    siteOrigin + "/sitemap-0.xml",
  ]);
  const urls = locations(await read("dist/sitemap-0.xml"));
  const files = new Set(
    (
      await readdir("dist", {
        recursive: true,
        withFileTypes: true,
      })
    )
      .filter((entry) => entry.isFile())
      .map((entry) =>
        relative("dist", join(entry.parentPath, entry.name))
          .split(sep)
          .join("/"),
      ),
  );
  const pages = await builtRoutes(files, (file) => read("dist/" + file));
  const expected = [...pages]
    .filter(
      ([path, page]) => isIndexable(path) && path !== "/500/" && !page.noindex,
    )
    .map(([path]) => siteOrigin + path);
  assert.deepEqual(urls.toSorted(), expected.toSorted());
  const manifest = JSON.parse(await read("dist/uploads/_media.json"));
  assert.equal(urls.length, new Set(urls).size);
  assert.match(
    await read("dist/robots.txt"),
    /^Sitemap: https:\/\/actypaa\.org\.au\/sitemap-index\.xml$/m,
  );
  assert.equal(meta(parse(await read("dist/404.html")), "robots"), "noindex");
  assert.equal(
    meta(parse(await read("dist/admin/index.html")), "robots"),
    "noindex,nofollow",
  );

  const entries = { title: new Map(), description: new Map() };
  for (const url of urls) {
    const path = new URL(url).pathname;
    assert.equal(canonicalUrl(url).href, url);
    const page = pages.get(path).document;
    const head = one(page, "head");
    assert.equal(one(page, "html").attributes.lang, "en-AU");
    assert.equal(meta(head, "viewport"), "width=device-width, initial-scale=1");
    assert.equal(one(head, "link", { rel: "canonical" }).attributes.href, url);
    assert.equal(headMetadata(page).noindex, false);
    const title = contents(one(head, "title"));
    const description = meta(head, "description");
    assert.ok(title.trim(), `Missing title on ${path}`);
    assert.ok(description.trim(), `Missing description on ${path}`);
    for (const [field, value] of Object.entries({ title, description })) {
      const paths = entries[field].get(value) ?? [];
      entries[field].set(value, [...paths, path]);
    }

    for (const [href, rel, sizes] of [
      ["/favicon.ico", "icon", "any"],
      ["/favicon-96x96.png", "icon", "96x96"],
      ["/apple-touch-icon.png", "apple-touch-icon", "180x180"],
    ]) {
      assert.equal(one(head, "link", { href, rel }).attributes.sizes, sizes);
      await access("dist" + href);
    }
    const image = og(head, "image");
    for (const [property, value] of Object.entries({
      type: /^\/(events|fundraising)\/.+\/$/.test(path) ? "article" : "website",
      locale: "en_AU",
      site_name: "ACTYPAA",
      url,
      title,
      description,
    }))
      assert.equal(og(head, property), value);
    for (const [name, value] of Object.entries({
      card: "summary_large_image",
      title,
      description,
      image,
    })) {
      assert.equal(meta(head, "twitter:" + name), value);
    }
    const asset = new URL(image);
    assert.equal(asset.origin, siteOrigin);
    await checkSocialDimensions(head, asset, manifest, (pathname) =>
      readFile("dist" + pathname),
    );

    const footer = one(page, "nav", { "aria-label": "Footer navigation" });
    assert.deepEqual(
      find(footer, "a").map(({ attributes }) => attributes.href),
      footerLinks.map(({ href }) => href),
    );
    checkInternalLinks(page, path, pages, files);
  }
  checkDuplicateMetadata(entries, (message) =>
    t.diagnostic("Editorial SEO warning: " + message),
  );
});

test("homepage structured data, image fallback and canonical normalisation", async () => {
  for (const [source, path] of [
    ["/?source=ref#about", "/"],
    ["/events?ref=share#details", "/events/"],
    [
      "http://localhost:4321/events/member-event/index.html?token=x#details",
      "/events/member-event/",
    ],
    ["/contact///", "/contact/"],
  ])
    assert.equal(canonicalUrl(source).href, siteOrigin + path);

  const home = await publicPage("/");
  assert.equal(og(home, "image"), siteOrigin + "/actypaa-social.png");
  assert.match(meta(home, "twitter:image:alt"), /ACTYPAA/);
  const [organisation, website] = structured(home)[0]["@graph"];
  assert.equal(organisation["@type"], "Organization");
  assert.equal(organisation["@id"], siteOrigin + "/#organization");
  assert.equal(organisation.name, "ACT Young People in Alcoholics Anonymous");
  assert.equal(organisation.email, "info@actypaa.org.au");
  assert.equal(organisation.logo, siteOrigin + "/apple-touch-icon.png");
  assert.equal(organisation.areaServed.name, "Australian Capital Territory");
  assert.equal(website["@type"], "WebSite");
  assert.equal(website["@id"], siteOrigin + "/#website");
  assert.equal(website.publisher["@id"], organisation["@id"]);
  assert.equal(website.inLanguage, "en-AU");
  assert.deepEqual(structured(await publicPage("/convention/")), []);
});

test("New Year's Eve general Event data preserves both venues and the flyer", async () => {
  const path = "/events/new-years-eve-2026/";
  const node = await publicPage(path);
  const [breadcrumbs, event] = structured(node);
  assert.equal(event["@type"], "Event");
  assert.equal(event["@id"], siteOrigin + path + "#event");
  assert.equal(event.url, siteOrigin + path);
  assert.equal(event.startDate, "2026-12-31T15:30:00+11:00");
  assert.equal(
    event.location,
    "Telopea Park and Wesley Uniting Church, Canberra ACT",
  );
  const [organisation] = structured(await publicPage("/"))[0]["@graph"];
  assert.deepEqual(event.organizer, {
    "@type": organisation["@type"],
    "@id": organisation["@id"],
    name: organisation.name,
    alternateName: organisation.alternateName,
    url: organisation.url,
  });
  assert.equal(event.image, og(node, "image"));
  assert.match(event.image, /\/uploads\/.*\.webp$/);
  assert.equal(event.endDate, undefined);
  assert.equal(event.offers, undefined);
  assert.equal(event.potentialAction, undefined);
  assert.equal(breadcrumbs["@type"], "BreadcrumbList");
  assert.deepEqual(
    breadcrumbs.itemListElement.map(({ position, item }) => [position, item]),
    [
      [1, siteOrigin + "/"],
      [2, siteOrigin + "/events/"],
      [3, siteOrigin + path],
    ],
  );
  const nav = one(node, "nav", { "aria-label": "Breadcrumb" });
  assert.equal(
    contents(one(nav, "span", { "aria-current": "page" })),
    event.name,
  );
});

test("fixture build covers publication, incomplete dates, noindex and safe CMS text", async () => {
  const workspace = await createBuildWorkspace();
  try {
    await workspace.write(
      "src/content/events/overnight.md",
      `---
title: 'Fellowship </script><script>fixture</script>'
description: '**Fellowship** and [service](https://example.com).'
published: 2026-12-01
date: 2027-06-12T23:00:00
endDate: 2027-06-13T01:30:00
location: Community Hall
venueAddress: 10 Example Street, Canberra ACT 2600
---
Fellowship fixture.
`,
    );
    await workspace.write(
      "src/content/events/unconfirmed.md",
      `---
title: Unconfirmed event
description: Date to be confirmed.
published: 2026-12-01
---
Unconfirmed date fixture.
`,
    );
    await workspace.write(
      "src/pages/private-preview.astro",
      `---
import BaseLayout from "../layouts/BaseLayout.astro";
---
<BaseLayout robots="noindex, follow"><h1 id="details">Fixture page</h1></BaseLayout>
`,
    );
    await workspace.write(
      "src/pages/robots-none.astro",
      `<!doctype html>
<html lang="en-AU"><head><meta content="NONE" name="robots"><title>Fixture</title></head><body>Fixture</body></html>`,
    );
    await workspace.write(
      "src/pages/link-fixture.astro",
      `---
import BaseLayout from "../layouts/BaseLayout.astro";
---
<BaseLayout title="Link fixture" description="Generated link fixtures.">
  <a href="/private-preview/?test=1#details">Non-indexable page</a>
  <a href="/fixture-artwork.webp?download=1">Artwork</a>
  <a href="/build-info.json">Build endpoint</a>
  <a href="/events/">Events</a>
  <a href="/missing-fixture.pdf">Broken link</a>
</BaseLayout>`,
    );
    await workspace.write(
      "public/uploads/unmanaged.webp",
      await readFile("tests/fixtures/media.webp"),
    );
    for (const [id, date] of [
      ["next", "2027-01-03"],
      ["third", "2027-01-04"],
      ["expired", "2026-12-29"],
    ]) {
      await workspace.write(
        "src/content/events/" + id + ".md",
        `---
title: Fixture event
description: Upcoming events display fixture.
image: /uploads/unmanaged.webp
published: 2026-12-01
date: ${date}
---
`,
      );
    }
    workspace.build({ now: Date.parse("2027-01-01T15:00:00+11:00") });
    const home = parse(await workspace.read(pageFile("/")));
    const upcoming = one(home, "section", {
      "aria-labelledby": "upcoming-events",
    });
    assert.deepEqual(
      find(upcoming, "h3").map((heading) => one(heading, "a").attributes.href),
      ["/events/fixture-published/", "/events/next/", "/events/third/"],
    );
    for (const collection of ["events", "fundraising"]) {
      const listing = parse(await workspace.read(pageFile(`/${collection}/`)));
      const hrefs = find(listing, "a").map(({ attributes }) => attributes.href);
      assert.ok(hrefs.includes(`/${collection}/fixture-published/`));
      assert.ok(!hrefs.includes(`/${collection}/fixture-draft/`));
      await assert.rejects(
        workspace.read(pageFile(`/${collection}/fixture-draft/`)),
        { code: "ENOENT" },
      );
    }
    const eventHtml = await workspace.read(pageFile("/events/overnight/"));
    assert.ok(eventHtml.includes("\\u003c/script>"));
    const result = structured(parse(eventHtml))[1];
    assert.equal(result.name, "Fellowship </script><script>fixture</script>");
    assert.equal(result.description, "Fellowship and service.");
    assert.equal(result.startDate, "2027-06-12T23:00:00+10:00");
    assert.equal(result.endDate, "2027-06-13T01:30:00+10:00");
    assert.deepEqual(result.location, {
      "@type": "Place",
      name: "Community Hall",
      address: {
        "@type": "PostalAddress",
        name: "10 Example Street, Canberra ACT 2600",
      },
    });
    assert.equal(result.image, undefined);
    assert.equal(result.offers, undefined);
    const dateOnly = parse(
      await workspace.read(pageFile("/events/fixture-published/")),
    );
    assert.equal(structured(dateOnly)[1].startDate, "2027-01-01");
    assert.equal(structured(dateOnly)[1].endDate, "2027-01-02");
    assert.equal(
      structured(dateOnly)[1].potentialAction.target,
      "https://example.com/register",
    );
    assert.equal(og(dateOnly, "image:alt"), "Fixture promotional artwork");
    assert.equal(
      meta(dateOnly, "twitter:image:alt"),
      "Fixture promotional artwork",
    );
    assert.equal(
      find(dateOnly, "meta", { property: "og:image:width" }).length,
      0,
    );
    const unconfirmed = parse(
      await workspace.read(pageFile("/events/unconfirmed/")),
    );
    assert.deepEqual(
      structured(unconfirmed).map((entry) => entry["@type"]),
      ["BreadcrumbList"],
    );
    assert.equal(
      meta(
        parse(await workspace.read(pageFile("/private-preview/"))),
        "robots",
      ),
      "noindex, follow",
    );
    const paths = ["/link-fixture/", "/private-preview/", "/events/"];
    const pages = await builtRoutes(
      paths.map((path) => path.slice(1) + "index.html"),
      (file) => workspace.read("dist/" + file),
    );
    const linkHtml = await workspace.read(pageFile("/link-fixture/"));
    const files = new Set(["fixture-artwork.webp", "build-info.json"]);
    await workspace.read("dist/build-info.json");
    assert.throws(
      () =>
        checkInternalLinks(
          one(parse(linkHtml), "main"),
          paths[0],
          pages,
          files,
        ),
      /missing-fixture\.pdf.*missing target/,
    );
    checkInternalLinks(
      one(
        parse(
          linkHtml.replace(
            '<a href="/missing-fixture.pdf">Broken link</a>',
            "",
          ),
        ),
        "main",
      ),
      paths[0],
      pages,
      files,
    );
    assert.throws(
      () =>
        checkInternalLinks(
          parse('<a href="/events?from=fixture">Events</a>'),
          paths[0],
          pages,
          files,
        ),
      /non-canonical path/,
    );
    assert.throws(
      () =>
        checkInternalLinks(
          parse('<a href="/private-preview/#missing">Events</a>'),
          paths[0],
          pages,
          files,
        ),
      /missing fragment target/,
    );
    assert.throws(
      () =>
        checkInternalLinks(
          parse('<a href="/admin/">Admin</a>'),
          paths[0],
          pages,
          files,
        ),
      /links to/,
    );
    assert.throws(
      () =>
        checkInternalLinks(
          parse('<a href="/events/fixture-draft/">Draft</a>'),
          paths[0],
          pages,
          files,
        ),
      /missing target/,
    );
    const duplicates = { title: new Map(), description: new Map() };
    for (const path of ["/events/next/", "/events/third/"]) {
      const page = parse(await workspace.read(pageFile(path)));
      const title = contents(one(page, "title"));
      const description = meta(page, "description");
      for (const [field, value] of Object.entries({ title, description }))
        duplicates[field].set(value, [
          ...(duplicates[field].get(value) ?? []),
          path,
        ]);
      const image = new URL(og(page, "image"));
      assert.equal(image.pathname, "/uploads/unmanaged.webp");
      await checkSocialDimensions(page, image, { items: {} }, () =>
        readFile(workspace.root + "/dist" + image.pathname),
      );
      assert.equal(
        find(page, "meta", { property: "og:image:width" }).length,
        0,
      );
    }
    const warnings = [];
    checkDuplicateMetadata(duplicates, (warning) => warnings.push(warning));
    assert.deepEqual(warnings, [
      "Duplicate SEO title on /events/next/, /events/third/",
      "Duplicate SEO description on /events/next/, /events/third/",
    ]);
    const sitemap = locations(await workspace.read("dist/sitemap-0.xml"));
    assert.ok(sitemap.includes(siteOrigin + "/events/fixture-published/"));
    assert.ok(sitemap.includes(siteOrigin + "/fundraising/fixture-published/"));
    assert.ok(
      sitemap.every(
        (url) => !/fixture-draft|private-preview|robots-none/.test(url),
      ),
    );
    await assert.rejects(workspace.read(pageFile("/events/fixture-draft/")), {
      code: "ENOENT",
    });
  } finally {
    await workspace.dispose();
  }
});

test("sitemap uses actual Astro assets in file builds and fails when an asset disappears", async () => {
  const workspace = await createBuildWorkspace();
  try {
    const config = await workspace.read("astro.fixture.config.mjs");
    const fileBuild = config.replace(
      "...base,cacheDir",
      '...base,build:{format:"file"},cacheDir',
    );
    await workspace.write("astro.fixture.config.mjs", fileBuild);
    workspace.build();
    const sitemap = locations(await workspace.read("dist/sitemap-0.xml"));
    assert.equal(
      sitemap.filter((url) => url === siteOrigin + "/about/").length,
      1,
    );
    assert.ok(sitemap.includes(siteOrigin + "/events/fixture-published/"));
    const about = parse(await workspace.read("dist/about.html"));
    assert.equal(
      one(about, "link", { rel: "canonical" }).attributes.href,
      siteOrigin + "/about/",
    );

    await workspace.write(
      "astro.fixture.config.mjs",
      fileBuild.replace(
        "export default",
        `import { unlink } from "node:fs/promises";
base.integrations.unshift({
  name: "remove-sitemap-fixture-asset",
  hooks: { "astro:build:done": ({ dir }) => unlink(new URL("about.html", dir)) },
});
export default`,
      ),
    );
    assert.throws(
      () => workspace.build(),
      /Sitemap: cannot read generated HTML for https:\/\/actypaa\.org\.au\/about\/.*about\.html \(ENOENT\)/,
    );
  } finally {
    await workspace.dispose();
  }
});

test("fixture build diagnostics preserve whole field names with and without ANSI formatting", async () => {
  const workspace = await createBuildWorkspace();
  try {
    for (const field of ["endDate", "\x1b[1mendDate\x1b[22m"]) {
      await workspace.write(
        "astro.fixture.config.mjs",
        `
process.stdout.write(${JSON.stringify("events → invalid-fixture\n")});
process.stderr.write(${JSON.stringify(`${field}: End date must follow event date\n`)});
process.exit(1);
`,
      );
      assert.throws(
        () => workspace.build(),
        (error) => {
          assert.ok(error.cause.stderr.toString().includes(field));
          assert.match(error.message, /events → invalid-fixture/);
          assert.match(
            error.message,
            /\bendDate\b: End date must follow event date/,
          );
          assert.doesNotMatch(error.message, /\x1b/);
          return true;
        },
      );
    }
  } finally {
    await workspace.dispose();
  }
});

test("Astro builds reject supplied invalid event dates with entry and field diagnostics", async () => {
  const workspace = await createBuildWorkspace();
  try {
    for (const [field, yaml, diagnostic] of [
      ["date", "date: 2027-02-30", /valid ISO calendar date/],
      ["date", "date: 2027-10-03T02:30:00", /valid ISO calendar date/],
      ["date", "date:", /Expected type .*string/],
      ["date", 'date: ""', /valid ISO calendar date/],
      [
        "endDate",
        "date: 2027-01-02\nendDate: 2027-01-02T21:71:00+11:00",
        /valid ISO calendar date/,
      ],
      [
        "endDate",
        "date: 2027-01-02T23:00:00+11:00\nendDate: 2027-01-01",
        /End date must follow event date/,
      ],
    ]) {
      await workspace.write(
        "src/content/events/invalid-fixture.md",
        `---
title: Invalid date fixture
description: Date validation fixture.
published: 2026-12-01
draft: true
${yaml}
---
`,
      );
      assert.throws(
        () => workspace.build(),
        (error) => {
          assert.match(error.message, /invalid-fixture/);
          assert.match(error.message, new RegExp(`\\b${field}\\b`));
          assert.match(error.message, diagnostic);
          return true;
        },
      );
    }
  } finally {
    await workspace.dispose();
  }
});

test("CMS event metadata rejects explicitly invalid dates but retains optional dates and source text", () => {
  const { events } = metadataSchemas;
  const base = {
    title: "Event",
    description: "Fixture",
    published: "2026-12-01",
  };
  for (const metadata of [
    {},
    { date: "2027-01-02" },
    { date: "2027-01-02T23:00:00", endDate: "2027-01-02" },
    { date: "2027-04-04T02:30:00" },
    { date: "2027-04-04T02:30:00+10:00" },
  ]) {
    const value = events.parse({ ...base, ...metadata });
    assert.equal(value.date, metadata.date);
    assert.equal(value.endDate, metadata.endDate);
  }
  for (const [field, metadata] of [
    ["date", { date: null }],
    ["date", { date: "" }],
    ["date", { date: "2027-02-30" }],
    ["date", { date: "2027-10-03T02:30" }],
    ["date", { date: "2027-01-02T24:00" }],
    ["date", { date: "2027-01-02T20:00:60Z" }],
    ["endDate", { date: "2027-01-02", endDate: "" }],
    ["endDate", { date: "2027-01-02", endDate: null }],
    ["endDate", { date: "2027-01-02", endDate: "2027-01-02T12:99" }],
    ["endDate", { date: "2027-01-02", endDate: "2027-01-01" }],
  ]) {
    const validation = events.safeParse({ ...base, ...metadata });
    assert.equal(validation.success, false, JSON.stringify(metadata));
    assert.deepEqual(
      validation.error.issues.map((issue) => issue.path),
      [[field]],
    );
  }
});

test("Sydney dates and upcoming events use a fixed reference clock", () => {
  const now = Date.parse("2027-01-02T00:30:00+11:00");
  const entry = (id, start, end, draft = false) => ({
    id,
    data: { date: eventDate(start), endDate: eventDate(end), draft },
  });
  assert.equal(eventDate("2027-10-03T02:30"), undefined);
  assert.equal(
    eventDate("2027-04-04T02:30").value,
    "2027-04-04T02:30:00+11:00",
  );
  assert.equal(
    eventDate("2027-04-04T02:30:00+10:00").value,
    "2027-04-04T02:30:00+10:00",
  );
  assert.equal(
    eventDate("2027-01-01T13:00:00Z").value,
    "2027-01-02T00:00:00+11:00",
  );
  assert.equal(eventDate("2027-02-30T12:00:00Z"), undefined);
  assert.equal(eventDate("2027-01-01T24:00:00Z"), undefined);
  const events = [
    entry("fourth", "2027-01-03"),
    entry("expired", "2027-01-01"),
    entry("draft", "2027-01-02", undefined, true),
    entry("missing"),
    entry("later", "2027-01-02T20:00"),
    entry("all-day", "2027-01-02"),
    entry("underway", "2027-01-01T23:30", "2027-01-02T01:00"),
    entry("no-end", "2027-01-02T00:15"),
  ];
  assert.deepEqual(
    upcomingEvents(events, now).map(({ id }) => id),
    ["underway", "all-day", "later"],
  );
  assert.deepEqual(
    upcomingEvents(events, Date.parse("2027-01-04T00:00:00+11:00")),
    [],
  );
  const injection = { name: "</script><img src=x onerror=alert(1)>" };
  assert.ok(!serialiseJsonLd(injection).includes("<"));
  assert.deepEqual(JSON.parse(serialiseJsonLd(injection)), injection);
});

test("analytics loads only on the HTTPS apex and keeps the verified tag", async () => {
  const script = find(await publicPage("/"), "script")
    .map(contents)
    .find((code) => code.includes("G-02VNYE7L3F"));
  assert.ok(script);
  for (const origin of [
    siteOrigin,
    "https://preview.workers.dev",
    "http://localhost:4321",
    "https://www.actypaa.org.au",
  ]) {
    const requests = [];
    const window = {};
    const document = {
      createElement: () => ({}),
      head: { append: (tag) => requests.push(tag) },
    };
    runInNewContext(script, { document, window, location: { origin } });
    if (origin === siteOrigin) {
      assert.equal(requests.length, 1);
      assert.equal(
        requests[0].src,
        "https://www.googletagmanager.com/gtm.js?id=G-02VNYE7L3F",
      );
      assert.equal(requests[0].async, true);
      assert.equal(window.dataLayer.length, 1);
      assert.equal(window.dataLayer[0][0], "js");
    } else {
      assert.deepEqual(requests, []);
      assert.equal(window.dataLayer, undefined);
    }
  }
});

test("preview HTML gets noindex while assets and secured routes retain their handling", async () => {
  const requests = [];
  const env = {
    ASSETS: {
      fetch(request) {
        const { pathname } = new URL(request.url);
        requests.push(pathname);
        return new Response("fixture", {
          status: pathname === "/missing/" ? 404 : 200,
          headers: {
            "Content-Type": pathname.endsWith(".png")
              ? "image/png"
              : "text/html",
          },
        });
      },
    },
  };
  for (const origin of [siteOrigin, "https://branch-actypaa.workers.dev"]) {
    const request = (path, options) =>
      worker.fetch(new Request(origin + path, options), env);
    const page = await request("/events/");
    assert.equal(
      page.headers.get("X-Robots-Tag"),
      origin === siteOrigin ? null : "noindex, nofollow",
    );
    assert.equal((await request("/missing/")).status, 404);
    assert.equal(
      (await request("/favicon-96x96.png")).headers.get("X-Robots-Tag"),
      null,
    );
    assert.equal((await request("/admin")).status, 401);
    assert.equal((await request("/admin/")).status, 401);
    assert.equal((await request("/api/admin/settings")).status, 401);
    assert.equal((await request("/api/subscribe")).status, 405);
    assert.equal(
      (await request("/api/subscribe", { method: "POST" })).status,
      403,
    );
  }
  assert.deepEqual(requests, [
    "/events/",
    "/missing/",
    "/favicon-96x96.png",
    "/events/",
    "/missing/",
    "/favicon-96x96.png",
  ]);
});
