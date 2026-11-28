# 5. Uncertainty margins and asking the customer

## Decision
The room agent keeps a standard deviation for each wall. Above 3 cm (no scan, or a hole in the scan), it asks for one tape-measure photo. Openings and radiators seen only in photos are widened by twice their position uncertainty, and a window with no radiator seen is assumed to have one. The solver inflates footprints by two standard deviations of the room estimate. The fit agent subtracts 4 cm from reported widths and asks for a measured photo when a piece clears a step by less than 6 cm or a width is unknown.

## Consequences
Customers take a few extra photos per room and the solver has less space to work with. The ablations in the README show what each part is worth.
