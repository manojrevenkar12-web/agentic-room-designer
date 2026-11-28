# 3. When a product size is trusted

## Decision
- Search, keep only pages whose title names the brand and family; set aside pages for another size of the family and pages that do not say which size they describe when the family has several.
- Extract with a schema that allows "not stated".
- Normalise units; when values are only plausible for the category in the other unit, convert them; drop values plausible in neither.
- Detect width/depth swaps against the first consensus.
- A dimension is `verified` when at least two independent sites agree within 2 cm and no other cluster is as large; `single_source` when only the maker states it; `unsure` otherwise.
- Only `verified` and `single_source` records are used for design and get a 3D asset.

## Consequences
About a tenth of products are not usable until a person checks them; in exchange the sizes used for design are almost never wrong.
