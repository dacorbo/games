/// <reference types="vite/types/importMeta.d.ts" />
declare module '*.css';
declare module '*.svg' { const text: string; export default text; }
declare module '*?info' { const info: import('../protocol.ts').GameInfo; export default info; }
