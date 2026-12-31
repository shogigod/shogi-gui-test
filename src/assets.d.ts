// Bundled PNG assets resolve to an image source on every platform:
// Metro returns an asset id, Vite returns a URL string.
declare module "*.png" {
  const source: number;
  export default source;
}
