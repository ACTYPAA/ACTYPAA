import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  defineExtensionComponents,
  resolveAdminExtensions,
} from "../src/cms/extension-registry.ts";
const First = () => createElement("section", null, "First extension");
const Second = () => createElement("section", null, "Second extension");
test("host extensions resolve by stable ID to distinct React components, preserving labels and order", () => {
  const registry = defineExtensionComponents([
    ["first", First],
    ["second", Second],
  ]);
  const descriptors = [
    { id: "second", label: "Custom second label" },
    { id: "first", label: "First label" },
  ];
  const resolved = resolveAdminExtensions(descriptors, registry),
    onDirty = () => {};
  assert.deepEqual(
    resolved.map(({ id, label }) => ({ id, label })),
    descriptors,
  );
  const second = resolved[0].render(onDirty),
    first = resolved[1].render(onDirty);
  assert.equal(second.type, Second);
  assert.equal(first.type, First);
  assert.equal(first.props.onDirty, onDirty);
  assert.equal(
    renderToStaticMarkup(second),
    "<section>Second extension</section>",
  );
  assert.equal(
    renderToStaticMarkup(first),
    "<section>First extension</section>",
  );
  assert.equal(Object.isFrozen(registry), true);
});
test("missing component registration fails immediately instead of falling back to another extension", () => {
  const registry = defineExtensionComponents([["first", First]]);
  assert.throws(
    () =>
      resolveAdminExtensions(
        [
          { id: "first", label: "First" },
          { id: "missing", label: "Missing tools" },
        ],
        registry,
      ),
    /extension "missing".*Missing tools.*no registered component/,
  );
  assert.throws(
    () =>
      resolveAdminExtensions(
        [{ id: "constructor", label: "Constructor" }],
        registry,
      ),
    /no registered component/,
  );
});
test("duplicate and ambiguous component registration IDs are rejected", () => {
  assert.throws(
    () =>
      defineExtensionComponents([
        ["first", First],
        ["first", Second],
      ]),
    /Duplicate component registration.*first/,
  );
  for (const id of ["First", " first", "first ", "FIRST", ""])
    assert.throws(
      () =>
        defineExtensionComponents([
          ["first", First],
          [id, Second],
        ]),
      /stable lowercase identifier/,
    );
});
