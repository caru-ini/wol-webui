// Prints the third-party notices for the release: the npm packages in the binary and in the web UI it
// serves, and the Bun runtime. Run it with the bun that compiles the binary, whose version it names.
import { readdir } from "node:fs/promises";
import { join } from "node:path";

import { z } from "zod";

const root = join(import.meta.dir, "..");

const licensesSchema = z.record(
  z.string(),
  z.array(
    z.object({ paths: z.array(z.string()), license: z.string(), homepage: z.string().optional() }),
  ),
);
const manifestSchema = z.object({ name: z.string(), version: z.string() });

const spdx = "https://raw.githubusercontent.com/spdx/license-list-data/v3.29.0/text";

const fetchText = async (url: string) => {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`${url}: ${response.status}`);
  }
  return response.text();
};

// A fence longer than any backtick run inside, so a license written in Markdown stays verbatim.
const fence = (text: string) => {
  const mark = "`".repeat(Math.max(2, ...Array.from(text.matchAll(/`+/g), (m) => m[0].length)) + 1);
  return `${mark}text\n${text.trimEnd()}\n${mark}`;
};

const licenseFiles = async (dir: string) =>
  (await readdir(dir, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && /^(licen[cs]e|copying|notice)/i.test(entry.name))
    .map((entry) => entry.name)
    .toSorted();

const npmPackages = async () => {
  const listed = Bun.spawnSync(["pnpm", "licenses", "list", "--prod", "--json"], {
    cwd: root,
    stderr: "inherit",
  });
  if (listed.exitCode !== 0) {
    throw new Error("pnpm licenses list failed");
  }
  const byKey = new Map<string, string>();
  for (const entries of Object.values(licensesSchema.parse(JSON.parse(listed.stdout.toString())))) {
    for (const entry of entries) {
      for (const dir of entry.paths) {
        const manifest = manifestSchema.parse(await Bun.file(join(dir, "package.json")).json());
        const key = `${manifest.name} ${manifest.version}`;
        if (byKey.has(key)) {
          continue;
        }
        const files = await licenseFiles(dir);
        const texts = await Promise.all(files.map((name) => Bun.file(join(dir, name)).text()));
        byKey.set(
          key,
          [
            `### ${key}`,
            `License: ${entry.license}${entry.homepage ? `. ${entry.homepage}` : ""}`,
            ...(texts.length > 0
              ? texts.map(fence)
              : [
                  "The package includes no license file; this is the standard text.",
                  fence(await fetchText(`${spdx}/${entry.license}.txt`)),
                ]),
          ].join("\n\n"),
        );
      }
    }
  }
  return [...byKey].toSorted(([a], [b]) => a.localeCompare(b)).map(([, text]) => text);
};

const bun = async () => {
  const source = `https://github.com/oven-sh/bun/tree/${Bun.revision}`;
  const [license, lgpl20, lgpl21] = await Promise.all([
    fetchText(`https://raw.githubusercontent.com/oven-sh/bun/${Bun.revision}/LICENSE.md`),
    fetchText(`${spdx}/LGPL-2.0-only.txt`),
    fetchText(`${spdx}/LGPL-2.1-only.txt`),
  ]);
  return [
    "## Bun",
    `The binary is built with \`bun build --compile\`, so it contains the Bun runtime, version ${Bun.version}. Its source is at ${source}. Bun is MIT-licensed and statically links the libraries its license lists below.`,
    "Bun statically links JavaScriptCore and WebKit under the GNU Library General Public License version 2, and tinycc under the GNU Lesser General Public License version 2.1. Bun's patched WebKit is at https://github.com/oven-sh/WebKit, and Bun's source above pins the commit it uses and explains how to build Bun with a changed WebKit. To run wol-webui on such a build, build wol-webui from its source with that bun. Both license texts follow Bun's license.",
    fence(license),
    "### GNU Library General Public License, version 2",
    fence(lgpl20),
    "### GNU Lesser General Public License, version 2.1",
    fence(lgpl21),
  ];
};

const { version } = manifestSchema.parse(await Bun.file(join(root, "package.json")).json());

const sections = [
  "# Third-party notices",
  `The wol-webui ${version} binary includes the following works. Their own license terms apply to them.`,
  ...(await bun()),
  "## npm packages",
  "These packages are bundled into the binary or into the web UI it serves.",
  ...(await npmPackages()),
];

process.stdout.write(`${sections.join("\n\n")}\n`);
