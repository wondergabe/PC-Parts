# P0 Task 5 — verification-rate protocol (T3)

**Measures:** median minutes to verify every BLOCKER-relevant spec field for one part against a manufacturer source.

**Threshold:** T3 ≤ **8 minutes** median. Committed in advance; do not renegotiate it after seeing results.

**Why it matters more than it looks:** at 8 min/part, 2,000 parts is ~267 hours. The PRD estimated 10–20 min and then built a schedule contradicting its own arithmetic. This is the measurement that decides whether the catalog is solo-achievable at any scope.

**Needs no credentials.** Run it in parallel with the affiliate applications.

---

## Files

| File | Purpose |
|---|---|
| [`verification-log.csv`](verification-log.csv) | 30 rows — one per part. This is the T3 record. |
| [`verification-fields.csv`](verification-fields.csv) | 281 rows — one per (part, BLOCKER field). Records *which* fields are unfindable. |

Selection is stratified: 5 cases and 5 motherboards (the slowest, at 15 and 16 BLOCKER fields), 4 coolers, 4 GPUs, 3 each of CPU/memory/PSU/storage. All four popularity tiers are represented in every category.

---

## Procedure, per part

1. **Start the timer** when you open the first source. Not before.
2. Find every BLOCKER field for that category from the pre-filled rows in `verification-fields.csv`.
3. **Stop the timer** when every field is either confirmed *or* confirmed unavailable. Giving up on a field counts as a resolution — record it as `not_found` and move on. Do not stop the clock to think about it.
4. Fill the part's row in `verification-log.csv`.

**Do not batch.** Verifying five cases in a row is faster per part than a realistic mixed workload, and it will produce an optimistic T3.

### Column values

`source_type` — the *primary* source you ended up trusting:

| Value | Meaning |
|---|---|
| `html_spec` | Manufacturer spec page |
| `pdf_manual` | Manual or datasheet PDF |
| `qvl` | Qualified vendor list / support list |
| `support_forum` | Vendor forum or KB article |
| `mixed` | No single source covered it |
| `not_found` | Field could not be sourced at all |

`minutes` — decimal is fine (`6.5`). `fields_unfound` — count of `not_found` rows for that part.

### Rules that decide edge cases

- **A retailer listing is not a manufacturer source.** Newegg's spec tab does not count. Neither does a review, a wiki, or a spreadsheet.
- **`shipped_bios_version` null must be a *confirmed absence*,** not an unfilled cell. If the vendor doesn't publish it, that is `not_found` — which is itself the finding.
- **Child-table fields count as one field**, but you must capture every row. `m2_slots` means every slot with its key, lengths, protocols, gen, lane source, and sharing. That one field is most of a motherboard's time.
- **`transient_multiplier` (GPU) will mostly be `not_found`.** Vendors do not publish it. Record that honestly rather than substituting a rule of thumb — an INFERRED value there can never raise above INFO anyway.

---

## Computing T3

```
median(minutes)        → compare against the 8-minute threshold
p90(minutes)           → the tail is what actually determines the schedule
median × 2000 ÷ 60     → hours for the full catalog
÷ 4                    → workdays, at 4 productive hours/day, not 8
```

Report median **and** p90. A median of 7 with a p90 of 25 is a different project from a flat 7.

## The second finding, which may outrank T3

Aggregate `verification-fields.csv` by `blocker_field` and count `not_found`.

**A BLOCKER-relevant field that cannot be sourced for a meaningful share of parts is a rule that cannot ship.** That changes P2's scope directly, and it is not recoverable by working faster. Watch particularly: `transient_multiplier`, `shipped_bios_version`, `cages_block_front_radiator`, `max_gpu_length_with_front_fan_mm`, `ram_clearance_height_limit_mm`, `double_sided`, and `lighting_connector` — all are BLOCKER-flagged and none is reliably published.
