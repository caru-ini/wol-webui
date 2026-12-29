// `bun build --define` replaces it; running from source leaves it undeclared, so read it with typeof.
declare const WOL_WEBUI_VERSION: string | undefined;

/** The version `pnpm build` stamps into the binary; `dev` when run from source. */
export const VERSION = typeof WOL_WEBUI_VERSION === "string" ? WOL_WEBUI_VERSION : "dev";
