import { createHash } from "node:crypto";
import { extname, join, normalize } from "node:path";

import type { Context } from "hono";

const IMMUTABLE = "public, max-age=31536000, immutable";
const REVALIDATE = "no-cache";

/**
 * Everything comes from this origin, except the profile picture, which the OIDC provider serves.
 * Inline scripts in index.html are allowed by hash. Inline styles stay allowed: Base UI adds
 * `<style>` elements as it runs, which no hash covers.
 */
export const contentSecurityPolicy = (html: string, issuer: string) => {
  const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, script = ""]) => `'sha256-${createHash("sha256").update(script).digest("base64")}'`,
  );
  return [
    "default-src 'self'",
    ["script-src 'self'", ...inline].join(" "),
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: ${new URL(issuer).origin}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
};

/** Serves the built web UI from `webRoot`. */
export const serveWeb = async (webRoot: string, issuer: string) => {
  const index = Bun.file(join(webRoot, "index.html"));
  const headers = {
    "content-security-policy": contentSecurityPolicy(await index.text(), issuer),
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
  };
  return async (c: Context) => {
    const pathname = normalize(new URL(c.req.url).pathname);
    if (extname(pathname) === "") {
      // A client-side route.
      return new Response(index, {
        headers: {
          ...headers,
          "content-type": "text/html; charset=utf-8",
          "cache-control": REVALIDATE,
        },
      });
    }
    const file = Bun.file(join(webRoot, pathname));
    if (!(await file.exists())) {
      return c.notFound();
    }
    return new Response(file, {
      headers: {
        ...headers,
        "cache-control": pathname.startsWith("/assets/") ? IMMUTABLE : REVALIDATE,
      },
    });
  };
};
