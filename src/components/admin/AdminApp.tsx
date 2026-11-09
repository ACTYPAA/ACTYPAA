import { useState, type ReactNode } from "react";
import SubscriberAdmin from "./SubscriberAdmin";
import ContentAdmin from "./ContentAdmin";
import "./admin.css";
export default function AdminApp() {
  const [section, setSection] = useState("Dashboard");
  const [dirty, setDirty] = useState(false);
  function navigate(next: string) {
    if (dirty && !window.confirm("Discard your unsaved changes?")) return;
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
  else
    content = (
      <>
        <header className="admin-heading">
          <div>
            <p className="admin-eyebrow">ACTYPAA COMMITTEE</p>
            <h1>Dashboard</h1>
            <p>Manage community updates and website content.</p>
          </div>
        </header>
        <section className="admin-card dashboard-cards">
          <h2>Welcome to your admin dashboard</h2>
          <p>
            Choose Events or Fundraising to create a post, save a draft, or
            publish an update.
          </p>
          <p>
            Changes are committed to GitHub. Public updates appear after the
            website deployment completes.
          </p>
          <button onClick={() => navigate("Events")}>Manage events</button>{" "}
          <button onClick={() => navigate("Fundraising")}>
            Manage fundraising
          </button>
        </section>
      </>
    );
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
          <a href="/cdn-cgi/access/logout">Sign out</a>
        </div>
      </nav>
      <nav className="cms-navigation" aria-label="Admin sections">
        {["Dashboard", "Subscribers", "Events", "Fundraising"].map((name) => (
          <button
            key={name}
            aria-current={section === name ? "page" : undefined}
            onClick={() => navigate(name)}
          >
            {name}
          </button>
        ))}
        {["Convention Programme", "Media Library", "Site Settings"].map(
          (name) => (
            <span key={name}>
              {name} <small>Coming later</small>
            </span>
          ),
        )}
      </nav>
      {content}
    </div>
  );
}
