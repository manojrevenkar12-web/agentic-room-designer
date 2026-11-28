# Repeatable tasks

## Investigate a failure
1. Run `npm run eval:dev` and find the design and metric in `reports/dev.json`.
2. Reproduce one room: `npm run ard -- design --seed 2 --home h2-14` prints every agent step.
3. Fix the agent, add a test that fails before the fix, run `npm test` and `npm run eval:dev` again.
4. Never use held-out seeds for this.

## Check one product's ingestion
`npm run ard -- ingest --seed 3 --sku f3-0-v0` prints the record, its sources and why it was trusted or not.

## Add a product category
1. Add it to `CATEGORIES` in `src/core/types.ts`, give it an asset in `src/core/assets.ts` and a plausible range in `config/platform.yaml`.
2. Give the world a size spec in `src/world/products.ts`.
3. `npm test` checks the asset is exactly the product's size.

## Compare a new design
Add a `DesignSpec` to `src/eval/designs.ts` (a baseline option set or a platform ablation), then `npm run eval:dev`.

## Try the live model on product pages
Set `ANTHROPIC_API_KEY` and use `AnthropicModel` from `src/agents/anthropicModel.ts` as the `Model` for `ingest`. Photo tasks stay on the simulated model.

## Regenerate the report
`npm run report` rewrites the README block, `reports/RESULTS.md` and `apps/web/public/data`.
