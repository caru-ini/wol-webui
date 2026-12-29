import { execFile } from "node:child_process";

let warned = false;

/** Whether `ip` answers one ICMP echo within a second. */
export const ping = (ip: string) =>
  new Promise<boolean>((resolve) => {
    execFile("ping", ["-c", "1", "-W", "1", ip], (error, _stdout, stderr) => {
      // 1 is ping's code for no answer; anything else means that ping itself does not work here.
      if (error && error.code !== 1 && !warned) {
        warned = true;
        console.error(
          `Devices that answer only ping will show as offline, as it failed: ${stderr || error.message}`,
        );
      }
      resolve(!error);
    });
  });
