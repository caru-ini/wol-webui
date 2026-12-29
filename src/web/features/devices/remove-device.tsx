import { useMutation, useQueryClient } from "@tanstack/react-query";
import { parseResponse } from "hono/client";

import type { Device } from "@/shared/devices.ts";
import { Button } from "@/web/components/button.tsx";
import { DialogActions } from "@/web/components/dialog.tsx";
import { api, errorMessage } from "@/web/lib/api.ts";
import { devicesQuery } from "@/web/lib/queries.ts";

export function RemoveDevice({ device, onDone }: { device: Device; onDone: () => void }) {
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => parseResponse(api.devices[":id"].$delete({ param: { id: device.id } })),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: devicesQuery.queryKey });
      onDone();
    },
  });

  return (
    <>
      <p>You can add it again with its MAC address, {device.mac}.</p>
      {remove.isError && <p role="alert">{errorMessage(remove.error)}</p>}
      <DialogActions>
        <Button variant="danger" disabled={remove.isPending} onClick={() => remove.mutate()}>
          Remove
        </Button>
      </DialogActions>
    </>
  );
}
