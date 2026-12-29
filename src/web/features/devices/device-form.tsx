import { Collapsible } from "@base-ui/react/collapsible";
import { Form } from "@base-ui/react/form";
import { CaretDownIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DetailedError, parseResponse } from "hono/client";
import { useState } from "react";

import {
  DEFAULT_WAKE_PORT,
  type Device,
  type DeviceInput,
  LIMITED_BROADCAST,
  deviceInputSchema,
} from "@/shared/devices.ts";
import { Button } from "@/web/components/button.tsx";
import { DialogActions } from "@/web/components/dialog.tsx";
import { TextField } from "@/web/components/field.tsx";
import { api, errorMessage } from "@/web/lib/api.ts";
import { devicesQuery } from "@/web/lib/queries.ts";

import styles from "./device-form.module.css";

type DeviceFormProps = {
  /** Changes this device; without one the form adds a new device. */
  device?: Device;
  /** Fills in a new device from a machine found on the network. */
  found?: Pick<DeviceInput, "name" | "mac">;
  onDone: () => void;
};

export function DeviceForm({ device, found, onDone }: DeviceFormProps) {
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [advanced, setAdvanced] = useState(
    device !== undefined &&
      (device.address !== LIMITED_BROADCAST || device.port !== DEFAULT_WAKE_PORT),
  );
  const save = useMutation({
    mutationFn: (json: DeviceInput) =>
      device
        ? parseResponse(api.devices[":id"].$put({ param: { id: device.id }, json }))
        : parseResponse(api.devices.$post({ json })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: devicesQuery.queryKey });
      onDone();
    },
    onError: (error) => {
      if (error instanceof DetailedError && error.statusCode === 409) {
        setErrors({ mac: errorMessage(error) });
      }
    },
  });

  const submit = (values: Form.Values) => {
    const input = deviceInputSchema.safeParse({ ...values, port: Number(values.port) });
    if (input.success) {
      setErrors({});
      save.mutate(input.data);
      return;
    }
    const invalid = Object.fromEntries(
      input.error.issues.map(({ path, message }) => [String(path[0]), message]),
    );
    setErrors(invalid);
    setAdvanced((open) => open || "address" in invalid || "port" in invalid);
  };

  return (
    <Form className={styles.form} errors={errors} onFormSubmit={submit}>
      <TextField
        name="name"
        label="Name"
        defaultValue={device?.name ?? found?.name}
        autoComplete="off"
        autoFocus={!found?.name}
      />
      <TextField
        name="mac"
        label="MAC address"
        hint={
          found
            ? "Filled in from the machine you chose"
            : "In the network settings of the machine you want to wake"
        }
        defaultValue={device?.mac ?? found?.mac}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
      />
      <Collapsible.Root open={advanced} onOpenChange={setAdvanced}>
        <Collapsible.Trigger className={styles.trigger}>
          <CaretDownIcon weight="bold" />
          Advanced
        </Collapsible.Trigger>
        <Collapsible.Panel keepMounted className={styles.panel}>
          <div className={styles.advanced}>
            <TextField
              name="address"
              label="Send to"
              hint="Broadcast address"
              defaultValue={device?.address ?? LIMITED_BROADCAST}
              inputMode="decimal"
              autoComplete="off"
            />
            <TextField
              name="port"
              label="Port"
              defaultValue={device?.port ?? DEFAULT_WAKE_PORT}
              inputMode="numeric"
              autoComplete="off"
            />
          </div>
        </Collapsible.Panel>
      </Collapsible.Root>
      {save.isError && !errors.mac && (
        <p role="alert" className={styles.error}>
          {errorMessage(save.error)}
        </p>
      )}
      <DialogActions>
        <Button type="submit" disabled={save.isPending}>
          {device ? "Save" : "Add device"}
        </Button>
      </DialogActions>
    </Form>
  );
}
