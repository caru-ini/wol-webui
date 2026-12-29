import { useQuery } from "@tanstack/react-query";

import type { DeviceInput } from "@/shared/devices.ts";
import type { Neighbour } from "@/shared/neighbours.ts";
import { Button } from "@/web/components/button.tsx";
import { Shape } from "@/web/components/shape.tsx";
import { errorMessage } from "@/web/lib/api.ts";
import { neighboursQuery } from "@/web/lib/queries.ts";

import styles from "./device-picker.module.css";

const describe = ({ ip, name, maker }: Neighbour) => (name && maker ? `${ip}, ${maker}` : ip);

type DevicePickerProps = {
  /** An empty choice asks for the MAC address by hand. */
  onChoose: (found?: Pick<DeviceInput, "name" | "mac">) => void;
};

export function DevicePicker({ onChoose }: DevicePickerProps) {
  const { data, error } = useQuery(neighboursQuery);
  const looking = data?.looking ?? !error;

  return (
    <>
      <p className={styles.intro}>
        These machines are on right now. If yours is missing, turn it on first.
      </p>
      <ul className={styles.list} aria-busy={looking}>
        {data?.neighbours.map((neighbour) => (
          <li key={neighbour.mac}>
            <button
              type="button"
              className={styles.choice}
              onClick={() => onChoose({ name: neighbour.name ?? "", mac: neighbour.mac })}
            >
              <span className={styles.name}>
                {neighbour.name ?? neighbour.maker ?? "Unknown maker"}
              </span>
              <span className={styles.detail}>{describe(neighbour)}</span>
            </button>
          </li>
        ))}
      </ul>
      {looking && (
        <p className={styles.looking} role="status">
          <Shape kind="pentagon" />
          Looking for machines…
        </p>
      )}
      {error && <p role="alert">{errorMessage(error)}</p>}
      <div className={styles.manual}>
        <Button variant="outline" onClick={() => onChoose()}>
          Enter a MAC address
        </Button>
      </div>
    </>
  );
}
