declare module "*.css";
declare module "*.webp" {
  const src: string;
  export default src;
}
declare module "*.png" {
  const src: string;
  export default src;
}
declare module "*.jpg" {
  const src: string;
  export default src;
}
declare module "*.wasm" {
  const src: string;
  export default src;
}
declare module "sql.js" {
  const initSqlJs: (cfg: { locateFile: () => string }) => Promise<unknown>;
  export default initSqlJs;
}
