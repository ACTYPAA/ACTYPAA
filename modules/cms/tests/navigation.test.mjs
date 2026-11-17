import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
  defineCmsConfig,
  createNavigation,
  BUILTIN_NAVIGATION,
} from "../config.js";
const schema = z.object({ title: z.string() });
const input = () => ({
  version: 1,
  id: "docs",
  name: "Docs",
  icon: "D",
  locale: "en-GB",
  timeZone: "Europe/London",
  recoveryPrefix: "docs:",
  collections: {
    articles: {
      label: "Articles",
      path: "content/articles",
      schema,
      fields: [],
    },
  },
  settings: { path: "settings.json", schema },
  media: { path: "public/artwork", url: "/artwork/" },
  mcp: { name: "docs", version: "1", metadataDescription: "Articles" },
});
const extension = (id, label) => ({ id, label });
test("built-in IDs and labels are reserved for collections and extensions", () => {
  for (const id of [
    ...BUILTIN_NAVIGATION.map((entry) => entry.id),
    "media",
    "settings",
  ]) {
    const value = input();
    value.collections = { [id]: value.collections.articles };
    assert.throws(() => defineCmsConfig(value), /Navigation identifier/);
    const other = input();
    other.extensions = [extension(id, "Different label")];
    assert.throws(() => defineCmsConfig(other), /Navigation identifier/);
  }
  for (const { label } of BUILTIN_NAVIGATION) {
    const value = input();
    value.collections.articles.label = label;
    assert.throws(() => defineCmsConfig(value), /Navigation label/);
    const other = input();
    other.extensions = [extension("custom", label)];
    assert.throws(() => defineCmsConfig(other), /Navigation label/);
  }
});
test("duplicate collection/extension and extension/extension IDs fail with actionable errors", () => {
  for (const extensions of [
    [extension("articles", "Other")],
    [extension("custom", "One"), extension("custom", "Two")],
  ]) {
    assert.throws(
      () => defineCmsConfig({ ...input(), extensions }),
      /identifier.*conflicts.*unique identifier/,
    );
  }
  const value = input();
  value.collections.Articles = {
    ...value.collections.articles,
    path: "other/articles",
  };
  assert.throws(() => defineCmsConfig(value), /lowercase/);
});
test("navigation labels normalise case, surrounding and internal whitespace and Unicode compatibility", () => {
  for (const label of [" articles ", "ARTICLES", "Ａｒｔｉｃｌｅｓ"])
    assert.throws(
      () =>
        defineCmsConfig({
          ...input(),
          extensions: [extension("custom", label)],
        }),
      /Navigation label/,
    );
  for (const label of [" media library ", "MEDIA   LIBRARY", "Media\tLibrary"])
    assert.throws(
      () =>
        defineCmsConfig({
          ...input(),
          extensions: [extension("custom", label)],
        }),
      /Navigation label/,
    );
  const value = input();
  value.collections.notes = {
    ...value.collections.articles,
    label: " articles ",
    path: "content/notes",
  };
  assert.throws(() => defineCmsConfig(value), /Navigation label/);
  assert.throws(
    () =>
      defineCmsConfig({
        ...input(),
        extensions: [extension("one", "Tools"), extension("two", " tools ")],
      }),
    /Navigation label/,
  );
  assert.throws(
    () =>
      defineCmsConfig({ ...input(), extensions: [extension("custom", "   ")] }),
    /blank/,
  );
});
test("placeholders cannot shadow modules or extensions", () => {
  assert.throws(
    () =>
      defineCmsConfig({
        ...input(),
        placeholders: [extension("dashboard", "Future")],
      }),
    /Navigation identifier/,
  );
  assert.throws(
    () =>
      defineCmsConfig({
        ...input(),
        extensions: [extension("custom", "Tools")],
        placeholders: [extension("later", "TOOLS")],
      }),
    /Navigation label/,
  );
});
test("host-specific extensions work and labels can change without changing navigation IDs", () => {
  const value = defineCmsConfig({
    ...input(),
    extensions: [extension("subscribers", " Subscribers ")],
    placeholders: [extension("future-programme", "Programme")],
  });
  const navigation = createNavigation(value);
  assert.deepEqual(
    navigation.map((entry) => entry.id),
    [
      "dashboard",
      "subscribers",
      "articles",
      "media-library",
      "site-settings",
      "future-programme",
    ],
  );
  assert.equal(
    navigation.find((entry) => entry.id === "subscribers").label,
    "Subscribers",
  );
  const changed = createNavigation({
    ...value,
    collections: {
      articles: { ...value.collections.articles, label: "Stories" },
    },
  });
  assert.equal(
    changed.find((entry) => entry.id === "articles").label,
    "Stories",
  );
  assert.equal(Object.isFrozen(value.extensions[0]), true);
  // UI configuration is validated again, so bypassing the data loader cannot create ambiguity.
  assert.throws(
    () =>
      createNavigation({
        ...value,
        extensions: [extension("articles", "Custom")],
      }),
    /Navigation identifier/,
  );
});
test("reusable stylesheet owns only CMS-namespaced classes, without subscriber rules", async () => {
  const css = await readFile(
    new URL("../react/admin.css", import.meta.url),
    "utf8",
  );
  for (const match of css.matchAll(/\.([a-z][a-z0-9-]*)/g))
    assert.ok(match[1].startsWith("cms-"), `Unscoped class: ${match[1]}`);
  assert.doesNotMatch(
    css,
    /subscriber-|\.admin-|\.export-button|\.dashboard-cards/,
  );
  const shell = await readFile(
    new URL("../react/AdminApp.tsx", import.meta.url),
    "utf8",
  );
  assert.match(shell, /className="cms-admin"/);
  assert.match(shell, /data-cms-nav=\{entry.id\}/);
});
