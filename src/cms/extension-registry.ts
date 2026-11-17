import { createElement, type ComponentType } from "react";
import type { CmsUiConfig } from "../../modules/cms/react/index";

export type AdminExtensionProps = { onDirty: (dirty: boolean) => void };
type ExtensionComponent = ComponentType<AdminExtensionProps>;
type ExtensionComponents = Readonly<Record<string, ExtensionComponent>>;
type ExtensionDescriptor = Pick<
  CmsUiConfig["extensions"][number],
  "id" | "label"
>;

// Entries make duplicate registrations detectable before an object could overwrite them.
export function defineExtensionComponents(
  entries: readonly (readonly [id: string, component: ExtensionComponent])[],
): ExtensionComponents {
  const components: Record<string, ExtensionComponent> = Object.create(null);
  for (const [id, Component] of entries) {
    if (!/^[a-z][a-z0-9-]*$/.test(id))
      throw Error(
        `Extension component ID "${id}" must use a stable lowercase identifier without surrounding whitespace.`,
      );
    if (Object.hasOwn(components, id))
      throw Error(
        `Duplicate component registration for CMS extension "${id}". Register each ID once.`,
      );
    components[id] = Component;
  }
  return Object.freeze(components);
}

export function resolveAdminExtensions(
  descriptors: readonly ExtensionDescriptor[],
  components: ExtensionComponents,
): CmsUiConfig["extensions"] {
  return descriptors.map((entry) => {
    if (!Object.hasOwn(components, entry.id))
      throw Error(
        `CMS extension "${entry.id}" (${entry.label}) has no registered component. Register it in the ACTYPAA host extension registry.`,
      );
    const Component = components[entry.id];
    return {
      ...entry,
      render: (onDirty) => createElement(Component, { onDirty }),
    };
  });
}
