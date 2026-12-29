/** Where to go after signing in: `next` when it is on this origin, the start page otherwise. */
export const resolveNext = (next: string | undefined, origin: string) => {
  const url = URL.parse(next ?? "/", origin);
  // Absolute, since a path such as //example.com is another site when it stands alone.
  return url?.origin === origin ? url.href : `${origin}/`;
};
