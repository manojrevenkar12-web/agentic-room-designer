import { AnimatePresence, motion } from "framer-motion";
import { useMemo, useState } from "react";
import type { Example } from "../../data/types";
import { Segmented } from "../../shared/Segmented";
import { motion as m } from "../../theme/tokens";
import { AgentTrace } from "../trace/AgentTrace";
import { RoomScene } from "./RoomScene";
import styles from "./RoomViewer.module.css";

const SHORT: Record<string, { label: string; hint: string }> = {
  model_alone: { label: "Model alone", hint: "one call per step" },
  single_agent: { label: "Single agent", hint: "tools + self-check" },
  platform: { label: "Agents + checks", hint: "this repo" },
};

const PRETTY: Record<string, string> = {
  coffee_table: "coffee table",
  tv_unit: "TV unit",
  floor_lamp: "floor lamp",
};

export function RoomViewer({ example }: { example: Example }) {
  const [design, setDesign] = useState(example.designs.find((d) => d.design === "model_alone")?.design ?? example.designs[0]!.design);
  const [focus, setFocus] = useState<string | null>(null);
  const current = example.designs.find((d) => d.design === design)!;
  const problems = current.items.filter((i) => i.problems.length || !i.delivered).length;
  const options = useMemo(() => example.designs.map((d) => ({ id: d.design, ...(SHORT[d.design] ?? { label: d.design, hint: "" }) })), [example]);
  const r = example.room;

  return (
    <section className={styles.section} aria-labelledby="fit-title">
      <div className={styles.intro}>
        <h1 id="fit-title" className={styles.title}>
          Will it fit?
        </h1>
        <p className={styles.lede}>
          One customer's {example.kind === "living" ? "living room" : example.kind}, one order in {example.brief.style} style for up to €{example.brief.budget.toLocaleString("en-US")}. Each
          design used the same product pages, phone scan and photos. The room shows what would really arrive: the real sizes, where each design put them.
        </p>
      </div>

      <Segmented label="Design" options={options} value={design} onChange={(id) => { setDesign(id); setFocus(null); }} />

      <div className={styles.stage}>
        <div className={styles.scene}>
          <RoomScene room={r} items={current.items} focus={focus} />
          <div className={styles.dims} aria-hidden="true">
            {(r.width / 100).toFixed(2)} × {(r.length / 100).toFixed(2)} m
          </div>
        </div>

        <aside className={styles.panel} aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={design}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0, transition: { duration: m.standard, ease: m.easeOut } }}
              exit={{ opacity: 0, transition: { duration: m.quick, ease: m.easeIn } }}
            >
              <p className={styles.verdict} data-ok={problems === 0}>
                {problems === 0 ? "Fits as planned" : `${problems} of ${current.items.length} pieces have a problem in the real room`}
              </p>
              <ul className={styles.items}>
                {current.items.map((it) => {
                  const bad = it.problems.length > 0 || !it.delivered;
                  return (
                    <li key={it.key}>
                      <button
                        type="button"
                        className={styles.item}
                        data-bad={bad}
                        onMouseEnter={() => setFocus(it.key)}
                        onMouseLeave={() => setFocus(null)}
                        onFocus={() => setFocus(it.key)}
                        onBlur={() => setFocus(null)}
                      >
                        <span className={styles.itemName}>{it.name}</span>
                        <span className={styles.itemNote}>
                          {!it.delivered
                            ? `Cannot get past the ${it.failedAt}`
                            : it.problems.length
                              ? it.problems.slice(0, 2).join("; ")
                              : PRETTY[it.category] ?? it.category.replace("_", " ")}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {current.flags.length > 0 && <p className={styles.flags}>Sent to a designer: {current.flags.join("; ")}</p>}
            </motion.div>
          </AnimatePresence>
        </aside>
      </div>

      <AgentTrace steps={current.trace} label={SHORT[design]?.label ?? design} />
    </section>
  );
}
