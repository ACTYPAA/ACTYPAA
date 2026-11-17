import { createContext, useContext } from "react";
import type { ReactNode } from "react";
export type EditorialField = {
  key: string;
  label: string;
  type?: string;
  required?: boolean;
  currency?: string;
  max?: number;
  help?: string;
};
export type SettingsSection = {
  key: string;
  label: string;
  help: string;
  fields: EditorialField[];
};
export type Issue = {
  id: string;
  title: string;
  reason: string;
  fields: string[];
};
export type CmsUiConfig = {
  dashboardEyebrow: string;
  name: string;
  icon: string;
  locale: string;
  timeZone: string;
  recoveryPrefix: string;
  collections: Record<
    string,
    {
      label: string;
      schema: any;
      fields: EditorialField[];
      dateField?: string;
      Preview?: (props: { metadata: any }) => ReactNode;
    }
  >;
  media: { url: string };
  settings: {
    editingHelp: string;
    introduction: string;
    schema: any;
    sections: SettingsSection[];
    readContext: (record: any, previous: any) => any;
    review: (
      settings: any,
      baseline: any,
      context: any,
      acknowledged: boolean,
    ) => {
      changed: boolean;
      blocked: boolean;
      issues: Issue[];
      advisory: boolean;
      advisoryLabel?: string;
    };
    saveOptions: (
      context: any,
      acknowledged: boolean,
    ) => Record<string, unknown>;
    summary: (settings: any) => ReactNode;
    Review: (props: {
      settings: any;
      context: any;
      review: any;
      acknowledged: boolean;
      setAcknowledged: (value: boolean) => void;
    }) => ReactNode;
  };
  extensions: {
    id: string;
    label: string;
    render: (onDirty: (value: boolean) => void) => ReactNode;
  }[];
  placeholders: { id: string; label: string }[];
};
export const CmsContext = createContext<CmsUiConfig | null>(null);
export function useCms() {
  const config = useContext(CmsContext);
  if (!config) throw Error("A host CMS configuration is required");
  return config;
}
