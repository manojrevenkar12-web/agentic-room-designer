import styles from "./TapeRule.module.css";

/** A tape measure across the top of the page: the product is about centimetres. */
export function TapeRule({ cm = 500 }: { cm?: number }) {
  const ticks = Array.from({ length: cm / 10 + 1 }, (_, i) => i * 10);
  return (
    <div className={styles.tape} aria-hidden="true">
      <svg viewBox={`0 0 ${cm} 22`} preserveAspectRatio="none" className={styles.svg}>
        {ticks.map((t) => (
          <line key={t} x1={t} x2={t} y1={0} y2={t % 100 === 0 ? 14 : t % 50 === 0 ? 10 : 6} />
        ))}
      </svg>
      <div className={styles.numbers}>
        {ticks
          .filter((t) => t % 100 === 0 && t > 0 && t < cm)
          .map((t) => (
            <span key={t} style={{ left: `${(t / cm) * 100}%` }}>
              {t / 100} m
            </span>
          ))}
      </div>
    </div>
  );
}
