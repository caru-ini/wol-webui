import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { signInErrorSchema } from "@/shared/session.ts";
import { SignInPage } from "@/web/features/session/sign-in-page.tsx";

export const Route = createFileRoute("/signin")({
  validateSearch: z.object({ error: signInErrorSchema.optional().catch(undefined) }),
  component: SignInRoute,
});

function SignInRoute() {
  return <SignInPage error={Route.useSearch().error} />;
}
