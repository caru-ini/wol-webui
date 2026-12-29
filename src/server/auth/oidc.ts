import * as client from "openid-client";

import type { SessionUser } from "../../shared/session.ts";
import type { Config } from "../config.ts";

/** What must come back unchanged between leaving for the provider and returning. */
export type LoginChecks = {
  state: string;
  nonce: string;
  verifier: string;
};

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);

/** Signs people in with the OpenID Connect provider in the config. */
export const createOidc = ({ origin, oidc }: Pick<Config, "origin" | "oidc">) => {
  const redirectUri = `${origin}/auth/callback`;
  let discovery: Promise<client.Configuration> | null = null;

  /** Asks the provider once; a failure is forgotten, so the next login asks again. */
  const discover = () => {
    discovery ??= client
      .discovery(new URL(oidc.issuer), oidc.clientId, oidc.clientSecret, undefined, {
        timeout: 10,
        execute: [
          client.enableNonRepudiationChecks,
          ...(oidc.issuer.startsWith("http:") ? [client.allowInsecureRequests] : []),
        ],
      })
      .catch((error: unknown) => {
        discovery = null;
        throw error;
      });
    return discovery;
  };

  const start = async () => {
    const configuration = await discover();
    const checks: LoginChecks = {
      state: client.randomState(),
      nonce: client.randomNonce(),
      verifier: client.randomPKCECodeVerifier(),
    };
    const url = client.buildAuthorizationUrl(configuration, {
      redirect_uri: redirectUri,
      scope: "openid profile",
      state: checks.state,
      nonce: checks.nonce,
      code_challenge: await client.calculatePKCECodeChallenge(checks.verifier),
      code_challenge_method: "S256",
    });
    return { url, checks };
  };

  /** `search` is the query the provider sent the browser back with. */
  const finish = async (
    search: string,
    { state, nonce, verifier }: LoginChecks,
  ): Promise<SessionUser> => {
    const configuration = await discover();
    // Built from APP_URL, as a reverse proxy hides the address the browser used.
    const tokens = await client.authorizationCodeGrant(
      configuration,
      new URL(`${redirectUri}${search}`),
      { expectedState: state, expectedNonce: nonce, pkceCodeVerifier: verifier },
    );
    const claims = tokens.claims();
    if (!claims) {
      throw new Error("The provider sent no ID token");
    }
    // With the code flow a provider may leave the profile out of the ID token.
    const { name, preferred_username, picture } = configuration.serverMetadata().userinfo_endpoint
      ? await client.fetchUserInfo(configuration, tokens.access_token, claims.sub)
      : claims;
    return {
      name: text(name) ?? text(preferred_username) ?? claims.sub,
      picture: text(picture),
    };
  };

  return { discover, start, finish };
};

export type Oidc = ReturnType<typeof createOidc>;
