import { PlusIcon } from "@phosphor-icons/react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { useState } from "react";

import type { Device, DeviceInput } from "@/shared/devices.ts";
import { AccountMenu } from "@/web/components/account-menu.tsx";
import { Button } from "@/web/components/button.tsx";
import { Dialog } from "@/web/components/dialog.tsx";
import { Notice, Page } from "@/web/components/page.tsx";
import { devicesQuery, sessionQuery } from "@/web/lib/queries.ts";

import { DeviceForm } from "./device-form.tsx";
import { DevicePicker } from "./device-picker.tsx";
import { DeviceRow } from "./device-row.tsx";
import { RemoveDevice } from "./remove-device.tsx";

import styles from "./devices-page.module.css";

export function DevicesPage() {
  const { data: user } = useSuspenseQuery(sessionQuery);
  const { data: devices, isRefetchError } = useSuspenseQuery(devicesQuery);

  return (
    <Page account={<AccountMenu user={user} />}>
      {isRefetchError && (
        <p role="alert" className={styles.stale}>
          Can't reach wol. What you see may be out of date.
        </p>
      )}
      {devices.length === 0 ? (
        <Notice title="No devices yet" description="Add the machine you want to wake from here.">
          <AddDevice variant="primary" />
        </Notice>
      ) : (
        <>
          <h1 className={styles.heading}>Devices</h1>
          <DeviceList devices={devices} />
          <AddDevice variant="outline" />
        </>
      )}
    </Page>
  );
}

function DeviceList({ devices }: { devices: Device[] }) {
  // The device stays while its dialog fades out.
  const [target, setTarget] = useState<{ device: Device; action: "edit" | "remove" }>();
  const [open, setOpen] = useState(false);
  const act = (device: Device, action: "edit" | "remove") => {
    setTarget({ device, action });
    setOpen(true);
  };
  const close = () => setOpen(false);

  return (
    <>
      <ul className={styles.list}>
        {devices.map((device) => (
          <DeviceRow
            key={device.id}
            device={device}
            onEdit={() => act(device, "edit")}
            onRemove={() => act(device, "remove")}
          />
        ))}
      </ul>
      {target && (
        <Dialog
          title={target.action === "edit" ? "Edit device" : `Remove ${target.device.name}?`}
          open={open}
          onOpenChange={setOpen}
        >
          {target.action === "edit" ? (
            <DeviceForm device={target.device} onDone={close} />
          ) : (
            <RemoveDevice device={target.device} onDone={close} />
          )}
        </Dialog>
      )}
    </>
  );
}

function AddDevice({ variant }: { variant: "primary" | "outline" }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <PlusIcon weight="bold" />
        Add device
      </Button>
      <Dialog title="Add device" open={open} onOpenChange={setOpen}>
        <AddDeviceSteps onDone={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

function AddDeviceSteps({ onDone }: { onDone: () => void }) {
  const [step, setStep] = useState<{ found?: Pick<DeviceInput, "name" | "mac"> }>();

  return step ? (
    <DeviceForm found={step.found} onDone={onDone} />
  ) : (
    <DevicePicker onChoose={(found) => setStep({ found })} />
  );
}
