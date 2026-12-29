import type { SignInError } from "@/shared/session.ts";
import { ButtonLink } from "@/web/components/button.tsx";
import { Notice, Page } from "@/web/components/page.tsx";

const ERRORS: Record<SignInError, string> = {
  unreachable: "The sign-in service did not answer. Try again in a moment.",
  denied: "Your account may not use wol. Ask the person who runs it.",
  expired: "That took too long. Sign in again.",
  failed: "Signing in did not work. Try again.",
};

export function SignInPage({ error }: { error?: SignInError }) {
  return (
    <Page>
      <Notice
        title={error ? "Not signed in" : "Signed out"}
        description={error ? ERRORS[error] : "Sign in to wake your machines."}
      >
        <ButtonLink href="/auth/login">Sign in</ButtonLink>
      </Notice>
    </Page>
  );
}
