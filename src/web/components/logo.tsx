import { Shape } from "./shape.tsx";

import styles from "./logo.module.css";

export function Logo() {
  return (
    <span className={styles.logo}>
      <Shape kind="triangle" className={styles.triangle} />
      <Shape kind="circle" className={styles.circle} />
      <Shape kind="square" className={styles.square} />
      <span className={styles.name}>wol</span>
    </span>
  );
}
