import { Avatar } from "@base-ui/react/avatar";
import { SignOutIcon } from "@phosphor-icons/react";
import { useRef } from "react";

import type { SessionUser } from "@/shared/session.ts";

import { Button } from "./button.tsx";
import { Menu, MenuItem } from "./menu.tsx";

import styles from "./account-menu.module.css";

export function AccountMenu({ user }: { user: SessionUser }) {
  const form = useRef<HTMLFormElement>(null);

  return (
    <>
      <Menu
        trigger={
          <Button variant="icon" aria-label={`Signed in as ${user.name}`}>
            <Avatar.Root className={styles.avatar}>
              {user.picture && <Avatar.Image src={user.picture} alt="" className={styles.image} />}
              <Avatar.Fallback>{user.name.slice(0, 1).toUpperCase()}</Avatar.Fallback>
            </Avatar.Root>
          </Button>
        }
      >
        <p className={styles.name}>{user.name}</p>
        <MenuItem onClick={() => form.current?.submit()}>
          <SignOutIcon weight="bold" />
          Sign out
        </MenuItem>
      </Menu>
      <form ref={form} method="post" action="/auth/logout" hidden />
    </>
  );
}
