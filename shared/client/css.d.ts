/// <reference types="vite/types/importMeta.d.ts" />
declare module '*.css';
declare module '*.svg' { const text: string; export default text; }
interface ImportMeta { glob<T>(files: string, how: { eager: true; import: string; query: string }): Record<string, T> }
declare module '*?info' { const info: import('../protocol.ts').GameInfo; export default info; }
/** This page's build, put there by vite.config.ts. '' in development, and undefined under node:test. */
declare const __BUILD__: string;
