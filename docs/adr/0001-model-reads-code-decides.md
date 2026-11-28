# 1. The model reads, code decides

## Context
A design that looks right but does not fit the room costs a return, a failed delivery or a customer. Language models read messy product pages and photos well, but they misread units, invent values a schema does not let them leave empty, and lose track of space when they place furniture.

## Decision
Models do the reading and the taste: extracting what a page states, reading photos, choosing products in a style, suggesting walls. Code decides everything that must be true: which dimensions to trust, where a piece can stand, whether it can get through the doors. Each agent's output is a proposal; a checker accepts it, repairs it or sends the design to a person.

## Consequences
More model calls than a single prompt, and some designs go to a designer. In exchange, designs a customer sees are checked against hard constraints, and every check is a unit-testable function.
