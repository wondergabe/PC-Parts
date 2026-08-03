# Anvil — Implementation Plan Index

**Source spec:** [`docs/PRD.md`](../PRD.md)
**Covers:** PRD Phase 0 (Foundations) + Phase 1 (MVP)
**Created:** 2026-08-01

---

> **Revised 2026-08-01 after adversarial review.** Three corrections you should read before anything else:
>
> 1. **A data-feasibility gate now comes first.** [P0](00-data-feasibility-gate.md) measures whether the product premise holds before any of P1–P11 is worth building. It can return STOP.
> 2. **The original schedule was arithmetically false.** The plan estimates below total 90–119 developer-days ≈ 18–24 weeks, not the 13–14 previously stated. The old "Track A / Track B" table implied parallel capacity that does not exist for one developer.
> 3. **P3's verification estimate contradicted the PRD.** 10–20 min × 2,000 parts is 333–667 hours — 42–83 workdays, not 15–20. P0 Task 5 measures the real rate; the schedule below uses the corrected arithmetic.

## Why this is 12 plans, not 1

The PRD describes 11 subsystems with genuinely different shapes — a pure functional rules engine, a data pipeline, a constraint solver, a design system, and several UI surfaces. Each has its own test strategy and its own definition of "done." A single plan would be unreviewable and would force a strict serial build order that the dependency graph doesn't actually require.

**Every plan below produces working, independently testable software.** None of them is a "layer" that only makes sense once something else lands.

---

## Dependency graph

```
P0 Data Feasibility Gate  ◄── GO / DESCOPE / STOP. Nothing below starts until this clears.
 │
 ▼
P1 Foundations & Spec Schema
 ├─────────────┬──────────────┬──────────────┐
 ▼             ▼              ▼              ▼
P2 Engine    P3 Database   P5 Design     (P2, P3, P5 run in parallel)
 │            & Catalog     System
 │             │              │
 │             ▼              │
 │           P4 Price         │
 │            Ingestion       │
 │             │              │
 ├─────────────┼──────────────┤
 │             ▼              ▼
 │           P6 Catalog UI ◄──┘
 │             │
 ▼             ▼
P8 Solver    P7 Builder UI
 │             │
 ▼             │
P9 AI Layer ───┤
               ▼
        P10 Accounts, Build Pages & SEO
               │
               ▼
        P11 Launch Hardening
```

**Parallelizable sets** — relevant if you're dispatching subagents:
- After P1: **{P2, P3, P5}** are fully independent of each other
- After P3: **{P4, P6}** (P6 also needs P5)
- After P2+P3: **P8** can start while P6/P7 are in flight

---

## The plans

### P0 — Data Feasibility Gate
**File:** [`00-data-feasibility-gate.md`](00-data-feasibility-gate.md) ✅ *written*
**Delivers:** a decision, not a feature. Measures offer coverage, match precision, verification rate, and source availability against four thresholds committed to in advance, then declares GO, DESCOPE, or STOP.
**Why first:** the PRD assumes live offer coverage is attainable, that ~2,000 parts can be verified in reasonable time, and that part matching can be made reliable. None is proven and all three are load-bearing. Two weeks of measurement is the cheapest possible way to find out — and a STOP here costs two weeks instead of six months.
**Note:** all code in this plan is throwaway spike code and is deleted at the end. AGENTS.md §2 (TDD) does not apply to it.
**Exit:** decision memo committed with an unhedged verdict and raw data attached.
**Estimate:** 2 weeks, hard-capped

---

### P1 — Foundations & Spec Schema System
**File:** [`01-foundations.md`](01-foundations.md) ✅ **complete — merged 2026-08-03**
**Delivers:** A monorepo where one TypeScript file per part category generates the Drizzle table, TypeScript types, Zod validators, and filter facet config — with tests proving each output.
**Why first:** PRD §11.3 makes this the single source of truth for six downstream consumers. Every other plan imports from it. Building it wrong means six places drift.
**Exit:** All 8 categories defined; `pnpm generate` produces migrations + types; a test asserts every BLOCKER-flagged field in PRD Appendix A exists in the definitions.
**Estimate:** 4–6 days

---

### P2 — Compatibility Engine
**File:** `02-compatibility-engine.md`
**Delivers:** `packages/engine` — a pure, zero-dependency, isomorphic `evaluate(build, catalog) → Finding[]`. The rules of PRD Appendix B — *prospectively* 30 BLOCKER, 16 WARNING, 8 INFO, 5 OPTIMIZATION; see **Delivered** below for what was actually built — plus the power estimation model from §10.3.
**Why it can be built early:** it consumes typed part objects, not a database. It's built entirely against fixtures, so it needs no real catalog and no UI. This is the highest-value, lowest-dependency work in the project.
**Key content:** the rule DSL (`id`/`severity`/`requires`/`reads`/`predicate`/`message`/`fixes`), confidence gating (PRD §10.1 — no BLOCKER on unverified fields), the 50-build golden corpus, boundary tests on every clearance rule (160mm cooler in a 160mm case passes; 161mm fails), property-based crash tests.
**Exit:** Every rule has pass/fail/boundary tests. Golden corpus green. Zero runtime dependencies verified by an automated check. Bundle size under 15KB gzipped.
**Delivered:** 56 rules (28 BLOCKER, 15 WARNING, 10 INFO, 3 OPTIMIZATION) — counted from `ALL_RULES`, 2026-08-03 — 532 tests across 28 files, bundle 12,740 bytes gzipped against a 15,360 budget. Adds `CASE_LAYOUT_FEASIBILITY` — the composition pass no single-constraint rule can replace.
**Estimate:** 8–12 days

---

### P3 — Database & Catalog Seeding
**File:** `03-database-and-catalog.md`
**Delivers:** Supabase Postgres with the full PRD §11.2 schema, RLS policies, the `part_field_confidence` model, plus the spec-extraction tooling (PRD §12.6): LLM-assisted extraction against generated schemas, automated sanity checks, and the human review queue that promotes fields to `VERIFIED`.
**Why it's separate from P4:** specs and prices have different sources, cadences, and failure modes. Specs are a mostly one-time cost per part; prices are continuous.
**Key content:** migrations from P1 codegen, RLS policy tests, extraction prompt per category, range/unit/cross-field sanity validators, the review queue CLI or admin surface, and the **deploy gate** asserting 100% BLOCKER-field coverage at `VERIFIED`.
**Exit:** ~2,000 parts across 8 categories loaded with every BLOCKER field verified. Coverage gate passing in CI.
**Estimate:** 15–20 days ⚠️ **critical path — see note below**

---

### P4 — Price Ingestion Pipeline
**File:** `04-price-ingestion.md`
**Delivers:** `packages/sources` (the `PriceSource` interface + 3 launch adapters) and `apps/worker` (scheduler, queue, matching, upserts, health metrics).
**Key content:** the adapter contract from PRD §12.1, the 4-tier matching cascade from §12.3 (exact MPN/UPC → normalized title → embedding similarity → review queue, never auto-accepting ambiguous matches), the freshness policy from §12.5, per-source circuit breakers and kill switches, and the **automated test that runs the full app with every `type: 'scraper'` source disabled** (PRD §12.4).
**Exit:** 3 sources live. Offers refreshing on schedule. Killing any source degrades gracefully with no user-visible errors. Staleness hiding works at 72h.
**Estimate:** 10–14 days

---

### P5 — Design System
**File:** [`05-design-system.md`](05-design-system.md) ✅ *written and adversarially reviewed 2026-08-03*
**Blocked on three prerequisites** outside P5's ownership, found by that review: PRD §15.2's exact token values (the spec named severity colours by word, with no hex anywhere in the repo), `Finding.measurement` and `estimateTransientPeakW` in `@anvil/engine`, and the `Facet` row in `docs/interfaces.md`. None of P5 starts until all three merge.
**Delivers:** `packages/ui` — tokens (PRD §15.2), theming with a real light mode, primitives on shadcn/ui, the motion utilities implementing every spec in §15.3, and the two density modes.
**Also delivers `apps/web`** — the Next.js application itself is scaffolded here, because the design system needs a real route-based gallery to be reviewed in. P1 declares `apps/*` in the workspace but creates nothing under it.
**Why it's independent:** it needs no data. Built and reviewed in isolation.
**Key content:** the token set, `prefers-reduced-motion` handling as a first-class path not an afterthought, the severity color/icon/label system that satisfies "never color alone" (§16.2), tabular-figure numeric components, and the three signature interactions from §15.4 — including the **clearance visualizer**, the 2D SVG diagram that does most of 3D's job for a fraction of the cost.
**Exit:** Every primitive documented in the gallery. Contrast automated-tested at 4.5:1 in both themes. Reduced-motion verified. Zero layout-triggering animation properties.
**Estimate:** 8–10 days

---

### P6 — Catalog UI: Browse, Filter, Compare, Part Detail
**File:** `06-catalog-ui.md`
**Delivers:** Category browse with client-side faceted filtering, comparison view (up to 4), and part detail pages with offers + price history.
**Key content:** the compact columnar payload encoding that keeps a full category under 500KB gzipped (PRD §14.3) — this is what makes sub-100ms filtering possible and is the plan's central technical problem; list virtualization smooth at 2,000 rows; URL-encoded filter state; actionable empty states; JSON-LD `Product`/`AggregateOffer`; ISR with client-fresh offers.
**Exit:** 100ms filter response at 2,000 rows measured, not assumed. Lighthouse SEO ≥ 95 on part pages. Renders with JS disabled.
**Estimate:** 8–10 days

---

### P7 — Manual Builder & Compatibility UI
**File:** `07-builder.md`
**Delivers:** The slot-based builder, the live findings surface, running totals, undo/redo, URL-encoded build state, and autosave.
**Key content:** running P2's engine client-side under 50ms per mutation; compatibility-aware filtering with the visible hidden-count escape hatch; the finding presentation contract from PRD §9.3 (plain title, exact numbers, linked parts, at least one actionable fix, one-click fixes where possible); full keyboard operability; `aria-live` announcements; the live wattage meter from §15.4.
**Exit:** All §9.2 requirements R1–R7 verified. Keyboard-only build completion possible. Screen-reader pass on NVDA and VoiceOver.
**Estimate:** 10–12 days

---

### P8 — Build Solver
**File:** `08-solver.md`
**Delivers:** `packages/solver` — deterministic, catalog-bound, no LLM. Budget allocation profiles, candidate generation, beam search with in-search BLOCKER pruning, rebalancing, and priority-weighted scoring (PRD §13.3).
**Why it's separate from P9:** this is the part that must be *correct*, and it's testable without any AI in the loop. Keeping it independent is what makes the "LLM never picks parts" invariant structural rather than aspirational.
**Key content:** versioned, hand-tuned budget profiles as test fixtures; pruning during search rather than validating after (which is why it always returns valid builds); structured "no valid build exists" explanations naming the binding constraint; a determinism test asserting identical input yields byte-identical output.
**Exit:** Returns a zero-BLOCKER build or a structured explanation, always. Under 500ms. Reproducible. Test matrix across budget bands × use cases.
**Estimate:** 8–10 days

---

### P9 — AI Layer
**File:** `09-ai-layer.md`
**Delivers:** Intent extraction (text → `BuildIntent` via forced tool-use), the guided flow UI including the staged reveal, grounded explanations, and build critique.
**Key content:** the `BuildIntent` contract from PRD §13.2 including the per-field `confidence` map that drives precise gap-fill questions; the ≤3 multiple-choice follow-ups rule; the post-generation price validator that strips any number not matching a live offer; prompt-injection hardening on user-supplied build names; the **non-AI fallback path** (chip questionnaire → same solver) that must be tested by disabling the LLM entirely; prompt caching and the ≤$0.05-per-build cost ceiling.
**Exit:** Submit → first rendered part under 4s at p90. Zero hallucinated parts across a 100-prompt adversarial suite. Full flow works with the LLM disabled.
**Estimate:** 8–10 days

---

### P10 — Accounts, Build Pages & SEO
**File:** `10-accounts-and-build-pages.md`
**Delivers:** Supabase Auth, saved builds, guest→user claim migration, public build permalinks, generated OG images, sitemap, structured data.
**Key content:** RLS enforcement tests (a user must not read another's private build); the local-storage-to-account claim flow; ISR with 1h revalidation so old build pages don't show stale totals; `@vercel/og` image generation; `ItemList` JSON-LD; private-by-default with an explicit publish action and a clear notice of what becomes public; account deletion within 30 days.
**Exit:** Build pages indexed and rendering without JS. RLS verified by test, not inspection. Guest builds survive signup.
**Estimate:** 5–7 days

---

### P11 — Launch Hardening
**File:** `11-launch-hardening.md`
**Delivers:** The PRD §7.3 acceptance criteria, verified rather than assumed.
**Key content:** axe in CI plus manual screen-reader passes; performance budgets from §16.1 measured under throttling; CSP without `unsafe-inline`; rate limiting on AI and write endpoints; server-side affiliate parameter injection; PostHog instrumentation for every event in §17; the internal data-quality dashboards; FTC affiliate disclosure and the compatibility liability disclaimer; the full-degradation test matrix from §14.4.
**Exit:** All 8 acceptance criteria in PRD §7.3 demonstrably met.
**Estimate:** 6–8 days

---

## Status, 2026-08-03

**P1 and P2 are complete and merged.** Both were built ahead of P0 because
neither depends on data — P1 defines the schema, P2 evaluates fixtures. Nothing
downstream of them was started, which is deliberate: P3 through P8 all assume a
catalog exists, and **P0 has not run.** It remains the only plan that can return
STOP, and its answer sets P3's duration and therefore the whole schedule.

**Plans written:** P0, P1, P2, P5. **P3, P4 and P6–P11 are not yet written.**
PRD §21 decision 2 (visual direction) was **settled on 2026-08-03** in favour of
the dimensioned-drawing direction in [`docs/experience.md`](../experience.md)
§15, which unblocked P5 — it could not be planned while typography was open,
because that cannot be changed cheaply once the design system ships.

P5 is the next build: it needs no data, so it runs regardless of what P0 returns.
Its plan was reviewed on 2026-08-03 before Task 1 and found roughly forty
defects, twelve BLOCKER-class — including three separate ways `pnpm typecheck`
and `pnpm test` would have reported green while inspecting none of P5's `.tsx`.
Three corrections belong to other plans and are in flight as their own PRs; P5
Task 1 does not start until they land.

## Known gaps in this decomposition

Surfaced by adversarial review; each needs an owner before the plan it belongs to starts.

| Gap | Where it belongs |
|---|---|
| **Multi-retailer cart export** — the North Star metric is "builds exported to cart" and the revenue model depends entirely on it, yet no plan delivers it | New task in P10, or its own plan |
| **P3 bundles four unrelated jobs** — catalog identity, spec ingestion, review operations, and database/security — inside one 15–20 day estimate | Split P3 into four plans once P0 sizes the work |
| **P4 bundles three unrelated vendor integrations** plus queueing, matching, and cache coherence | Each adapter needs its own feasibility gate; P0 Task 2 starts this |
| **Instrumentation is deferred to P11**, so the solver and funnel would launch with no baseline | Move per-flow analytics into each plan that ships a flow |
| **P5's clearance visualizer needs real geometry**, so it is not as independent as claimed | Sequence after P2 settles the field set |
| **Uncovered entirely:** merchant contracting, image-license tracking, raw-source archiving, match-audit tooling, backup/restore drills, feed schema-change detection, tax and shipping treatment, and the acquisition strategy for the 5,000 weekly visitors in PRD §4.3 | Assign before launch planning |

---

## Critical path

**P3 is the binding constraint, and it is not an engineering constraint.**

Roughly 15–20 days of that plan is human spec verification — reading manufacturer sheets and confirming extracted values. No amount of coding speed reduces it, and P2, P6, P7, and P8 all depend on having real verified data before they can be validated against reality rather than fixtures.

**Three mitigations, in order of preference:**

1. **Start P3's seeding track on day one**, in parallel with P1. The extraction tooling needs P1's generated schemas, but source acquisition and the review queue design do not.
2. **Verify in dependency order, not alphabetically.** BLOCKER fields on the top 200 parts by popularity first. That unblocks realistic testing of P2 and P8 weeks before the catalog is complete.
3. **Cut catalog size before cutting verification.** 800 verified parts beats 2,000 unverified ones. PRD §11.4 forbids BLOCKER rules firing on unverified data, so unverified parts silently degrade the engine to warnings — the exact failure the confidence model exists to prevent.

---

## Sequencing

There is one developer. There are no parallel tracks. The only work that genuinely overlaps is **waiting** — affiliate approvals and spec-document acquisition have lead time you can start early and then leave running.

| Weeks | Work | Notes |
|---|---|---|
| 1–2 | **P0 Data Feasibility Gate** | Source applications go out on day one — they have the longest lead time and are outside your control |
| — | **Decision point** | GO / DESCOPE / STOP. Everything below is conditional on this |
| ~~3–4~~ | ~~P1 Foundations & Spec Schema~~ ✅ done | Built ahead of P0; depends on nothing but itself |
| ~~5–7~~ | ~~P2 Compatibility Engine~~ ✅ done | Built ahead of P0; fixture-driven, needs no catalog |
| 8–9 | P5 Design System | |
| 10–13 | P3 Database & Catalog Seeding | **Longest single plan.** Duration set by P0's measured verification rate, not by an estimate |
| 14–16 | P4 Price Ingestion | Adapters shaped by which sources P0 actually secured |
| 17–18 | P6 Catalog UI | |
| 19–21 | P7 Builder UI | |
| 22–23 | P8 Solver | Branch-and-bound or CSP, not beam search |
| 24–26 | P9 AI Layer | |
| 27–28 | P10 Accounts & Build Pages | |
| 29–30 | P11 Launch Hardening | |

**Total: roughly 30 weeks at 4 productive hours per day**, and that assumes no DESCOPE. The earlier 13–14 week figure was wrong: it double-counted a second developer who does not exist and used a verification estimate that contradicted the PRD's own per-part number.

**If P0 returns DESCOPE** — 300–500 parts in one build segment — P3 drops to roughly 2 weeks and the total lands near 20. That is the realistic path, and it is a better product sooner: a small verified catalog beats a large unverified one, because PRD §11.4 forbids blocking verdicts on unverified data anyway.

---

## Conventions applying to every plan

- **TDD throughout.** Failing test → run it → minimal implementation → run it → commit. No step skipped, including running the test to watch it fail.
- **Conventional commits.** `feat:`, `fix:`, `test:`, `chore:`, `refactor:`.
- **Every plan is independently reviewable.** A reviewer can approve P2 without having read P7.
- **No cross-plan type drift.** Every plan's tasks declare an `Interfaces` block naming exact signatures consumed and produced.
