import { Resolver } from "node:dns/promises";

/** The first label of a host name, when it is one that can be shown. */
export const hostLabel = (hostname: string | undefined) =>
  /^([a-z0-9_][a-z0-9_-]{0,62})(\.|$)/i.exec(hostname ?? "")?.[1] ?? null;

/** The name `server` has for `ip`. The system's resolver would not ask the router for it. */
export const reverseName = async (ip: string, server: string) => {
  const resolver = new Resolver({ timeout: 1500, tries: 1 });
  resolver.setServers([server]);
  try {
    const [hostname] = await resolver.reverse(ip);
    return hostLabel(hostname);
  } catch {
    return null;
  }
};
