import type { Results as R, Summary } from "../../data/types";
import styles from "./Results.module.css";

const fmt = (x: number, d = 1) => x.toFixed(d);

const SHORT: Record<string, string> = {
  model_alone: "Model alone",
  model_alone_frontier: "Model alone, frontier model",
  single_agent: "Single agent with a self-check",
  platform: "Agents + code checks",
};
const short = (s: Summary) => SHORT[s.design] ?? s.label;
const eur = (x: number) => `€${Math.round(x).toLocaleString("en-US")}`;

function Bars({ rows, field, unit, title, note }: { rows: Summary[]; field: string; unit: "%" | "€"; title: string; note: string }) {
  // headroom so the longest bar leaves space for its label
  const max = Math.max(...rows.map((r) => r.mean[field] ?? 0), 1e-9) * 1.3;
  return (
    <figure className={styles.figure}>
      <figcaption>
        <h3 className={styles.figTitle}>{title}</h3>
        <p className={styles.figNote}>{note}</p>
      </figcaption>
      <div className={styles.bars} role="list">
        {rows.map((r) => {
          const v = r.mean[field] ?? 0;
          const sd = r.sd[field] ?? 0;
          const text = unit === "%" ? `${fmt(v)}%` : eur(v);
          return (
            <div key={r.design} className={styles.row} role="listitem" title={`${r.label}: ${text} ± ${unit === "%" ? `${fmt(sd)} points` : eur(sd)} across seeds`}>
              <span className={styles.rowLabel} data-platform={r.group === "platform"}>
                {short(r)}
              </span>
              <span className={styles.track}>
                <span className={styles.bar} data-platform={r.group === "platform"} style={{ width: `${Math.max(0.6, (v / max) * 100)}%` }} />
                <span className={styles.value}>{text}</span>
              </span>
            </div>
          );
        })}
      </div>
    </figure>
  );
}

const COLUMNS: Array<{ key: string; label: string; f: (s: Summary) => string }> = [
  { key: "invalidPct", label: "Fail in the real room", f: (s) => `${fmt(s.mean.invalidPct!)}%` },
  { key: "escapedPct", label: "Shown to the customer and wrong", f: (s) => `${fmt(s.mean.escapedPct!)}%` },
  { key: "reviewPct", label: "Sent to a designer", f: (s) => `${fmt(s.mean.reviewPct!)}%` },
  { key: "fit", label: "Returns and failed deliveries per 100", f: (s) => fmt(s.mean.fitReturnsPer100! + s.mean.failedDeliveriesPer100!) },
  { key: "mustCoveragePct", label: "Must-haves placed", f: (s) => `${fmt(s.mean.mustCoveragePct!)}%` },
  { key: "styleMatchPct", label: "Style match", f: (s) => `${fmt(s.mean.styleMatchPct!)}%` },
  { key: "photos", label: "Extra photos per room", f: (s) => fmt(s.mean.customerPhotosPerDesign!, 2) },
  { key: "cost", label: "Model cost per design", f: (s) => `€${fmt(s.mean.modelCostPerDesignEur!, 3)}` },
];

export function Results({ data }: { data: R }) {
  const held = data.heldout;
  const main = held.summary.filter((s) => s.group !== "ablation");
  const ablations = held.summary.filter((s) => s.group !== "baseline");
  const P = held.summary.find((s) => s.design === "platform");
  const A = held.summary.find((s) => s.design === "model_alone");
  const rooms = held.seeds.length * held.homesPerSeed;
  return (
    <section className={styles.section} aria-labelledby="numbers">
      <div className={styles.head}>
        <h2 id="numbers" className={styles.h2}>
          {rooms} rooms nobody tuned for
        </h2>
        <p>
          Ten held-out seeds, each a new catalogue, a new web of product pages and forty new homes, run once and locked. Every design met the same products, pages, rooms
          and customers. Numbers are means across seeds.
        </p>
      </div>

      <div className={styles.charts}>
        <Bars rows={main} field="escapedPct" unit="%" title="Designs a customer sees that are wrong in the real room" note="Lower is better. Designs sent to a person first are not counted." />
        <Bars
          rows={main}
          field="costPer1000DesignsEur"
          unit="€"
          title="What 1,000 designs cost"
          note="Returns and failed deliveries, designer review time and model calls, at the assumed prices in config/costs.yaml."
        />
      </div>

      {P && A && (
        <p className={styles.takeaway}>
          The model alone is fast and cheap per call, but {fmt(A.mean.escapedPct!, 0)}% of its designs would not work in the room they were made for. With the agents
          checking each other in code, that falls to {fmt(P.mean.escapedPct!)}%, for {fmt(P.mean.customerPhotosPerDesign!, 1)} extra photos per room and{" "}
          {fmt(P.mean.reviewPct!, 0)}% of designs reviewed by a person.
        </p>
      )}

      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <caption>What each part of the platform is worth: the full system and the same system with one part switched off.</caption>
          <thead>
            <tr>
              <th scope="col">Design</th>
              {COLUMNS.map((c) => (
                <th scope="col" key={c.key}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...main.filter((s) => s.group === "baseline"), ...ablations].map((s) => (
              <tr key={s.design} data-platform={s.group === "platform"}>
                <th scope="row">{s.label}</th>
                {COLUMNS.map((c) => (
                  <td key={c.key}>{c.f(s)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className={styles.catalog}>
        <h2 className={styles.h2}>The catalogue it learns from</h2>
        <p>
          The ingestion agent searches the web for each product, reads every matching page into a schema that allows "not stated", repairs inches read as centimetres
          and swapped width and depth, and trusts a size only when independent sites agree or the maker states it. 3D assets are built only from checked sizes.
        </p>
        <dl className={styles.stats}>
          {main.map((s) => (
            <div key={s.design} data-platform={s.group === "platform"}>
              <dt>{short(s)}</dt>
              <dd>
                <span className={styles.big}>{fmt(s.mean.wrongDimsPct!)}%</span> of usable records off by more than 2 cm
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <aside className={styles.limits}>
        <h2 className={styles.h3}>What this is and is not</h2>
        <p>
          Everything here is simulated: products, web pages, homes, scans, photos and the model's mistakes have rates set in config/world.yaml, not measured at a real
          company. The agents never see that file or the truth; only the evaluation does. A live Claude adapter runs the text tasks; photo reading runs on the simulated
          model. Code {held.code}, config {held.config}.
        </p>
      </aside>
    </section>
  );
}
