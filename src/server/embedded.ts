import { existsSync } from "node:fs";
import { join } from "node:path";

/** Whether this runs from the built binary, whose files Bun mounts under /$bunfs. */
export const isCompiled = import.meta.dirname.startsWith("/$bunfs");

/** A directory `--asset` puts next to the bundled entry, or its place in the repository. */
export const embeddedDir = (name: string, fromSource: string) =>
  [join(import.meta.dirname, name), join(import.meta.dirname, fromSource)].find((dir) =>
    existsSync(dir),
  ) ?? null;
