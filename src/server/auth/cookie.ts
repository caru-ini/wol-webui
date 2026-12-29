import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

/** A cookie for `origin`. Browsers accept `Secure` and `__Host-` only over https. */
export const createCookie = (name: string, maxAge: number, origin: string) => {
  const secure = origin.startsWith("https:");
  const prefix = secure ? "host" : undefined;
  const options = { path: "/", httpOnly: true, sameSite: "Lax", secure, prefix } as const;
  return {
    get: (c: Context) => getCookie(c, name, prefix),
    set: (c: Context, value: string) => {
      setCookie(c, name, value, { ...options, maxAge });
    },
    clear: (c: Context) => {
      deleteCookie(c, name, options);
    },
  };
};

export type Cookie = ReturnType<typeof createCookie>;
