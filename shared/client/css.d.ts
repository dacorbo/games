/// <reference types="vite/types/importMeta.d.ts" />
declare module '*.css';
declare module '*.svg' { const text: string; export default text; }
declare module '*?info' { const info: import('../protocol.ts').GameInfo; export default info; }
/** This page's build, put there by vite.config.ts. '' in development, and undefined under node:test. */
declare const __BUILD__: string;
