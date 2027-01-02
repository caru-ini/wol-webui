# wol-webui

[![Release](https://img.shields.io/github/v/release/caru-ini/wol-webui)](https://github.com/caru-ini/wol-webui/releases/latest)
[![License](https://img.shields.io/github/license/caru-ini/wol-webui)](LICENSE)

Wake the machines in your home LAN from any browser, and see which ones are awake.

<img src="docs/devices.png" alt="The device list: Gaming PC is waking up, NAS is on at 192.168.1.20, Workstation has been off for 3 hours, and Media PC did not answer; the last two have a Wake button" width="100%">

It is one Linux binary (x64 and arm64) with the web UI, the API, and a SQLite database inside. Put it on
a machine that is always on, and [install it with one command](#install).

## What you get

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/phone.png" alt="The device list on a phone" width="100%">
      <p><b>See whether it really woke up</b></p>
      <p>After you press Wake, the page follows the machine until it answers. If it stays silent for 2 minutes, the page says so and points you to the BIOS setting.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/add-device.png" alt="The Add device dialog on a phone: a search field and a list of machines found in the LAN with their names, addresses, and makers" width="100%">
      <p><b>Pick a machine, skip the MAC address</b></p>
      <p>The list shows the machines in your LAN with their names and makers. Search it, or scan the network when yours is missing. Choose one to save it.</p>
    </td>
  </tr>
</table>

- **Nothing else to run.** No container, no separate database, no runtime to install.
- **Your own sign-in.** It uses an OpenID Connect provider such as [Pocket ID](https://pocket-id.org),
  so there are no passwords to keep here.
- **Sees Windows too.** It asks with both `ping` and NetBIOS, as the Windows firewall can drop ping.

## Install

Needs a Linux machine with glibc, systemd, and `ping`, such as Debian or Ubuntu. It has to be in the same
LAN as the machines it wakes, since Wake-on-LAN packets do not cross routers. As root:

```sh
arch=x64 # or arm64
curl -fL "https://github.com/caru-ini/wol-webui/releases/latest/download/wol-webui-linux-$arch.tar.gz" | tar -xz
"wol-webui-linux-$arch/wol-webui" service install
```

`service install` asks for the address and the sign-in client, copies the binary to `/usr/local/bin`,
and starts it now and at every boot. To update, run the same commands with the new release: it asks
nothing again and keeps the devices.

`SHA256SUMS` in the release has the checksums.

### The sign-in client

`service install` shows the callback URL to register, `<APP_URL>/auth/callback`. In Pocket ID, add an
OIDC client:

- **Callback URL**: the one it shows, such as `http://192.168.1.10:3030/auth/callback`
- **Public client**: off, as wol-webui keeps the client secret on the server
- **PKCE**: on
- **Allowed user groups**: the groups that may use wol-webui

wol-webui has no list of its own: whoever Pocket ID lets sign in to this client can add, change, and
wake devices. Without a group, that is every user of your Pocket ID.

A session lasts 30 days, even if the person loses access in Pocket ID meanwhile.

### Settings

They are in `/etc/wol-webui.env`, which only root can read. After changing one, run
`systemctl restart wol-webui`. `journalctl -u wol-webui` shows its messages.

| Name                 | Default   | What                                                                 |
| -------------------- | --------- | -------------------------------------------------------------------- |
| `APP_URL`            | required  | Where browsers open it, without a path: `https://wol.example.com`    |
| `OIDC_ISSUER`        | required  | The provider's address                                               |
| `OIDC_CLIENT_ID`     | required  |                                                                      |
| `OIDC_CLIENT_SECRET` | required  |                                                                      |
| `HOST`               | `0.0.0.0` | The address to listen on; `127.0.0.1` behind a proxy on this machine |
| `PORT`               | `3030`    |                                                                      |

`service install` takes the required ones from the environment instead of asking when they are set there.

### Remove

```sh
wol-webui service uninstall         # keeps the settings and the devices
wol-webui service uninstall --purge # deletes them too
```

The database is in `/var/lib/wol-webui`.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/architecture-dark.png">
  <img src="docs/architecture.png" alt="Architecture diagram: a browser reaches Hono over HTTP or HTTPS inside the wol-webui binary, which runs on an always-on machine in the home LAN; Hono serves the React web UI, keeps devices and sessions in SQLite through Drizzle, signs people in with an OpenID Connect provider, sends a magic packet to a sleeping machine, and checks an awake one with ping and NetBIOS" width="100%">
</picture>

- **Waking** sends the magic packet three times to the device's address. With the default,
  255.255.255.255, the broadcast address of every network interface gets it as well.
- **Status** is asked every 30 seconds, and every 3 seconds for a device that is waking. A device is
  awake when it answers `ping` or a NetBIOS status query, which Windows can answer while its firewall
  drops ping. One that drops both never shows as online.
- **Adding a device** offers the machines in the kernel's ARP table that are not saved yet, with the name
  that NetBIOS or the router's DNS has for them, and the maker from the IEEE's list of MAC addresses.
  "Scan network" looks for more; opening the list does not scan.
- **Finding a device** takes its MAC address to the kernel's ARP table. When it is not there, wol-webui
  sends one small UDP datagram to each address of the local networks (up to /22), at most once every
  3 minutes for each missing device. "Scan network" does the same once.

## API

Every route needs the session cookie and answers 401 without it. Changes must come from `APP_URL`,
going by `Origin` or `Sec-Fetch-Site`. An error is `{ "error": "…" }`.

| Route                        | What                                                                     |
| ---------------------------- | ------------------------------------------------------------------------ |
| `GET /api/session`           | `{ user: { name, picture } }`                                            |
| `GET /api/neighbours`        | `{ neighbours, looking }`: machines in the LAN that are not saved yet    |
| `POST /api/neighbours/scan`  | Starts looking for more of them; 204                                     |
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

The diagram is made with [stack-diagram](https://github.com/caru-ini/stack-diagram).

To release, set the version in `package.json`, commit, and push the tag `v<version>`.

## License

[MIT](LICENSE). Each release has `THIRD_PARTY_NOTICES.md` with the licenses of what is in the binary.
