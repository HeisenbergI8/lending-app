# Decisions: advance markers on the lender page

Settled with John on 2026-12-05. The architect plans against these and does not re-ask them.
Clickable demo the look was agreed on: https://claude.ai/artifact/JWurp9aPRYWctjDDDfFrLr

1. **A marker, not money**: it records nothing in the ledger. Floating, Pot total and every report figure ignore it. The real "Take an advance" on a loan stays as it is.
2. **What it is**: the Admin took interest out of the pot early (for example ₱110,000) and marks which running loans will pay it back.
3. **Where**: on the lender page, in the "Out with" list. Admin pot only.
4. **Fields**: a name, the advance amount (typed), a colour, an optional note, and the loans with an amount each.
5. **What counts**: only the Admin's interest from each loan, never capital.
6. **Amount per loan**: filled in with the Admin interest still to collect on that loan; the Admin can lower it, never raise it above that.
7. **Not covered**: allowed. The marker shows "₱X not covered" when the loans add up to less than the advance.
8. **One marker per loan**: a running loan can be on only one open marker.
9. **Progress**: goes up as interest is collected after the marker was made, capped at each loan's amount. A loan repaid in full counts as fully back.
10. **Closes by itself**: when every loan on it has paid back its amount. Closed markers stop colouring rows and show as one line.
11. **Look**: "colour the row". A marked row is tinted in the marker's colour and carries one plain line (tag icon, marker name, "₱X of its interest"). Marker cards with a progress bar sit above the list; tapping one shows its loans, "Show only these loans" and "Remove marker".
12. **Colour choice**: 6 sample colours plus one "any colour" picker. Text colour is darkened from the chosen colour so it stays readable. Plain red is not a sample (red already means overdue).
13. **Marking flow**: "Mark loans" puts tick boxes on the rows, a bar at the bottom says how many are picked, Next opens the form.
14. **Responsive**: works on phone, tablet and desktop.

## Out of scope

- One loan split across two markers.
- Editing a marker after it is saved (remove and mark again).
- Markers on other lenders' pots.

## Still open

- None.
