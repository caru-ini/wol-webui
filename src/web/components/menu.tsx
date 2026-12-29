import { Menu as MenuPrimitive } from "@base-ui/react/menu";
import type { ReactElement, ReactNode } from "react";

import styles from "./menu.module.css";

type MenuProps = {
  trigger: ReactElement;
  children: ReactNode;
};

export function Menu({ trigger, children }: MenuProps) {
  return (
    <MenuPrimitive.Root>
      <MenuPrimitive.Trigger render={trigger} />
      <MenuPrimitive.Portal>
        <MenuPrimitive.Positioner align="end" sideOffset={6} className={styles.positioner}>
          <MenuPrimitive.Popup className={styles.popup}>{children}</MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

type MenuItemProps = {
  tone?: "danger";
  onClick: () => void;
  children: ReactNode;
};

export function MenuItem({ tone, onClick, children }: MenuItemProps) {
  return (
    <MenuPrimitive.Item data-tone={tone} onClick={onClick} className={styles.item}>
      {children}
    </MenuPrimitive.Item>
  );
}
