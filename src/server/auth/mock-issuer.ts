import { createHash } from "node:crypto";

import { SignJWT, exportJWK, generateKeyPair } from "jose";

const CLIENT_ID = "wol";
const CLIENT_SECRET = "mock-secret";

/** An OpenID Connect provider on loopback for tests. It approves every request at once. */
export const startMockIssuer = async (port = 0) => {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const stranger = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "1", alg: "ES256", use: "sig" };
  const requests = new Map<string, URLSearchParams>();
  /** What the next ID token gets wrong. */
  const faults: { nonce?: string; signature?: boolean } = {};

  const token = async (request: Request) => {
    const body = new URLSearchParams(await request.text());
    const code = body.get("code") ?? "";
    const asked = requests.get(code);
    requests.delete(code);
    const challenge = createHash("sha256")
      .update(body.get("code_verifier") ?? "")
      .digest("base64url");
    if (
      !asked ||
      asked.get("code_challenge") !== challenge ||
      asked.get("redirect_uri") !== body.get("redirect_uri") ||
      body.get("client_id") !== CLIENT_ID ||
      body.get("client_secret") !== CLIENT_SECRET
    ) {
      return Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    const idToken = await new SignJWT({ nonce: faults.nonce ?? asked.get("nonce") })
      .setProtectedHeader({ alg: "ES256", kid: "1" })
      .setIssuer(issuer)
      .setAudience(CLIENT_ID)
      .setSubject("user-1")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(faults.signature ? stranger.privateKey : privateKey);
    return Response.json({ access_token: "at", token_type: "Bearer", id_token: idToken });
  };

  const authorize = (url: URL) => {
    const code = crypto.randomUUID();
    requests.set(code, url.searchParams);
    const back = new URL(url.searchParams.get("redirect_uri") ?? "");
    back.searchParams.set("code", code);
    back.searchParams.set("state", url.searchParams.get("state") ?? "");
    return Response.redirect(back.href, 302);
  };

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    routes: {
      "/.well-known/openid-configuration": () =>
        Response.json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          userinfo_endpoint: `${issuer}/userinfo`,
          jwks_uri: `${issuer}/jwks`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["ES256"],
          code_challenge_methods_supported: ["S256"],
        }),
      "/jwks": () => Response.json({ keys: [jwk] }),
      "/authorize": (request) => authorize(new URL(request.url)),
      "/token": (request) => token(request),
      "/userinfo": () =>
        Response.json({ sub: "user-1", name: "Rin", picture: `${issuer}/rin.png` }),
    },
  });
  const issuer: string = `http://127.0.0.1:${server.port}`;
  return {
    issuer,
    faults,
    oidc: { issuer, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET },
    stop: () => server.stop(true),
  };
};

const cookies = (response: Response) =>
  response.headers
    .getSetCookie()
    .flatMap((cookie) => cookie.split(";")[0] ?? [])
    .filter((pair) => !pair.endsWith("="))
    .join("; ");

/** Signs in as a browser would. `tamper` changes the address the issuer sends the browser back to. */
export const signIn = async (
  request: (request: Request) => Response | Promise<Response>,
  origin: string,
  { next = "/", tamper }: { next?: string; tamper?: (back: URL) => void } = {},
) => {
  const manual = { redirect: "manual" } as const;
  const login = await request(
    new Request(`${origin}/auth/login?next=${encodeURIComponent(next)}`, manual),
  );
  const approval = await fetch(login.headers.get("location") ?? "", manual);
  const back = new URL(approval.headers.get("location") ?? "");
  tamper?.(back);
  const callback = await request(
    new Request(back, { ...manual, headers: { cookie: cookies(login) } }),
  );
  return { login, callback, cookie: cookies(callback) };
};
