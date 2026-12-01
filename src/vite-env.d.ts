/// <reference types="vite/client" />

/** Commit SHA and time of the build (vite.config.ts). */
declare const __BUILD_COMMIT__: string;
declare const __BUILD_TIME__: string;

/** Published posts without their text, newest first (vite.config.ts). */
declare module 'virtual:archive-list' {
  export const ARCHIVE_LIST: Array<Pick<import('./posts/types').PostMeta, 'title' | 'slug' | 'date' | 'type' | 'index' | 'description' | 'accentColor'>>;
}
