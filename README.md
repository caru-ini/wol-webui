# wol-webui

A web page that wakes the machines in your home LAN and shows which ones are awake.

It is one Linux binary (x64 and arm64) with the web UI, the API, and a SQLite database inside. It
runs on a machine that is always on in the same LAN, since Wake-on-LAN packets do not cross routers.
People sign in with an OpenID Connect provider such as [Pocket ID](https://pocket-id.org).

## Install

Needs a Linux distribution with glibc, and `ping`.

```sh
arch=x64 # or arm64
curl -fLO "https://github.com/caru-ini/wol-webui/releases/latest/download/wol-webui-linux-$arch.tar.gz"
tar -xzf "wol-webui-linux-$arch.tar.gz"
sudo install "wol-webui-linux-$arch/wol-webui" /usr/local/bin/
```

`SHA256SUMS` in the release has the checksums.

### Create the Pocket ID client

In Pocket ID, add an OIDC client:

- **Callback URL**: `<APP_URL>/auth/callback`, such as `http://192.168.1.10:3030/auth/callback`
- **Public client**: off, as wol-webui keeps the client secret on the server
- **PKCE**: on
- **Allowed user groups**: the groups that may use wol-webui

wol-webui has no list of its own: whoever Pocket ID lets sign in to this client can add, change, and
wake devices. Without a group, that is every user of your Pocket ID.

A session lasts 30 days, even if the person loses access in Pocket ID meanwhile. Delete
`wol-webui.db*` in `DATA_DIR` to sign everyone out; this deletes the devices as well.

### Configure

Settings come from the environment, then from `.env` in the directory wol-webui runs in.

| Name                 | Default                    | What                                                                 |
| -------------------- | -------------------------- | -------------------------------------------------------------------- |
| `APP_URL`            | required                   | Where browsers open it, without a path: `https://wol.example.com`    |
| `OIDC_ISSUER`        | required                   | The provider's address                                               |
| `OIDC_CLIENT_ID`     | required                   |                                                                      |
| `OIDC_CLIENT_SECRET` | required                   |                                                                      |
| `HOST`               | `0.0.0.0`                  | The address to listen on; `127.0.0.1` behind a proxy on this machine |
| `PORT`               | `3030`                     |                                                                      |
| `DATA_DIR`           | `~/.local/share/wol-webui` | Where the database goes                                              |

Encrypt `.env` with [dotenvx](https://dotenvx.com); wol-webui decrypts it by itself:

```sh
cp wol-webui-linux-$arch/.env.example .env
$EDITOR .env
dotenvx encrypt --no-armor --no-native
```

This writes the key to `.env.keys`. wol-webui takes it from there, or from `DOTENV_PRIVATE_KEY` in
the environment.

### Run it at boot

```sh
sudo install -d /etc/wol-webui
sudo install -m 644 .env /etc/wol-webui/
sudo install -m 600 .env.keys /etc/wol-webui/
sudo install -m 644 "wol-webui-linux-$arch/wol-webui.service" /etc/systemd/system/
sudo systemctl enable --now wol-webui
```

The unit runs wol-webui as a user of its own, which can read `.env` and not `.env.keys`. Its database
is in `/var/lib/wol-webui`.

## How it works

- **Waking** sends the magic packet three times to the device's address. With the default,
  255.255.255.255, the broadcast address of every network interface gets it as well.
- **Status** is asked every 30 seconds, and every 3 seconds for a device that is waking. A device is
  awake when it answers `ping` or a NetBIOS status query, which Windows can answer while its firewall
  drops ping. One that drops both never shows as online.
- **Adding a device** offers the machines of the local networks that are not saved yet, with the name
  that NetBIOS or the router's DNS has for them, and the maker from the IEEE's list of MAC addresses.
- **Finding a device** takes its MAC address to the kernel's ARP table. When it is not there, wol-webui
  sends one small UDP datagram to each address of the local networks (up to /22), at most once every
  3 minutes for each missing device. The list of machines to add does the same, at most every 30
  seconds while it is open.

## API

Every route needs the session cookie and answers 401 without it. Changes must come from `APP_URL`,
going by `Origin` or `Sec-Fetch-Site`. An error is `{ "error": "…" }`.

| Route                        | What                                                                     |
| ---------------------------- | ------------------------------------------------------------------------ |
| `GET /api/session`           | `{ user: { name, picture } }`                                            |
| `GET /api/neighbours`        | `{ neighbours, looking }`: machines in the LAN that are not saved yet    |
| `GET /api/devices`           | `{ devices }`                                                            |
| `POST /api/devices`          | Adds `{ name, mac, address?, port? }`; 409 when the MAC is already there |
| `PUT /api/devices/:id`       | Replaces the same fields                                                 |
| `DELETE /api/devices/:id`    | 204                                                                      |
| `POST /api/devices/:id/wake` | Sends the packet and returns the device, unless it is online already     |

A device is `{ id, name, mac, address, port, status, ip, lastSeenAt, wakeRequestedAt }`, with times in
epoch milliseconds. `status` is one of:

- `online`: it answered the last check
- `waking`: the packet went out in the last 2 minutes, and it has not answered since
- `unanswered`: the packet went out longer ago, and it still has not answered
- `offline`: none of these

A neighbour is `{ ip, mac, name, maker }`; `name` and `maker` can be null. The first answer holds what is
known so far: ask again while `looking` is true.

## Develop

```sh
mise install
pnpm install
cp .env.example .env # APP_URL=http://localhost:5173, and a client with that callback URL
pnpm dev
```

`pnpm check`, `pnpm check-types`, and `pnpm test` check a change. `pnpm build` writes
`dist/wol-webui`, and `pnpm test:binary` runs it. After changing `src/server/db/schema.ts`, run
`pnpm db:generate`.

To release, set the version in `package.json`, commit, and push the tag `v<version>`.

## License

[MIT](LICENSE)
