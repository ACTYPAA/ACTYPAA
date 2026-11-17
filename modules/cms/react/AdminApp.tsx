import { createNavigation } from "../config.js";
import { useState, type ReactNode } from "react";
import { CmsContext, type CmsUiConfig, useCms } from "./context";
import ContentAdmin from "./ContentAdmin";
import Dashboard from "./Dashboard";
import MediaLibrary from "./MediaLibrary";
import SettingsAdmin from "./SettingsAdmin";
import "./admin.css";
export default function AdminApp({ config }: { config: CmsUiConfig }) {
  createNavigation(config);
  for (const entry of config.extensions)
    if (typeof entry.render !== "function")
      throw Error(
        `Navigation extension "${entry.id}" requires a render function.`,
      );
  return (
    <CmsContext.Provider value={config}>
      <AdminShell />
    </CmsContext.Provider>
  );
}
function AdminShell() {
  const config = useCms();
  const [section, setSection] = useState("dashboard");
  const [dirty, setDirty] = useState(false);
  function navigate(next: string) {
    if (next === section) return;
    if (
      dirty &&
      !window.confirm(
        "Leave with unsaved changes or an operation in progress? Changes have not been confirmed in GitHub.",
      )
    )
      return;
    setDirty(false);
    setSection(next);
  }
  let content: ReactNode;
  const collection = Object.hasOwn(config.collections, section)
    ? section
    : undefined;
  const extension = config.extensions.find((item) => item.id === section);
  if (extension) content = extension.render(setDirty);
  else if (collection)
    content = (
      <ContentAdmin key={section} collection={collection} onDirty={setDirty} />
    );
  else if (section === "media-library")
    content = <MediaLibrary onDirty={setDirty} />;
  else if (section === "site-settings")
    content = <SettingsAdmin onDirty={setDirty} />;
  else content = <Dashboard navigate={navigate} />;
  return (
    <div className="cms-admin">
      <nav className="cms-nav" aria-label="Account">
        <a
          className="cms-brand"
          href="/admin/"
          onClick={(e) => {
            e.preventDefault();
            navigate("dashboard");
          }}
        >
          <span className="cms-brand-icon">{config.icon}</span> {config.name}{" "}
          <span className="cms-badge">Admin</span>
        </a>
        <div>
          <a
            href="/"
            onClick={(e) => {
              if (dirty && !confirm("Leave with unsaved changes?"))
                e.preventDefault();
            }}
          >
            Public site ↗
          </a>
          <a
            href="/cdn-cgi/access/logout"
            onClick={(event) => {
              if (
                dirty &&
                !confirm(
                  "Sign out with unsaved changes or an operation in progress? Check your local recovery copy before leaving.",
                )
              )
                event.preventDefault();
            }}
          >
            Sign out
          </a>
        </div>
      </nav>
      <nav className="cms-navigation" aria-label="Admin sections">
        {createNavigation(config).map((entry) =>
          entry.kind === "placeholder" ? (
            <span key={entry.id}>
              {entry.label} <small>Coming later</small>
            </span>
          ) : (
            <button
              key={entry.id}
              data-cms-nav={entry.id}
              aria-current={section === entry.id ? "page" : undefined}
              onClick={() => navigate(entry.id)}
            >
              {entry.label}
            </button>
          ),
        )}
      </nav>
      {content}
    </div>
  );
}
