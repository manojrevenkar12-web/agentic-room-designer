import type { Example, Results as ResultsData } from "../data/types";
import { useJson } from "../data/useJson";
import { Results } from "../features/results/Results";
import { RoomViewer } from "../features/room-viewer/RoomViewer";
import { EmptyState, ErrorState, Skeleton } from "../shared/States";
import { TapeRule } from "../shared/TapeRule";
import styles from "./App.module.css";

export function App() {
  const example = useJson<Example>("data/example.json");
  const results = useJson<ResultsData>("data/results.json");
  return (
    <>
      <header>
        <TapeRule />
        <nav className={styles.nav}>
          <span className={styles.brand}>agentic-room-designer</span>
          <a href="https://github.com/manojrevenkar12-web/agentic-room-designer">Source on GitHub</a>
        </nav>
      </header>
      <main className={styles.main}>
        {example.status === "loading" && (
          <div className={styles.stack}>
            <Skeleton height={120} label="Loading the example room" />
            <Skeleton height={460} label="Loading the 3D view" />
          </div>
        )}
        {example.status === "error" && <ErrorState message={example.message} onRetry={example.retry} />}
        {example.status === "empty" && (
          <EmptyState>
            <p>No example room yet. Run `npm run eval:heldout` once, then `npm run report`, and reload.</p>
          </EmptyState>
        )}
        {example.status === "ready" && <RoomViewer example={example.data} />}

        {results.status === "loading" && <Skeleton height={360} label="Loading the results" />}
        {results.status === "error" && <ErrorState message={results.message} onRetry={results.retry} />}
        {results.status === "empty" && (
          <EmptyState>
            <p>No results yet. Run `npm run eval:dev` and `npm run eval:heldout`, then `npm run report`.</p>
          </EmptyState>
        )}
        {results.status === "ready" && <Results data={results.data} />}
      </main>
    </>
  );
}
