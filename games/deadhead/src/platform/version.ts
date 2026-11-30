/** Filled in at build time by `vite.config.ts` (`define`). */
declare const __APP_VERSION__: string;
declare const __APP_COMMIT__: string;

/** The hull number on the builder's plate (SPEC 18.6): package.json's version and the commit, `dev` on the dev server. */
export const VERSION = `v${__APP_VERSION__} ${__APP_COMMIT__}${import.meta.env.DEV ? ' dev' : ''}`;
