import { DotsThreeIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { parseResponse } from "hono/client";

import type { Device, DeviceStatus } from "@/shared/devices.ts";
import { Button } from "@/web/components/button.tsx";
import { Menu, MenuItem } from "@/web/components/menu.tsx";
import { Shape, type ShapeKind } from "@/web/components/shape.tsx";
import { api, errorMessage } from "@/web/lib/api.ts";
import { devicesQuery } from "@/web/lib/queries.ts";
import { useNow } from "@/web/lib/use-now.ts";

import { statusText } from "./status-text.ts";

import styles from "./device-row.module.css";

const SHAPES: Record<DeviceStatus, ShapeKind> = {
  offline: "circle",
  waking: "pentagon",
  online: "square",
  unanswered: "triangle",
};

type DeviceRowProps = {
  device: Device;
  onEdit: () => void;
  onRemove: () => void;
};

export function DeviceRow({ device, onEdit, onRemove }: DeviceRowProps) {
  const queryClient = useQueryClient();
  const wake = useMutation({
    mutationFn: () => parseResponse(api.devices[":id"].wake.$post({ param: { id: device.id } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: devicesQuery.queryKey }),
  });
  const canWake = device.status === "offline" || device.status === "unanswered";

  return (
    <li className={styles.row} data-status={device.status}>
      <Shape kind={SHAPES[device.status]} className={styles.mark} />
      <div className={styles.text}>
        <h2 className={styles.name}>{device.name}</h2>
        <p className={styles.status} role="status">
          {wake.isError ? errorMessage(wake.error) : <Status device={device} />}
        </p>
      </div>
      {canWake && (
        <span className={styles.wake}>
          <Button
            aria-label={`Wake ${device.name}`}
            disabled={wake.isPending}
            onClick={() => wake.mutate()}
          >
            Wake
          </Button>
        </span>
      )}
      <span className={styles.menu}>
        <Menu
          trigger={
            <Button variant="icon" aria-label={`More for ${device.name}`}>
              <DotsThreeIcon weight="bold" />
            </Button>
          }
        >
          <MenuItem onClick={onEdit}>
            <PencilSimpleIcon weight="bold" />
            Edit
          </MenuItem>
          <MenuItem tone="danger" onClick={onRemove}>
            <TrashIcon weight="bold" />
            Remove
          </MenuItem>
        </Menu>
      </span>
    </li>
  );
}

function Status({ device }: { device: Device }) {
  const text = statusText(device, useNow());
  // A screen reader hears that it is waking once, not every second.
  return device.status === "waking" ? (
    <>
      <span className={styles.spoken}>Waking up</span>
      <span aria-hidden>{text}</span>
    </>
  ) : (
    text
  );
}
