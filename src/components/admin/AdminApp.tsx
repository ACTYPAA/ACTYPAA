import { useState, type ReactNode } from "react";
import SubscriberAdmin from "./SubscriberAdmin";
import ContentAdmin from "./ContentAdmin";
import Dashboard from "./Dashboard";
import MediaLibrary from "./MediaLibrary";
import SettingsAdmin from "./SettingsAdmin";
import "./admin.css";
export default function AdminApp() {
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
  if (section === "Subscribers") content = <SubscriberAdmin />;
  else if (section === "Events" || section === "Fundraising")
    content = (
      <ContentAdmin
        key={section}
        collection={section === "Events" ? "events" : "fundraising"}
        onDirty={setDirty}
      />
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
          <span className="brand-icon">A</span> ACTYPAA{" "}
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
          "Subscribers",
          "Events",
          "Fundraising",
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
        {["Convention Programme"].map((name) => (
          <span key={name}>
            {name} <small>Coming later</small>
          </span>
        ))}
      </nav>
      {content}
    </div>
  );
}
