# 2. A simulated world with its own truth, and held-out seeds run once

## Context
To compare designs we need to know the right answer: the real size of each product and room, and the real way in. No public dataset has that for furniture pages, phone scans and stairwells.

## Decision
`src/world` generates catalogues, web pages with typical errors, homes, scans, photos and customer answers from a seed, and keeps the truth. A simulated model in the world reads pages and photos with configurable error rates. Agents see none of this except through `Environment` and `Model`. Every design meets the same world. Dev seeds are for development; held-out seeds are run once and their results are locked by sha256.

## Consequences
Numbers depend on the assumed rates in `config/world.yaml`; they show how the designs compare under those assumptions, not what a real company would measure. The rates are in one file so anyone can change them and rerun on dev seeds.
