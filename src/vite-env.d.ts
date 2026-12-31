/// <reference types="vite/client" />

declare module "xlsx-js-style/dist/xlsx.min.js" {
  const xlsx: typeof import("xlsx-js-style");
  export default xlsx;
}
