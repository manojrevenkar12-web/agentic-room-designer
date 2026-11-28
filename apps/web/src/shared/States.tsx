import styles from "./States.module.css";

export function Skeleton({ height, label }: { height: number | string; label: string }) {
  return <div className={styles.skeleton} style={{ height }} role="status" aria-label={label} />;
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className={styles.error} role="alert">
      <p>Could not load the results: {message}.</p>
      <p>Check that `npm run report` has written apps/web/public/data, then try again.</p>
      <button type="button" className={styles.button} onClick={onRetry}>
        Load again
      </button>
    </div>
  );
}

export function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className={styles.empty}>{children}</div>;
}
