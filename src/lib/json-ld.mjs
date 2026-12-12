export function serialiseJsonLd(value) {
  return JSON.stringify(value).replaceAll("<", "\\u003c");
}
