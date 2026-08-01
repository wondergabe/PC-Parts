# P0 — Data Feasibility Gate — Implementation Plan

> **For agentic workers:** this plan is different from every other plan in this repository. Its deliverable is **a decision, not a feature.** Most of the work is measurement and human effort, not code. The code written here is deliberately throwaway — see "Do not build production infrastructure" below.

**Goal:** Determine, with measured evidence rather than estimates, whether the product premise is achievable — before spending months building against it.

**Why this exists:** The PRD assumes live offer coverage is attainable from affiliate APIs and feeds, that ~2,000 parts can be spec-verified in a reasonable time, and that part matching can be made reliable. All three are unproven, and all three are load-bearing. If offer coverage cannot reach the threshold below, "purchasable build" and affiliate revenue both fail — and every week spent on schema generators, design systems, and solver machinery before knowing that is wasted work.

**Duration:** 2 weeks, hard-capped. This gate does not slip; if it runs out of time, the answer is whatever the data says at that point.

**Depends on:** nothing. This is now the first plan.

---

## The decision this plan produces

At the end, exactly one of three outcomes is declared, in writing, with the measured numbers attached:

| Outcome | Condition | What follows |
|---|---|---|
| **GO** | All four thresholds met | Proceed to P1 with the PRD's scope intact |
| **DESCOPE** | Coverage or verification-rate thresholds missed, but within ~30% | Proceed with a reduced catalog — 300–500 current-generation parts in one build segment — and revise the PRD's MVP scope accordingly |
| **STOP** | Offer coverage badly missed, or no viable source agreements | The product as specified is not achievable solo. Reconsider: spec-only comparison tool, a narrower niche, or abandon |

**No outcome is a failure of this plan.** A STOP after two weeks is the cheapest possible discovery of that fact. The failure mode this plan exists to prevent is discovering it in month six.

---

## Thresholds — commit to these BEFORE measuring

Write these down and do not renegotiate them once numbers start arriving. Moving a threshold to match a disappointing result is the exact way this gate becomes theatre.

| # | Metric | Threshold | Why this number |
|---|---|---|---|
| T1 | **Offer coverage** — share of the 200-part sample with ≥1 current, in-stock offer from an approved source | **≥ 90%** | Below this, a meaningful share of generated builds contain a part the user cannot actually buy, which breaks the core promise |
| T2 | **Match precision** — share of auto-accepted part↔listing matches that are correct, by manual audit | **≥ 99%** | A wrong match shows a wrong price on the right part. This is worse than a missing price, because it is invisible and it is the number the user acts on |
| T3 | **Verification rate** — median minutes to verify all BLOCKER-relevant spec fields for one part | **≤ 8 minutes** | At 8 min, 2,000 parts is ~267 hours. Above ~10 min the catalog is not solo-achievable at any reasonable scope |
| T4 | **Source agreements** — approved, credentialed, actually-returning-data sources | **≥ 2** | One source is a single point of failure for the entire product |

**Secondary measurements** — recorded, not gated: price freshness actually achievable per source, share of sample requiring PDF-only spec extraction, projected annual operating cost.

---

## Do not build production infrastructure

Everything built in this plan is **throwaway**. It exists to produce numbers, and it will be deleted.

- Write it in a `spike/` directory, excluded from the workspace.
- No abstractions, no `PriceSource` interface, no schema generation, no tests beyond what keeps you honest.
- Hardcode things. Use CSV files. Use whatever is fastest.
- **AGENTS.md §2 (TDD) does not apply to spike code.** It applies fully to everything from P1 onward.
- When the gate closes, `rm -rf spike/`. Resist the urge to "just promote this bit" — spike code carries assumptions you made while measuring, not while designing.

If you find yourself building something reusable, you are no longer running the gate.

---

## Task 1: Select the 200-part representative sample

**Deliverable:** `spike/sample.csv` — 200 rows, each with category, manufacturer, model, MPN, and a popularity tier.

A biased sample produces a confident wrong answer. Coverage measured only on current-generation flagship GPUs will look excellent and mean nothing.

**Composition — 25 parts per category across all 8:**

| Tier | Count per category | Definition |
|---|---|---|
| Popular current-gen | 10 | Parts that would appear in a typical recommended build today |
| Long-tail current-gen | 8 | Real products, low sales volume, obscure brands included |
| Previous generation | 5 | Still widely sold, often better value |
| Near-EOL | 2 | Being discontinued — the hardest coverage case |

- [ ] Build the list from actual retailer category pages, not from memory. Memory over-samples popular parts, which is the bias this task exists to avoid.
- [ ] Record MPN for every row. If you cannot find an MPN in under two minutes, mark it `mpn_hard=true` — that count is itself a finding about matching difficulty.
- [ ] Include at least 10 parts you expect to be problematic: white/limited editions, regional variants, bundles, revision-suffixed models.
- [ ] Commit the sample before measuring anything. A sample adjusted after seeing results is not a sample.

---

## Task 2: Secure source agreements

**Deliverable:** `spike/sources.md` — for each source attempted: application date, approval status, credential status, and whether it actually returned data.

**This task has the longest lead time and the least code. Start it on day one, before anything else in this plan.** Affiliate approvals take days to weeks and are outside your control.

- [ ] Apply to at least **four** programs, expecting some to fail. Candidates, in rough order of ease:
  - eBay Partner Network / Browse API — historically fastest approval
  - Impact / CJ / Rakuten merchant programs — check which PC retailers are currently listed
  - Best Buy developer API — availability has varied; verify current status
  - Newegg affiliate — via whichever network currently hosts it
  - Micro Center, B&H, or regional retailers
- [ ] **Amazon: verify current terms before relying on it at all.** The PA-API terms in PRD §12.2 are out of date — the program was replaced in 2026 with stricter qualifying-sales requirements and revocation for inactivity. Read the current documentation and record the actual requirements. **Do not plan around Amazon being available at launch.**
- [ ] For each approval, get credentials and make one real request returning real data. An approval that has not returned data does not count toward T4.
- [ ] Record any program that rejects you and why. That is a finding.

---

## Task 3: Measure offer coverage (T1)

**Deliverable:** `spike/coverage.csv` — one row per sample part per source: matched, price, in-stock, timestamp.

- [ ] Write the crudest possible fetch script per approved source. Hardcoded credentials in a local `.env`, no retry logic, no abstraction.
- [ ] For each of the 200 parts, attempt to retrieve a current offer from every approved source.
- [ ] Record: found/not-found, price, stock status, and which identifier matched (MPN, UPC, title).
- [ ] **Compute T1** = share of parts with ≥1 in-stock offer from any source.
- [ ] Break coverage down by category and by tier. A uniform 90% and a 90% that is 100% on GPUs and 60% on cases are very different products — the second one cannot complete a build.
- [ ] **Also compute: share of complete 8-part builds that would be fully purchasable.** If per-part coverage is 90%, build-level coverage is roughly 0.9^8 ≈ 43%. This number, not the per-part number, is what the user experiences. Record both.

The build-level figure is the one most likely to change your mind about the whole project. Do not skip it.

---

## Task 4: Measure match precision (T2)

**Deliverable:** `spike/match-audit.csv` — 100 audited matches with a correct/incorrect verdict and the failure reason.

- [ ] Take 100 auto-accepted matches from Task 3, sampled across sources and tiers — weighted toward title-matched rather than MPN-matched, since that is where errors live.
- [ ] For each, open the retailer listing and verify by hand that it is the exact same product. Check: revision suffix, colour/edition, memory capacity variant, cooler variant, bundle contents, condition, and seller.
- [ ] Record every incorrect match with its cause.
- [ ] **Compute T2** = correct ÷ audited.
- [ ] Record separately the share of listings that were bundles, refurbished, or marketplace-seller items. `UNIQUE(part_id, retailer_id, condition)` in PRD §11.2 cannot represent multiple sellers — if that share is material, the schema needs changing before P3.

---

## Task 5: Measure verification rate (T3)

**Deliverable:** `spike/verification-log.csv` — 30 parts with measured minutes and the source document type.

This is the estimate that was most wrong in the PRD. Measure it, do not estimate it again.

- [ ] Pick 30 parts from the sample, spread across all 8 categories — case and motherboard are the slowest and must be represented.
- [ ] For each, **run a timer** and verify every BLOCKER-relevant field from PRD Appendix A against a manufacturer source. Stop the timer when every field is confirmed or confirmed unavailable.
- [ ] Record: minutes, source type (HTML spec page / PDF / support forum / not found), and how many fields could not be confirmed at all.
- [ ] **Compute T3** = median minutes. Report the 90th percentile too — the tail is what actually determines schedule.
- [ ] Record which fields were unfindable. **A BLOCKER-relevant field that cannot be sourced for a meaningful share of parts is a rule that cannot ship**, and that changes P2's scope directly.
- [ ] Extrapolate honestly: `median_minutes × target_catalog_size ÷ 60` = hours. Then divide by realistic daily capacity — 4 productive hours, not 8.

---

## Task 6: Price ongoing operations

**Deliverable:** a costing section in the decision memo.

- [ ] From Tasks 3–5, project: initial catalog build (hours and calendar weeks at 4h/day), and ongoing weekly load — new releases, feed breakage, corrections, re-verification after revisions.
- [ ] Price it three ways: your own time at an honest hourly rate, outsourced at $25–50/hour, and hybrid.
- [ ] Compare against PRD §18's revenue model. At ~$4.50 per exported build, how many exports per month cover ongoing data operations alone?
- [ ] Record hosting: Vercel, Supabase, Railway, plus proxy costs if scrapers are in scope.

If ongoing data operations cost more than projected revenue at realistic traffic, that is a finding that outranks every technical decision in this repository.

---

## Task 7: Write the decision memo

**Deliverable:** `docs/decisions/2026-XX-XX-data-feasibility.md`, committed. This one survives the spike deletion.

- [ ] State each threshold, the measured value, and met/missed.
- [ ] Declare **GO**, **DESCOPE**, or **STOP** explicitly. One word, unhedged.
- [ ] List every assumption in the PRD this exercise falsified, with the section number.
- [ ] List every schema or architecture change the measurements imply, as concrete amendments to P1–P11.
- [ ] If DESCOPE: state the reduced scope precisely — which categories, how many parts, which build segment.
- [ ] If STOP: state what would have to change to make it viable. Do not soften this.
- [ ] Delete `spike/` in the same commit.

---

## Definition of Done

- [ ] All four thresholds measured, not estimated, with raw data committed
- [ ] Build-level coverage computed alongside per-part coverage
- [ ] Verification rate measured by timer on ≥30 real parts across all 8 categories
- [ ] ≥2 sources returning real data, or that failure explicitly recorded
- [ ] Decision memo committed with an unhedged one-word verdict
- [ ] Every falsified PRD assumption written back into `docs/PRD.md`
- [ ] `spike/` deleted

---

## What this plan changes downstream

Whatever the outcome, these amendments are already known and should land before P1 starts:

1. **PRD §20 schedule is wrong.** The 11 plans total 90–119 developer-days ≈ 18–24 weeks, not the 13–14 stated. The Track A / Track B table implies parallel capacity that does not exist for one developer. Correct it.
2. **PRD §12.6 verification estimate contradicts itself.** 10–20 min × 2,000 parts is 333–667 hours — 42–83 workdays, not the 15–20 stated. Correct it with T3's measured value.
3. **PRD §12.5 and §14.4 contradict.** One hides offers older than 72h; the other shows last-known prices when all sources fail. Pick one.
4. **PRD §11.1 contradicts itself.** Typed tables were chosen over EAV so the engine could query specs relationally — then `m2_slots`, `pcie_slots`, `connectors`, and `radiator_support` were put in JSONB, which is exactly what the rules query. These become child tables.
5. **PRD §13.1 overclaims.** "Hallucination structurally impossible" holds for part IDs and prices only. The explanation model can still invent thermals, benchmarks, and comparative claims that a currency regex never catches. Scope the claim and add non-numeric grounding checks.
6. **PRD §13.3's solver claim is false as written.** A bounded beam search can discard the only prefix leading to a valid build, so "no valid build exists" may be wrong. P8 needs branch-and-bound or CSP, not beam search.
7. **No plan delivers multi-retailer cart export**, despite it being the North Star metric and the entire revenue mechanism. It needs an owner.
