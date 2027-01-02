import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { parseResponse } from "hono/client";
import { useState } from "react";

import type { DeviceInput } from "@/shared/devices.ts";
import type { Neighbour } from "@/shared/neighbours.ts";
import { Button } from "@/web/components/button.tsx";
import { TextField } from "@/web/components/field.tsx";
import { Shape } from "@/web/components/shape.tsx";
import { api, errorMessage } from "@/web/lib/api.ts";
import { neighboursQuery } from "@/web/lib/queries.ts";

import styles from "./device-picker.module.css";

const describe = ({ ip, name, maker }: Neighbour) => (name && maker ? `${ip}, ${maker}` : ip);

type DevicePickerProps = {
  /** An empty choice asks for the MAC address by hand. */
  onChoose: (found?: Pick<DeviceInput, "name" | "mac">) => void;
};

export function DevicePicker({ onChoose }: DevicePickerProps) {
  const queryClient = useQueryClient();
  const { data, error: listError } = useQuery(neighboursQuery);
  const scan = useMutation({
    mutationFn: () => parseResponse(api.neighbours.scan.$post()),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: neighboursQuery.queryKey }),
  });
  const [search, setSearch] = useState("");

  const error = scan.error ?? listError;
  const looking = scan.isPending || (data?.looking ?? !listError);
  const neighbours = data?.neighbours ?? [];
  const wanted = search.trim().toLowerCase();
  const shown = neighbours.filter(({ name, maker, ip, mac }) =>
    [name, maker, ip, mac].some((text) => text?.toLowerCase().includes(wanted)),
  );

  return (
    <>
      <p className={styles.intro}>
        These machines were on lately. If yours is missing, turn it on and scan.
      </p>
      {neighbours.length > 0 && (
        <div className={styles.search}>
          <TextField
            name="search"
            label="Search"
            placeholder="Name, maker, or address"
            value={search}
            onValueChange={setSearch}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
      )}
      <ul className={styles.list} aria-busy={looking}>
        {shown.map((neighbour) => (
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
      {neighbours.length > 0 && shown.length === 0 && (
        <p className={styles.none} role="status">
          No machine matches.
        </p>
      )}
      {looking && (
        <p className={styles.looking} role="status">
          <Shape kind="pentagon" />
          Looking for machines…
        </p>
      )}
      {error && <p role="alert">{errorMessage(error)}</p>}
      <div className={styles.actions}>
        <Button variant="outline" disabled={looking} onClick={() => scan.mutate()}>
          Scan network
        </Button>
        <Button variant="outline" onClick={() => onChoose()}>
          Enter a MAC address
        </Button>
      </div>
    </>
  );
}
