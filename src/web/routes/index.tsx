import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";

import { Button } from "@/web/components/button.tsx";
import { Notice, Page } from "@/web/components/page.tsx";
import { DevicesPage } from "@/web/features/devices/devices-page.tsx";
import { errorMessage, isSignedOut } from "@/web/lib/api.ts";
import { devicesQuery, sessionQuery } from "@/web/lib/queries.ts";

export const Route = createFileRoute("/")({
  loader: async ({ context: { queryClient } }) => {
    try {
      await Promise.all([
        queryClient.ensureQueryData(sessionQuery),
        queryClient.ensureQueryData(devicesQuery),
      ]);
    } catch (error) {
      if (isSignedOut(error)) {
        throw redirect({ href: "/auth/login", reloadDocument: true });
      }
      throw error;
    }
  },
  component: DevicesPage,
  errorComponent: LoadError,
});

function LoadError({ error }: { error: unknown }) {
  const router = useRouter();
  return (
    <Page>
      <Notice title="Can't load your devices" description={errorMessage(error)}>
        <Button onClick={() => router.invalidate()}>Try again</Button>
      </Notice>
    </Page>
  );
}
