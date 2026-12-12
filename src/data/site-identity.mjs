export const siteOrigin = "https://actypaa.org.au";
export const organisationName = "ACT Young People in Alcoholics Anonymous";
export const language = "en-AU";
export const nonIndexablePaths = ["/404/"];

export function canonicalUrl(path) {
  const { pathname } = new URL(path, siteOrigin);
  const normalised = pathname
    .replace(/\/+$/, "")
    .replace(/\/index\.html$/, "")
    .replace(/\.html$/, "");
  return new URL(siteOrigin + normalised + "/");
}

export function isIndexable(path) {
  const pathname = canonicalUrl(path).pathname;
  return (
    !nonIndexablePaths.includes(pathname) &&
    !/^\/(?:admin|api|mcp|cdn-cgi)\//.test(pathname)
  );
}

export const footerLinks = [
  { href: "/events/", label: "Events" },
  { href: "/convention/", label: "Convention" },
  { href: "/programme/", label: "Programme" },
  { href: "/fundraising/", label: "Fundraising" },
  { href: "/contact/", label: "Contact" },
  { href: "/subscribe/", label: "Subscribe" },
  { href: "/privacy/", label: "Privacy Policy" },
];
