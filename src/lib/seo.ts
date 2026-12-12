import { fromMarkdown } from "mdast-util-from-markdown";
import type { Nodes } from "mdast";
import { site } from "../data/site";
import {
  canonicalUrl,
  language,
  organisationName,
  siteOrigin,
} from "../data/site-identity.mjs";

export interface SeoProps {
  title?: string;
  description?: string;
  robots?: string;
  image?: string;
  imageAlt?: string;
  imageWidth?: number;
  imageHeight?: number;
  type?: "website" | "article";
  structuredData?: object[];
}

interface MediaItem {
  alt: string;
  width: number;
  height: number;
}

const [media] = Object.values(
  import.meta.glob<{ items: Record<string, MediaItem> }>(
    "/public/uploads/_media.json",
    { eager: true, import: "default" },
  ),
);

export function productionImage(value?: string) {
  if (!value || !/^(?:\/(?!\/)|https:\/\/)/i.test(value)) return undefined;
  try {
    const url = new URL(value, siteOrigin);
    return url.origin === siteOrigin && !url.username && !url.password
      ? url
      : undefined;
  } catch {
    return undefined;
  }
}

export function socialImage(props: SeoProps) {
  const url = productionImage(props.image);
  if (!url) {
    return {
      url: new URL("/actypaa-social.png", siteOrigin),
      alt: "ACTYPAA — ACT Young People in Alcoholics Anonymous, Canberra",
      width: 1200,
      height: 630,
    };
  }

  const filename = /^\/uploads\/([^/]+)$/.exec(url.pathname)?.[1];
  const item = filename ? media?.items[filename] : undefined;
  const knownSize = props.imageWidth && props.imageHeight;
  return {
    url,
    alt: props.imageAlt?.trim() || item?.alt?.trim(),
    width: knownSize ? props.imageWidth : item?.width,
    height: knownSize ? props.imageHeight : item?.height,
  };
}

export function plainText(value: string) {
  function extract(node: Nodes): string {
    if (node.type === "html") {
      const text = node.value.replace(/<[^>]*>/g, " ");
      return text.trim() ? text.trim() : "";
    }
    if (node.type === "image") return node.alt || "";
    if ("children" in node) {
      const separator = ["root", "list", "listItem", "blockquote"].includes(
        node.type,
      )
        ? " "
        : "";
      return node.children.map(extract).join(separator);
    }
    if (node.type === "break") return " ";
    return "value" in node ? node.value : "";
  }

  const cleaned = value.replace(
    /<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,
    "",
  );
  return extract(fromMarkdown(cleaned)).replace(/\s+/g, " ").trim();
}

export function eventDescription(
  data: { title: string; description: string },
  body?: string,
) {
  return plainText(data.description) || plainText(body || "") || data.title;
}

export const schemaContext = "https://schema.org";
const homeUrl = canonicalUrl("/").href;
export const organisationIdentity = {
  "@type": "Organization",
  "@id": homeUrl + "#organization",
  name: organisationName,
  alternateName: site.general.organisationName,
  url: homeUrl,
};

export function websiteData() {
  const url = homeUrl;
  return [
    {
      "@context": schemaContext,
      "@graph": [
        {
          ...organisationIdentity,
          description: plainText(site.general.description),
          email: site.contact.email || undefined,
          logo: new URL("/apple-touch-icon.png", url).href,
          areaServed: {
            "@type": "AdministrativeArea",
            name: "Australian Capital Territory",
          },
        },
        {
          "@type": "WebSite",
          "@id": url + "#website",
          name: site.general.organisationName,
          alternateName: organisationName,
          url,
          inLanguage: language,
          publisher: { "@id": organisationIdentity["@id"] },
        },
      ],
    },
  ];
}

export function breadcrumbData(items: { label: string; href: string }[]) {
  return {
    "@context": schemaContext,
    "@type": "BreadcrumbList",
    itemListElement: items.map(({ label, href }, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: label,
      item: canonicalUrl(href).href,
    })),
  };
}
