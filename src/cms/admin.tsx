import {
  defineExtensionComponents,
  resolveAdminExtensions,
} from "./extension-registry";
import { CmsAdmin, type CmsUiConfig } from "../../modules/cms/react/index";
import SubscriberAdmin from "../components/admin/SubscriberAdmin";
import SettingsReview from "./SettingsReview";
import { settingsSections } from "./settings-fields.js";
import { settingsEditor } from "./settings-editor.js";
import { cmsConfig } from "./config.js";
import "../styles/content.css";
const extensionComponents = defineExtensionComponents([
  ["subscribers", SubscriberAdmin],
]);

const previews = {
  events: ({ metadata }: any) =>
    metadata.date ? (
      <p>
        <strong>Event date:</strong> {metadata.date.slice(0, 10)}
        {metadata.location && ` · ${metadata.location}`}
      </p>
    ) : null,
  fundraising: ({ metadata }: any) =>
    metadata.target ? (
      <p>
        Fundraising target:{" "}
        {metadata.target.toLocaleString("en-AU", {
          style: "currency",
          currency: "AUD",
        })}
      </p>
    ) : null,
};
export const adminConfig: CmsUiConfig = {
  ...cmsConfig,
  dashboardEyebrow: "ACTYPAA COMMITTEE",
  collections: Object.fromEntries(
    Object.entries(cmsConfig.collections).map(([id, item]) => [
      id,
      { ...item, Preview: previews[id as keyof typeof previews] },
    ]),
  ),
  settings: {
    ...cmsConfig.settings,
    editingHelp:
      "Use plain text. Optional contact, social and convention fields can be cleared to hide them. Saving publishes one settings document; no changes are committed automatically.",
    ...settingsEditor,
    sections: settingsSections,
    summary: () => null,
    Review: SettingsReview,
    introduction:
      "Update approved public text and links. Website structure and AA statements stay protected.",
  },
  extensions: resolveAdminExtensions(cmsConfig.extensions, extensionComponents),
  placeholders: cmsConfig.placeholders,
};
export default function AdminApp() {
  return <CmsAdmin config={adminConfig} />;
}
