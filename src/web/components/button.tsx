import { Button as ButtonPrimitive } from "@base-ui/react/button";

import styles from "./button.module.css";

type ButtonProps = Omit<ButtonPrimitive.Props, "className"> & {
  variant?: "primary" | "outline" | "ghost" | "danger" | "icon";
};

export function Button({ variant = "primary", type = "button", ...props }: ButtonProps) {
  return (
    <ButtonPrimitive type={type} data-variant={variant} className={styles.button} {...props} />
  );
}

export function ButtonLink({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} data-variant="primary" className={styles.button}>
      {children}
    </a>
  );
}
