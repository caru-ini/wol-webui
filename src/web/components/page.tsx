import type { ReactNode } from "react";

import { Logo } from "./logo.tsx";

import styles from "./page.module.css";

type PageProps = {
  account?: ReactNode;
  children: ReactNode;
};

export function Page({ account, children }: PageProps) {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Logo />
        {account}
      </header>
      <main className={styles.main}>{children}</main>
    </div>
  );
}

type NoticeProps = {
  title: string;
  description?: string;
  children?: ReactNode;
};

/** A panel in place of the list, for when there is no list to show. */
export function Notice({ title, description, children }: NoticeProps) {
  return (
    <section className={styles.notice}>
      <h1 className={styles.title}>{title}</h1>
      {description && <p>{description}</p>}
      {children}
    </section>
  );
}
