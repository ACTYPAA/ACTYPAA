import { useState, type ReactNode } from "react";
import { CmsContext, type CmsUiConfig, useCms } from "./context";
import ContentAdmin from "./ContentAdmin";
import Dashboard from "./Dashboard";
import MediaLibrary from "./MediaLibrary";
import SettingsAdmin from "./SettingsAdmin";
import "./admin.css";
export default function AdminApp({ config }: { config: CmsUiConfig }) {
  return (
    <CmsContext.Provider value={config}>
      <AdminShell />
    </CmsContext.Provider>
  );
}
function AdminShell() {
  const config = useCms();
  const [section, setSection] = useState("Dashboard");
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
  const collection = Object.keys(config.collections).find(
    (id) => config.collections[id].label === section,
  );
  const extension = config.extensions.find((item) => item.label === section);
  if (extension) content = extension.render(setDirty);
  else if (collection)
    content = (
      <ContentAdmin key={section} collection={collection} onDirty={setDirty} />
    );
  else if (section === "Media Library")
    content = <MediaLibrary onDirty={setDirty} />;
  else if (section === "Site Settings")
    content = <SettingsAdmin onDirty={setDirty} />;
  else content = <Dashboard navigate={navigate} />;
  return (
    <div className="subscriber-admin">
      <nav className="admin-nav" aria-label="Account">
        <a
          className="admin-brand"
          href="/admin/"
          onClick={(e) => {
            e.preventDefault();
            navigate("Dashboard");
          }}
        >
          <span className="brand-icon">{config.icon}</span> {config.name}{" "}
          <span className="admin-badge">Admin</span>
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
        {[
          "Dashboard",
          ...config.extensions.map((item) => item.label),
          ...Object.values(config.collections).map((item) => item.label),
          "Media Library",
          "Site Settings",
        ].map((name) => (
          <button
            key={name}
            aria-current={section === name ? "page" : undefined}
            onClick={() => navigate(name)}
          >
            {name}
          </button>
        ))}
        {config.placeholders.map((name) => (
          <span key={name}>
            {name} <small>Coming later</small>
          </span>
        ))}
      </nav>
      {content}
    </div>
  );
}
