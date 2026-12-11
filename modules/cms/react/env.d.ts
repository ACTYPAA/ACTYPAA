// Source consumers provide their bundler's CSS handling; no Astro types are needed.
declare module "*.css";
declare module "*.wasm?url" {
  const url: string;
  export default url;
}
