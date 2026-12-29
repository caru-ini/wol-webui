import { Field as FieldPrimitive } from "@base-ui/react/field";

import styles from "./field.module.css";

type TextFieldProps = Omit<FieldPrimitive.Control.Props, "className"> & {
  name: string;
  label: string;
  hint?: string;
};

export function TextField({ name, label, hint, ...props }: TextFieldProps) {
  return (
    <FieldPrimitive.Root name={name} className={styles.field}>
      <FieldPrimitive.Label className={styles.label}>{label}</FieldPrimitive.Label>
      <FieldPrimitive.Control className={styles.input} {...props} />
      {hint && (
        <FieldPrimitive.Description className={styles.hint}>{hint}</FieldPrimitive.Description>
      )}
      <FieldPrimitive.Error className={styles.error} />
    </FieldPrimitive.Root>
  );
}
