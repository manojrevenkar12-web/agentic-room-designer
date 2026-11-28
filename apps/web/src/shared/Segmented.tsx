import { motion } from "framer-motion";
import styles from "./Segmented.module.css";

export interface Option {
  id: string;
  label: string;
  hint?: string;
}

export function Segmented({ options, value, onChange, label }: { options: Option[]; value: string; onChange: (id: string) => void; label: string }) {
  return (
    <div className={styles.group} role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button key={o.id} type="button" role="radio" aria-checked={on} className={styles.option} data-on={on} onClick={() => onChange(o.id)}>
            {on && <motion.span layoutId={`seg-${label}`} className={styles.thumb} transition={{ duration: 0.28, ease: [0.4, 0, 0.2, 1] }} />}
            <span className={styles.text}>
              {o.label}
              {o.hint && <span className={styles.hint}>{o.hint}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
