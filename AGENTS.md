# AGENTS.md

Rules for anyone (person or coding agent) changing this repository.

## Invariants

1. **Agents never see the truth.** Code under `src/agents` talks to the world only through `Environment` and `Model` in `src/core/env.ts`. It never imports `src/world` or `src/eval` and never reads `config/world.yaml`. `test/invariants.test.ts` checks this.
2. **The model reads, code decides.** A model may read pages and photos, choose products and suggest walls. Every size, position and delivery verdict that reaches a customer passes a code check (`catalogAgent`, `layout`, `fitAgent`, `checkLayout`). Do not let a model's number reach a design unchecked.
3. **Uncertain means careful.** When a measurement is uncertain, the agents widen margins or ask the customer for one photo. They do not guess.
4. **3D assets come only from checked sizes** (`verified` or `single_source` from the maker).
5. **Held-out seeds are run once.** `npm run eval:heldout` refuses to run again once `reports/heldout.lock` exists. Never change code or settings to improve held-out numbers. Study failures on dev seeds (`npm run eval:dev`).
6. **Reports are generated.** `reports/*.json`, `reports/RESULTS.md`, the README block between the `results` markers and `apps/web/public/data` are written by `npm run report`. Do not edit them by hand.
7. **Settings live in `config/`**: `world.yaml` (simulation, evaluation only), `platform.yaml` (agents), `costs.yaml` (reports).

## Commands

```bash
npm ci
npm test               # unit, agent, invariant and evaluation tests (seconds)
npm run typecheck && npm run lint
npm run smoke          # all designs on one fresh seed
npm run eval:dev       # dev seeds 1-5, then the report
npm run report         # regenerate README results, RESULTS.md and web data
npm run lock:check     # held-out results unchanged since their one run
npm run web:dev        # dashboard and 3D viewer
```

## Conventions

- TypeScript, strict, ES modules, Biome for lint and format.
- Lengths in centimetres, money in euros.
- Commits are authored by Manoj Kumar Prakash with Claude as co-author.
