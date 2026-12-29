import { z } from "zod";

export type SessionUser = {
  name: string;
  picture: string | null;
};

/** What `/signin?error=` holds when a sign-in did not finish. */
export const signInErrorSchema = z.enum(["unreachable", "denied", "expired", "failed"]);

export type SignInError = z.infer<typeof signInErrorSchema>;
