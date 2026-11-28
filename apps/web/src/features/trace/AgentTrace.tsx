import type { TraceStep } from "../../data/types";
import styles from "./AgentTrace.module.css";

const NAMES: Record<string, string> = {
  room: "Room agent",
  stylist: "Stylist",
  budget: "Budget",
  fit: "Will it fit?",
  planner: "Planner",
  solver: "Layout solver",
  repair: "Repair",
  review: "Review",
};

/** What each agent did, in order. A real sequence, so the steps are numbered. */
export function AgentTrace({ steps, label }: { steps: TraceStep[]; label: string }) {
  if (steps.length === 0) return null;
  return (
    <div className={styles.wrap}>
      <h2 className={styles.heading}>How {label.toLowerCase()} got there</h2>
      <ol className={styles.list}>
        {steps.map((s, i) => (
          <li key={`${s.agent}-${i}`} className={styles.step}>
            <span className={styles.agent}>{NAMES[s.agent] ?? s.agent}</span>
            <span className={styles.action}>{s.action}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
