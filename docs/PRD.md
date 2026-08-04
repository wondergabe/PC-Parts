# Product Requirements Document — "Anvil" (working name)

**An AI-native PC part picker and compatibility engine.**

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 2026-08-01 |
| Status | Draft — pending approval |
| Owner | Gabe Ramos |
| Working name | Anvil *(placeholder; naming is an open business decision, not a spec gap)* |

---

## Errata — 2026-08-01

Adversarial review found errors in v1.0, including three arithmetic contradictions internal to this document. Corrections are applied inline below and summarised here. **Where an earlier reading of this document informed a decision, re-check it against this list.**

| # | Section | Error | Correction |
|---|---|---|---|
| E1 | §12.6, §20 | Verification estimated at 15–20 days while the same document states 10–20 min per part × 2,000 parts — which is 333–667 hours, or 42–83 workdays | Estimate replaced. Real rate is measured in [P0 Task 5](plans/00-data-feasibility-gate.md) |
| E2 | §20 | Phase 1 stated as 9–13 weeks; the plan estimates total 90–119 developer-days ≈ 18–24 weeks, and the sequencing implied a second developer | Corrected to ~30 weeks solo. See [plan index](plans/index.md) |
| E3 | §12.5 vs §14.4 | §12.5 hides offers older than 72h; §14.4 shows last-known prices when all sources fail. Contradictory | §12.5 wins. Degradation shows an explicit no-current-price state |
| E4 | §11.1 | Typed tables were chosen over EAV so the engine could query specs relationally — then the hardest structures (`m2_slots`, `pcie_slots`, `connectors`, `radiator_support`) were put in JSONB, which is exactly what the rules query | Those four become child tables |
| E5 | §11.2 | `UNIQUE (part_id, retailer_id, condition)` cannot represent multiple sellers, bundles, or pickup locations at one retailer | Constraint widened |
| E6 | §13.1, §9.1 R3 | "Hallucination structurally impossible" holds only for part IDs and prices; the explanation model can still invent thermals, benchmarks, and comparative claims a currency regex never catches | Claim scoped, non-numeric grounding checks added |
| E7 | §13.3 | Beam search cannot honestly report infeasibility — a bounded beam can discard the only prefix leading to a valid build | Replaced with branch-and-bound / CSP |
| E8 | §12.2 | Amazon PA-API terms are obsolete; the programme was replaced in 2026 with stricter qualifying-sales and inactivity-revocation rules | Marked unverified; must be re-checked in P0 Task 2 |
| E9 | Appendix B | `MEM_CHANNEL_CONFIG` is simply wrong — three DIMMs on a dual-channel CPU work | Downgraded from BLOCKER to INFO |
| E10 | §7, §8 | No plan delivered multi-retailer cart export, despite it being the North Star metric and the revenue mechanism | Logged as a gap needing an owner |
| E11 | §10 | Independent case maxima do not compose: a long GPU, a front radiator, and drive cages each pass their own limit while no single layout fits all three | Constrained layout-feasibility pass added to P2 |

**A note on E1 and E2.** These were not small errors. They understated the project by roughly a factor of two and would have set expectations that could not be met. The schedule in this document is now derived from the sum of the plan estimates rather than asserted independently.

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Problem Statement](#2-problem-statement)
3. [Competitive Landscape](#3-competitive-landscape)
4. [Goals, Non-Goals & Success Metrics](#4-goals-non-goals--success-metrics)
5. [Users, Personas & Jobs-To-Be-Done](#5-users-personas--jobs-to-be-done)
6. [Product Principles](#6-product-principles)
7. [MVP Definition](#7-mvp-definition)
8. [Release Phasing](#8-release-phasing)
9. [Feature Specifications](#9-feature-specifications)
10. [The Compatibility & Rules Engine](#10-the-compatibility--rules-engine)
11. [Data Architecture](#11-data-architecture)
12. [Data Ingestion Pipeline](#12-data-ingestion-pipeline)
13. [AI Architecture](#13-ai-architecture)
14. [System Architecture](#14-system-architecture)
15. [Design System & Motion Specification](#15-design-system--motion-specification)
16. [Non-Functional Requirements](#16-non-functional-requirements)
17. [Analytics & Instrumentation](#17-analytics--instrumentation)
18. [Monetization](#18-monetization)
19. [Legal & Risk Register](#19-legal--risk-register)
20. [Roadmap & Effort Estimates](#20-roadmap--effort-estimates)
21. [Open Decisions](#21-open-decisions)
22. [Appendix A — Spec Field Dictionary](#appendix-a--spec-field-dictionary)
23. [Appendix B — Full Rule Catalog](#appendix-b--full-rule-catalog)
24. [Appendix C — API Surface](#appendix-c--api-surface)

---

## 1. Executive Summary

Anvil is a PC part selection tool that combines a **deep physical-and-electrical compatibility engine** with an **AI-native guided build flow** and a **craft-level interface**. A user describes what they want in plain English — *"Tarkov at 1440p high, under $1500, quiet"* — and receives a real, purchasable, fully-validated build, then refines it in a live builder that explains every tradeoff as they make it.

**The wedge.** The incumbent, PCPartPicker, is a 2011-era table-based site that assumes you already know what a CPU socket is. Its compatibility checking is shallower than users assume — it catches sockets and wattage but misses radiator thickness, M.2 lane muxing, and connector-count mismatches, which are precisely the failures that cause returned parts. Its moat is a retailer-scraping fleet and millions of SEO-ranking user build pages, not its interface. Anvil attacks on three axes the incumbent structurally cannot retrofit: **novice-first guided flow**, **engine depth**, and **interface craft**.

**The hard part is not the UI.** It is data. Live pricing across retailers and normalized spec fields across ~2,000 parts are the two expensive problems, and the architecture is organized around isolating them so that a failure in either degrades gracefully instead of taking the product down.

**Key locked decisions:**

| Decision | Choice |
|---|---|
| Ambition | Real product, competing for real users |
| Data strategy | Hybrid — affiliate APIs and merchant feeds first, scrapers as one isolated adapter behind a common interface |
| Primary audience | Novice-first, enthusiast-capable |
| Engine depth | Deep physical + electrical (performance modeling deferred to Phase 2) |
| AI role | In-product: natural-language build synthesis, grounded explanations, build critique |
| Community | Accounts + SEO-optimized public build pages. No comments, galleries, or forums in v1 |
| Stack | Next.js 15 + TypeScript on Vercel; Postgres via Supabase; ingestion worker on Railway |
| Market | US-first, USD, with currency/region abstracted in the schema |
| Business model | Affiliate revenue |

---

## 2. Problem Statement

### 2.1 The user problem

Building a PC requires holding roughly a dozen simultaneous constraints in your head — socket, chipset, memory generation, physical clearances in three dimensions, power delivery in both watts and connector counts, and lane allocation — while also optimizing for price-to-performance against a budget and a use case. The existing tools solve about half of this:

- They validate **electrical and logical** compatibility but under-validate **physical** compatibility. The most common expensive mistake — a cooler that does not clear the RAM, a radiator that does not clear the VRM heatsink, a GPU that does not clear the front fans — is exactly the class of error current tools miss.
- They assume the user already knows what they want. The tool is a *validator*, not an *advisor*. A first-time builder does not know whether they should spend more on the CPU or the GPU, and no existing tool tells them.
- They present price-to-performance as a table of numbers with no reasoning. The user cannot ask *"why this GPU and not the cheaper one?"* and get an answer.

### 2.2 Evidence this problem is real

- r/buildapc receives a continuous volume of "check my build" and "will this fit" posts — a request pattern that exists precisely because the tools do not answer it.
- Physical clearance is the dominant theme in build-help threads and in retailer return reasons for cases and coolers.
- Logical Increments exists and has an audience purely because it answers "what should I buy at $X" — a question PCPartPicker does not attempt.

### 2.3 Why now

Grounded LLM tool-use makes it tractable to translate a vague natural-language goal into a structured, constraint-satisfying build for the first time. This is a genuinely new capability, not a reskin — and it is not something an incumbent bolts onto a table-based site, because the value depends on having a machine-readable constraint model of every part, which is the thing that must be built from the ground up.

---

## 3. Competitive Landscape

| Product | Strength | Weakness we exploit |
|---|---|---|
| **PCPartPicker** | Retailer coverage breadth, price history, enormous SEO surface from user build pages, community trust | Dated UI; shallow physical compatibility; zero guidance for novices; no explanations; no natural-language entry |
| **Logical Increments** | Answers "what should I buy at $X" clearly; excellent for orientation | Static tier table; no live pricing; no compatibility validation; no interactivity |
| **Newegg / Micro Center builders** | Live inventory, real stock accuracy | Locked to one retailer's catalog; compatibility checking is minimal; built to sell, not to advise |
| **BuildCores / newer entrants** | Modern UI, mobile-first | Thin compatibility engine; small catalogs; no guided flow |
| **r/buildapc + LLM chat** | Genuinely helpful, personalized | Slow, inconsistent, no live prices, hallucinated part names, no validation |

**Positioning statement:** *For first-time and returning PC builders who don't know where to start, Anvil is a build advisor that turns what you want to do into a validated, purchasable parts list — unlike PCPartPicker, which only tells you if the parts you already picked fit together.*

**Defensibility.** Anvil's moat is not the AI layer (replicable) but the **normalized constraint dataset** — 40–60 verified spec fields per part across thousands of parts, including fields no one else captures (radiator thickness limits, M.2 lane muxing maps, connector inventories). That dataset takes months to build and is what makes both the engine and the AI work.

---

## 4. Goals, Non-Goals & Success Metrics

### 4.1 Goals

| # | Goal |
|---|---|
| G1 | A novice with no hardware knowledge can go from a sentence to a complete, valid, purchasable build in under 3 minutes |
| G2 | Every compatibility failure a real builder can hit is caught before purchase, with a clear explanation and a fix |
| G3 | Every recommendation carries a reason the user can interrogate |
| G4 | Prices are accurate and current enough to be trusted for a purchase decision |
| G5 | The interface is good enough that it becomes a reason people share it |

### 4.2 Non-Goals (v1)

- Not a retailer. We never take payment or hold inventory.
- Not a benchmark database. We link out; we do not host or reproduce third-party benchmark datasets.
- Not a forum or social network.
- Not a prebuilt-PC comparison site.
- Not international at launch.
- Not a mobile app — responsive web only.

### 4.3 Success Metrics

**North Star:** *Validated builds exported to cart per week.* It captures the entire funnel — the user arrived, got a build, trusted it, and acted.

| Tier | Metric | 90-day target post-launch |
|---|---|---|
| Acquisition | Weekly unique visitors | 5,000 |
| Activation | % of sessions producing a complete build | ≥ 25% |
| Activation | Guided-flow completion rate | ≥ 60% |
| Quality | Builds with ≥1 unresolved BLOCKER at export | < 2% |
| Quality | User-reported false-positive compatibility errors | < 1% of flagged builds |
| Retention | % of users returning within 30 days | ≥ 15% |
| Distribution | Public build pages indexed | 1,000 |
| Revenue | Affiliate click-through on export | ≥ 40% of completed builds |
| Trust | Price staleness — offers older than 24h shown | < 5% |

**Counter-metric (guards against optimizing the wrong thing):** median time-to-first-valid-build must not increase as we add features.

---

## 5. Users, Personas & Jobs-To-Be-Done

### 5.1 Primary — "First Build Fiona"

Never built a PC. Has a budget and a purpose ("I want to play Valorant and edit videos"). Does not know what a chipset is and is anxious about buying the wrong thing. Currently solves this by asking Reddit or buying a prebuilt.

- **JTBD:** *When I want a PC for a specific purpose but don't know hardware, help me get a parts list I can trust so I don't waste money or end up with parts that don't fit.*
- **Needs:** guidance, plain-language explanations, reassurance, an explicit "this will work" verdict.
- **Failure mode we must prevent:** overwhelmed by choice in the first 10 seconds and leaves.

### 5.2 Secondary — "Upgrade Uri"

Has a working PC, wants more performance, does not want to replace everything. Needs to know what his current motherboard and PSU can actually take.

- **JTBD:** *When my PC feels slow, tell me the single highest-impact part to replace within my budget, and confirm my existing parts can support it.*
- **Needs:** import existing build, upgrade-path analysis, PSU/board headroom checks.
- *(Full support is Phase 2; v1 supports this via manual builder + compatibility engine.)*

### 5.3 Tertiary — "Enthusiast Eli"

Knows the hardware. Wants speed, density, and depth. Will be the harshest critic and the loudest advocate if the engine is genuinely better.

- **JTBD:** *When I'm optimizing a build, give me the spec depth and comparison tools to make marginal calls quickly, without hand-holding.*
- **Needs:** keyboard-first navigation, dense tables, deep filters, side-by-side comparison, permalinks.
- **Design constraint:** Eli must never be forced through Fiona's flow. Every guided step is skippable.

---

## 6. Product Principles

These are decision rules, not slogans. When a design question arises, resolve it against these in order.

1. **Never state something we cannot ground.** Every price traces to a fetched offer with a timestamp. Every compatibility verdict traces to named spec fields. Every AI claim cites the part and field it came from. If we don't have the data, we say so rather than guessing.
2. **Confidence gates severity.** A spec field that was auto-extracted and never human-verified may raise a WARNING but may never raise a BLOCKER. A false blocker is worse than a missed warning, because it destroys trust in the whole engine.
3. **Guidance is a default, never a wall.** Every guided step has a visible escape into the full manual builder, and state carries over intact.
4. **Explain in the moment of the decision.** Reasoning appears next to the choice being made, not in a separate help page.
5. **Degrade, don't fail.** A dead price source, a stale scraper, or an AI timeout must reduce functionality, never break the page.
6. **Speed is a feature of trust.** A tool that feels instant feels correct. Filtering is client-side and sub-100ms; nothing in the build path waits on an LLM to render.

---

## 7. MVP Definition

The MVP is the smallest product that fully demonstrates the wedge. It must be *complete along the primary path*, not broad and shallow.

### 7.1 MVP scope — IN

**Catalog**
- 8 core categories: CPU, CPU cooler, motherboard, memory, storage, video card, power supply, case
- 1,500–2,500 curated parts covering current generation plus one generation back
- Full normalized spec fields per Appendix A, sufficient to drive every BLOCKER rule
- Manufacturer product images sourced under affiliate/press terms

**Pricing**
- 3 live price sources at launch (see §12.2)
- Offer freshness indicator on every price
- 90-day price history chart per part
- No price alerts in v1

**Compatibility engine**
- All BLOCKER and WARNING rules from Appendix B
- Live evaluation on every build mutation, < 50ms
- Every finding carries: severity, plain-language explanation, the specific parts involved, and at least one concrete fix

**Builder**
- Manual builder: slot-based, add/swap/remove, keyboard navigable
- Live totals: price, estimated system wattage, recommended PSU, finding counts
- Guided AI flow: natural-language intent → structured build → editable in the manual builder
- "Explain this choice" on any part in a build
- Build critique: paste or load a build, get a prioritized list of issues and improvements

**Browse & compare**
- Category browse with faceted, client-side filtering
- Compatibility-aware filtering ("only show parts that fit my current build") — on by default, one click to disable
- Side-by-side comparison of up to 4 parts
- Part detail pages with full specs, price history, and offers

**Accounts & sharing**
- Email + OAuth auth (Supabase Auth)
- Saved builds, unlimited, private by default
- Public build permalinks: server-rendered, JSON-LD structured data, generated OG images
- Guest builds persist in local storage and can be claimed on signup

**Cross-cutting**
- Full design system, dark-first, with the motion spec in §15
- WCAG 2.2 AA
- Responsive from 360px

### 7.2 MVP scope — OUT (with rationale)

| Excluded | Rationale |
|---|---|
| Monitors, peripherals, OS, accessories | No compatibility constraints to model; pure catalog bloat |
| FPS estimates / benchmark data | Data sourcing is licensed or scraped, and wrong numbers destroy trust. Phase 2 |
| Price drop alerts | Requires email infrastructure and a scheduler; not on the critical path to the wedge |
| Comments, galleries, user profiles | Cold-start problem plus solo moderation burden |
| 3D build previewer | A content problem (per-part models), not a code problem. Phase 4 |
| Non-US markets | Retailer, currency, and tax complexity. Schema supports it; UI does not expose it |
| Native mobile app | Responsive web covers it |
| Prebuilt comparison | Different product |

### 7.3 MVP acceptance criteria

The MVP ships when all of the following are demonstrably true:

1. A user can type a plain-English request and receive a complete 8-part build with zero BLOCKER findings, in under 15 seconds.
2. Every one of the 30 BLOCKER rules in Appendix B has an automated test proving it fires on a known-bad build and stays silent on a known-good one.
3. A curated regression suite of 50 real-world builds (25 valid, 25 with known specific faults) passes with zero false blockers and zero missed blockers.
4. Every part in the catalog has all BLOCKER-relevant fields populated and human-verified.
5. Every part page shows at least one live offer under 24 hours old, or an explicit "no current offers" state.
6. Lighthouse: Performance ≥ 90, Accessibility 100, SEO ≥ 95 on part pages and build pages.
7. A public build page renders correctly with JavaScript disabled.
8. Losing any single price source degrades the site to fewer offers, with no errors and no empty pages.

---

## 8. Release Phasing

| Phase | Theme | Contents |
|---|---|---|
| **0 — Foundations** | Skeleton | Repo, CI, schema, design system, auth, seed catalog tooling, rules-engine test harness |
| **1 — MVP** | The wedge | Everything in §7.1 |
| **2 — Depth** | Trust & retention | Performance modeling (FPS/bottleneck estimates), upgrade-path analysis ("Upgrade Uri" flow), price alerts, monitors + peripherals, saved comparisons |
| **3 — Distribution** | Growth | Completed-build galleries with photos, comments, user profiles, build-of-the-week editorial, expanded retailer coverage, international (UK/EU/AU) |
| **4 — Spatial** | Differentiation | 3D build previewer with real clearance visualization, cable-routing preview |

Each phase is independently shippable. Phase 2 does not start until Phase 1's acceptance criteria are met.

---

## 9. Feature Specifications

### 9.1 Guided Build Flow *(the flagship)*

**Entry:** A single input on the homepage — a text field with rotating example prompts. Accepts free text. Also offers three tap-to-start chips for users who don't want to type (`Gaming`, `Creative work`, `General / office`).

**Flow:**

1. **Intent capture.** User submits free text. An LLM call extracts a structured `BuildIntent` (§13.2) via forced tool-use. No prose is generated at this step.
2. **Gap fill.** If required fields are missing or ambiguous, present *at most three* follow-up questions as tappable multiple-choice cards with a recommended option pre-highlighted. Never a chat box, never more than three. Typical: budget band, resolution/refresh target, noise vs. performance priority.
3. **Synthesis.** The `BuildIntent` is passed to the **deterministic build solver** (§13.3), which selects real parts from the catalog. The LLM does not choose parts.
4. **Reveal.** Parts animate into their slots in a staged sequence (~1.2s total). Each part card shows name, price, and a one-line reason. A running total and a green "All checks passed" verdict assemble alongside.
5. **Refine.** The build is now live in the manual builder. Every part offers: `Swap`, `Cheaper`, `Better`, `Why this?`.
6. **Export.** "Buy this build" produces a per-retailer breakdown with affiliate links and a copyable parts list.

**Requirements:**
- R1: Time from submit to first rendered part ≤ 4s (p90).
- R2: The solver must return a zero-BLOCKER build or explicitly report why it could not (e.g. "no valid build exists at $600 with a discrete GPU").
- R3: Every returned part must exist in the catalog with a live offer. No hallucinated parts is a hard invariant, structurally guaranteed by never letting the LLM name parts. This covers part identity and price only — see §13.5 for the separate controls on fabricated performance and comparative claims (E6).
- R4: If the LLM is unavailable, the flow falls back to the chip-based questionnaire feeding the same solver. The feature degrades to non-conversational; it does not break.
- R5: Total AI cost per completed guided build ≤ $0.05.

### 9.2 Manual Builder

**Layout:** A persistent slot list (one row per category), a summary rail (price, wattage, findings), and a part-selection panel that opens in place.

**Requirements:**
- R1: Compatibility re-evaluates on every mutation in < 50ms, client-side. No network round-trip.
- R2: Adding a part filters every other category's candidates to compatible options by default, with a visible, one-click toggle to show all and a count of what's hidden.
- R3: Findings appear inline on the affected slots *and* in the summary rail, with severity color and icon (never color alone).
- R4: Undo/redo across the full build session (Cmd/Ctrl+Z).
- R5: Fully keyboard operable: arrow keys between slots, `Enter` to open selection, `/` to search, `Esc` to close.
- R6: Build state is URL-encoded so any state is shareable without an account.
- R7: Autosave to local storage every mutation; to the server every 5s when authenticated.

### 9.3 Compatibility Feedback UI

Findings are the product's core value and get first-class treatment.

| Severity | Color | Meaning | Behavior |
|---|---|---|---|
| **BLOCKER** | Red | This build physically or electrically will not work | Blocks export with a confirm-override; persistent banner |
| **WARNING** | Amber | Will likely work but has a real risk or caveat | Inline badge; expandable detail |
| **INFO** | Blue | Works, but there's something worth knowing | Collapsed by default |
| **OPTIMIZATION** | Violet | Works fine, but you could do better for the money | Shown in a separate "Improvements" section |

**Every finding must contain:**
- A plain-language title (*"Your cooler is too tall for this case"*)
- The precise numbers (*"Cooler is 165mm; the case fits 160mm — 5mm too tall"*)
- The parts involved, as links
- At least one actionable fix, and where possible a one-click fix (*"Swap to [X], 158mm, +$4"*)
- Its rule ID, for support and debugging

**Requirement:** no finding may be phrased in jargon a first-time builder would not understand. Technical detail goes in an expandable "Details" section.

### 9.4 Parts Catalog & Browse

- Faceted filtering, all client-side after initial category load. Filter state is URL-encoded.
- Facets are category-specific and generated from the spec schema (§11.3).
- Sort: price, price-per-performance *(Phase 2)*, release date, popularity.
- Virtualized list rendering; must stay smooth at 2,000 rows.
- Each row shows: image, name, 3–4 key specs, current best price, retailer count, and a compatibility state chip when a build is active.
- Empty states must be actionable — never a bare "no results", always "no results; the narrowest filter is X — remove it?"

### 9.5 Part Detail Page

- Full normalized spec table, grouped, with a "what does this mean?" tooltip on every technically-named field.
- Live offers table: retailer, price, shipping, stock status, last-checked timestamp, affiliate CTA.
- 90-day price history chart with min/max/current markers.
- "Add to build" with immediate compatibility feedback against the active build.
- Related/alternative parts: cheaper, better, and most-similar.
- Server-rendered, JSON-LD `Product` + `Offer` markup, canonical URL.

### 9.6 Comparison View

- Up to 4 parts side-by-side, same category only.
- Differences highlighted; a "show only differences" toggle.
- Best value per row indicated.
- Shareable URL.

### 9.7 AI Explanations & Critique

Three grounded surfaces, all constrained to catalog data:

1. **"Why this part?"** — explains the solver's choice for a slot: the constraint it satisfied, the alternatives considered, and the tradeoff made.
2. **"Explain this spec"** — plain-language explanation of any spec field, in the context of *this user's* build.
3. **"Critique my build"** — accepts a build (built, pasted, or imported) and returns a prioritized list of issues, imbalances, and value improvements.

**Hard constraints:**
- Responses cite `part_id` and the specific spec fields used.
- No price may appear in a response that isn't read from the live offer table.
- Out-of-catalog parts get an explicit "I don't have data on that part" — never an improvised answer.
- Responses stream; the UI never blocks on them.

### 9.8 Build Pages & Sharing

- Every saved build gets `/build/{slug}` — server-rendered, indexable.
- Contains: parts table with current prices, total, compatibility verdict, estimated wattage, and the build's stated purpose.
- Dynamically generated OG image (parts + total + verdict) for link previews.
- JSON-LD `ItemList` of `Product`s.
- Privacy: private by default; publishing is an explicit action with a clear notice about what becomes public.
- Prices on public pages refresh on view (ISR, 1h revalidation) so old builds don't show stale totals.

### 9.9 Accounts

- Supabase Auth: email magic link + Google OAuth.
- Guest → user migration: local-storage builds are claimed on first sign-in.
- Account page: saved builds, published builds, delete account (full data deletion within 30 days).
- No email marketing without explicit opt-in.

---

## 10. The Compatibility & Rules Engine

This is the technical core. It is specified as an isolated, pure, dependency-free module so it can be unit-tested exhaustively and run identically on server and client.

### 10.1 Design

```
evaluate(build: Build, catalog: PartIndex) → Finding[]
```

- **Pure function.** No I/O, no async, no framework dependencies. Same input always yields same output.
- **Isomorphic.** Ships to the browser for instant feedback; runs on the server for build pages and API validation. One implementation, no drift.
- **Declarative rules.** Each rule is a self-contained object with an ID, severity, the categories it applies to, the spec fields it reads, a predicate, and a message generator.
- **Confidence-aware.** Every spec field carries a confidence level. A rule may not emit BLOCKER severity if any field it depends on is below `VERIFIED`; it downgrades to WARNING with a "we couldn't confirm this spec" note.
- **Partial builds.** Rules are skipped, not failed, when their required parts are absent. A build with only a CPU produces no findings, not thirty errors.

### 10.2 Rule structure

Each rule declares:

| Field | Purpose |
|---|---|
| `id` | Stable identifier (e.g. `CLEARANCE_COOLER_HEIGHT`), used in UI and support |
| `severity` | BLOCKER / WARNING / INFO / OPTIMIZATION |
| `requires` | Part categories that must be present for the rule to run |
| `reads` | Explicit list of spec fields consumed — enables confidence gating and coverage auditing |
| `predicate` | Pure function returning pass/fail plus computed values |
| `message` | Generates title, detail, numbers, and suggested fixes from the computed values |
| `fixes` | Optional query descriptors that find concrete replacement parts |

Declaring `reads` explicitly gives us two things for free: automatic confidence gating, and a build-time audit that tells us exactly which spec fields we *must* populate for full engine coverage.

### 10.3 Power estimation model

System load is estimated, not guessed, and is used to drive PSU rules.

```
estimated_load_w =
    cpu.ppt_w                          // max sustained package power, not TDP
  + gpu.tbp_w                          // total board power
  + (memory.module_count × 3)
  + (nvme_drive_count × 8)
  + (sata_drive_count × 5)
  + (fan_count × 2)
  + (aio_pump_w if present else 0)
  + motherboard_base_w                 // 30–50, by chipset tier
  + 15                                 // USB peripherals, headroom
```

- **Recommended PSU** = `max(gpu.recommended_psu_w, estimated_load_w × 1.4)`, rounded up to the next standard wattage.
- **Transient spikes.** GPUs with known high transient behavior carry a `transient_multiplier` field; for those, an additional check requires either an ATX 3.x PSU or a wattage margin sufficient to absorb the spike. This is a real-world failure mode (OCP shutdowns on nominally-adequate PSUs) that no competitor models.
- **Rule thresholds:** BLOCKER below `estimated_load_w`; WARNING below `estimated_load_w × 1.25`; INFO if headroom exceeds 2.5× (over-buying).

### 10.4 Testing strategy

Non-negotiable, because a wrong verdict is the one failure that kills the product.

- **Per-rule unit tests.** Every rule has a passing case, a failing case, and a boundary case (exact-fit, e.g. a 160mm cooler in a 160mm case → pass; 161mm → fail).
- **Golden build corpus.** 50+ real builds with hand-verified expected findings, run in CI. This is the regression net.
- **Property-based tests.** Randomly generated builds must never crash the engine and must never emit a BLOCKER whose `reads` fields include unverified data.
- **Coverage audit.** A build-time check asserts every BLOCKER rule's `reads` fields are populated and VERIFIED for 100% of applicable catalog parts. Failing this blocks deploy.

---

## 11. Data Architecture

### 11.1 Modeling decision: typed tables, not EAV

Part specs are stored in **per-category typed tables** (`cpus`, `gpus`, `motherboards`, …) joined 1:1 to a shared `parts` table, with a `jsonb` `extra` column for long-tail attributes.

**Rationale.** An Entity-Attribute-Value model is the obvious choice for heterogeneous specs and the wrong one here. The compatibility engine and the faceted filter both need typed, indexed, range-queryable access to specific fields (`max_gpu_length_mm`, `tdp_w`); EAV makes every such query a self-join and destroys filter performance. Typed columns also make invalid data unrepresentable at the schema level. Cost: a migration per new spec field.

**Correction (E4).** v1.0 then contradicted itself by putting the hardest structures — `m2_slots`, `pcie_slots`, `connectors`, `radiator_support` — into a `jsonb` column. Those are *precisely* the fields the compatibility rules query, so the justification above argued against exactly what the schema did.

**These four become child tables**, not JSONB:

```
m2_slots          part_id, slot_index, key, lengths[], pcie_gen, lane_source, shared_with[]
pcie_slots        part_id, slot_index, physical_size, electrical_lanes, gen, bifurcation
power_connectors  part_id, connector_type, count            -- both PSU-side and GPU-side
radiator_mounts   part_id, position, sizes_mm[], max_thickness_mm
```

This also fixes a second problem review surfaced: **provenance is per-field, and a JSONB blob has one confidence value for an entire array.** Child rows can carry per-row confidence, which is what confidence gating actually requires (§11.4). The `extra` jsonb column remains, for genuinely unstructured long-tail attributes only.

The claim that "the field set stabilizes after the first few categories" was also wrong. New sockets, connector standards, and SKU revisions make migrations routine. Plan for them rather than assuming they stop.

### 11.2 Core schema

```
manufacturers        id, name, slug, logo_url

parts                id, category, manufacturer_id, model, mpn, upc[], slug,
                     release_date, msrp_cents, status(active|eol|announced),
                     image_url, popularity_score, created_at, updated_at

part_field_confidence part_id, field_name, confidence(VERIFIED|EXTRACTED|INFERRED),
                     source, verified_by, verified_at

<category tables>    part_id (PK/FK) + typed spec columns per Appendix A + extra jsonb

retailers            id, name, slug, affiliate_program, region, logo_url,
                     is_enabled, source_type(api|feed|scraper)

offers               id, part_id, retailer_id, url, affiliate_url,
                     price_cents, shipping_cents, currency, in_stock,
                     condition, fetched_at, source_id
                     seller_name, fulfilment(direct|marketplace), location_id
                     UNIQUE (part_id, retailer_id, condition, seller_name, location_id)
                     -- E5: the original 3-column key silently collapsed multiple
                     -- marketplace sellers, bundles, and store pickup locations
                     -- into one row, discarding the cheapest offer at random.

price_history        part_id, retailer_id, price_cents, recorded_at
                     (partitioned monthly; daily min/avg rollups for charting)

users                (managed by Supabase Auth)

builds               id, user_id (nullable), slug, name, description,
                     purpose, visibility(private|unlisted|public),
                     created_at, updated_at, view_count

build_parts          build_id, part_id, category, quantity, position

build_snapshots      build_id, total_cents, estimated_watts, finding_summary,
                     captured_at

cpu_motherboard_support  cpu_id, motherboard_id, min_bios_version, notes
                         (the QVL/BIOS-support join — required for rule COMPAT_BIOS)
```

### 11.3 Spec schema as a single source of truth

Each category's spec definition is declared **once**, in TypeScript, and generates:

- the database migration,
- the Zod validation schema,
- the TypeScript types used by the engine,
- the filter facet configuration in the browse UI,
- the display grouping, units, and tooltip copy on part detail pages,
- the extraction target schema for AI-assisted spec ingestion.

This is the highest-leverage decision in the data layer: it makes adding a spec field a one-file change and structurally prevents the engine, the UI, and the ingestion pipeline from drifting apart.

### 11.4 Data quality model

| Confidence | Meaning | Permitted use |
|---|---|---|
| `VERIFIED` | Human-confirmed against a manufacturer source | Any rule, including BLOCKER |
| `EXTRACTED` | Machine-parsed from a spec sheet, unreviewed | WARNING and below |
| `INFERRED` | Derived or defaulted | INFO and below; never surfaced as fact |

Every part detail page exposes a "report incorrect spec" affordance feeding a review queue. Corrections are the cheapest quality mechanism available and should be built in v1.

---

## 12. Data Ingestion Pipeline

### 12.1 Architecture

A standalone worker service, deployed separately from the web app, structured as a job queue with pluggable source adapters.

```
Scheduler → Queue → SourceAdapter.fetch() → parse → normalize
          → match/dedupe → upsert offers → append price_history
          → invalidate cache → emit metrics
```

**The `PriceSource` interface** is the central abstraction. Every source — official API, merchant feed, or scraper — implements the same contract:

```ts
interface PriceSource {
  id: string
  type: 'api' | 'feed' | 'scraper'
  fetchOffers(parts: PartRef[]): Promise<RawOffer[]>
  health(): SourceHealth
}
```

Consequences: adding a retailer touches one file; a scraper can be swapped for an official API with zero application changes; and any source can be killed at runtime via a feature flag without a deploy.

### 12.2 Source tiers

| Tier | Type | Examples | Notes |
|---|---|---|---|
| 1 | Official APIs | eBay Browse API; Best Buy API (availability varies) | Legally clean, stable, rate-limited. Start here |
| 2 | Affiliate product feeds | Impact / CJ / Rakuten merchant catalogs (Newegg and others) | Bulk CSV/XML, updated daily. High coverage, low freshness |
| 3 | Amazon | Amazon | ⚠️ **Terms in v1.0 are obsolete (E8).** PA-API was replaced in 2026; the successor programme reportedly requires ~10 qualifying sales in 30 days and revokes access after a sales-free period. **Verify current terms in P0 Task 2 before planning around Amazon at all.** Do not assume it is available at launch |
| 4 | Scrapers | Retailers without programs | Isolated adapter; see §12.4 |

*All specific program terms must be re-verified at implementation time — affiliate program rules change.*

### 12.3 Part matching & deduplication

The hardest correctness problem in ingestion: mapping a retailer's listing to our canonical part.

1. **Exact match** on MPN or UPC/EAN → accept.
2. **Normalized-title match** — strip retailer boilerplate, normalize brand aliases and model tokens → accept above a strict threshold.
3. **Embedding similarity** on title + brand + key specs → route to a review queue, not to auto-accept.
4. **Unmatched** → logged for catalog expansion.

**Invariant:** a mismatched offer is worse than a missing offer, because it shows a wrong price on the right part. Ambiguous matches are always rejected, never guessed.

### 12.4 Scraper isolation

Scrapers are treated as an untrusted, expendable subsystem:

- Separate process, separate IP pool, separate failure domain from API/feed sources.
- Per-retailer kill switch, exponential backoff, and a circuit breaker that opens after N consecutive failures.
- Conservative request rates. `robots.txt` respected where a source's terms permit our use case at all.
- **The site must remain fully functional with every scraper disabled.** This is a hard architectural requirement and is verified by an automated test that runs the app with all `type: 'scraper'` sources off.
- All scraper output is treated as lower-trust: offers are cross-checked against feed/API prices where both exist, and outliers beyond a threshold are quarantined rather than displayed.

### 12.5 Freshness policy

| Part tier | Refresh interval |
|---|---|
| Top 200 by popularity | 30–60 minutes |
| Active catalog | 6–12 hours |
| EOL / long tail | 24–48 hours |

Offers older than 24h show a staleness indicator; older than 72h are hidden entirely. **We would rather show no price than a wrong one.** This rule wins over §14.4, which v1.0 contradicted by promising last-known prices during a total source outage (E3) — in that case the UI shows an explicit no-current-price state, not a stale number.

**`fetched_at` measures when we polled, not when the merchant changed the price.** Polling a daily feed every 30 minutes does not make it 30 minutes fresh, and the table above describes poll cadence, not truth. Each source therefore declares its own **maximum useful freshness**, and the displayed staleness is `max(age_since_fetch, source_update_interval)`. A source whose real update interval exceeds 24h can never show a "current" price, however often we poll it.

### 12.6 Spec ingestion

Distinct from price ingestion and mostly a one-time-per-part cost.

1. Acquire the manufacturer spec sheet (HTML or PDF).
2. LLM-assisted structured extraction against the category's generated schema (§11.3), producing `EXTRACTED`-confidence fields.
3. Automated sanity checks: units, plausible ranges, cross-field consistency.
4. Human review queue, prioritized by (a) whether the field feeds a BLOCKER rule and (b) part popularity. Approving promotes fields to `VERIFIED`.

**Cost — corrected (E1).** At ~10–20 minutes of human review per part, 2,000 parts is **333–667 hours: 42–83 workdays**, not the 15–20 days v1.0 claimed. Those two figures were in the same document and could not both be true.

This is the single largest cost in the entire project, engineering included, and it is the reason [P0 Task 5](plans/00-data-feasibility-gate.md) measures the real per-part rate with a timer before anything is built against it. If the measured median exceeds ~8 minutes, the catalog is not solo-achievable at 2,000 parts and the launch scope drops to 300–500 current-generation parts.

Do not re-estimate this. Measure it.

---

## 13. AI Architecture

### 13.1 The central constraint

**The LLM never selects parts and never states prices.** It translates language into structure at the front, and structure into language at the back. The deterministic solver sits in between.

```
user text → [LLM: extract BuildIntent] → [SOLVER: deterministic, catalog-bound]
          → validated build → [LLM: explain, grounded in the build + specs] → user
```

This is what makes an AI-native product trustworthy rather than a demo.

**Scope of the guarantee (E6).** Hallucinated **part identities and prices** are structurally impossible, because the model never names a part and never reads a price. That guarantee does **not** extend to everything the explanation model says. It can still invent thermals, acoustics, benchmark figures, upgrade headroom, or a bare comparative like "this one runs cooler" — none of which a currency-format validator detects.

Two additional controls are therefore required, and v1.0 was wrong to imply the architecture alone was sufficient:

- **Claim whitelisting.** Explanations may assert only from spec fields present in the supplied context. Performance, thermal, and acoustic claims are prohibited outright until benchmark data is sourced in Phase 2 — the model is given no such data, so any such claim is fabricated by construction.
- **Comparative grounding.** Any comparative ("cheaper", "faster", "quieter") must cite the two `part_id`s and the field being compared. Uncited comparatives are stripped by the same post-generation validator that handles prices.

### 13.2 `BuildIntent` — the structured contract

Extracted via forced tool-use (the model must call the tool; free prose is rejected):

```ts
type BuildIntent = {
  budget: { total_cents: number, flexibility: 'strict' | 'soft' }
  primary_use: 'gaming' | 'creative' | 'productivity' | 'ai_ml' | 'server' | 'general'
  workloads: string[]              // named games or applications
  target_resolution?: '1080p' | '1440p' | '4k'
  target_framerate?: number
  priorities: Array<'performance' | 'quiet' | 'small' | 'aesthetics' | 'upgradeability' | 'efficiency'>
  constraints: {
    max_size?: 'itx' | 'matx' | 'atx' | 'any'
    brand_preferences?: { cpu?: 'amd' | 'intel', gpu?: 'nvidia' | 'amd' | 'intel' }
    reuse_parts?: PartRef[]        // for the upgrade path
    must_include?: PartRef[]
  }
  includes_peripherals: boolean
  confidence: Record<string, number>   // per-field; low values drive the gap-fill questions
}
```

The `confidence` map is what makes gap-fill precise: we ask only about fields the model was genuinely unsure of, instead of asking everyone the same three questions.

### 13.3 The build solver *(deterministic)*

Not an LLM. A constrained optimizer over the live catalog.

1. **Budget allocation.** Apply a use-case profile that distributes budget across categories (e.g. gaming at 1440p → GPU ~35–40%, CPU ~15%, with floors and ceilings per category). Profiles are hand-tuned data, versioned and testable.
2. **Candidate generation.** For each category, query parts within the allocated band, ranked by a value score.
3. **Constrained search — corrected (E7).** v1.0 specified beam search and claimed it either returns a valid build or proves none exists. **That claim is false:** a bounded beam can discard the only partial build that leads to a valid completion, so "no valid build exists" may simply be wrong, and results depend on category ordering and beam width.

   Use **branch-and-bound over a CSP formulation** instead: exact total-cost constraints, compatibility as constraints rather than post-filters, and a bound derived from the best complete build found so far. It can report infeasibility honestly, because exhausting the search space is a proof rather than a heuristic.

   In-search pruning is also only sound for **monotonic** constraints — ones that cannot become satisfied by adding more parts. Slot assignment, radiator placement, lane sharing, and connector allocation are *assignment* problems: a partial configuration can look invalid under one placement and be valid under another. Those must be deferred to the feasibility pass over complete candidates, never used to prune.
4. **Rebalancing.** If a category cannot be filled within budget, reallocate from the most over-provisioned category and retry. If no valid build exists, return a structured explanation of the binding constraint.
5. **Scoring.** Rank complete builds by weighted fit to the stated priorities.

**Why deterministic matters:** it is testable, explainable, fast (< 500ms), free per call, and reproducible. The same request yields the same build, which is a property users notice and trust.

### 13.4 Models & cost

| Surface | Model | Rationale |
|---|---|---|
| Intent extraction | `claude-sonnet-5` | Low latency, structured output; the task is bounded |
| Explanations & critique | `claude-sonnet-5` | Streaming, conversational, grounded by supplied context |
| Spec extraction (batch, offline) | `claude-opus-5` | Accuracy dominates; runs offline, latency irrelevant |
| Budget profile tuning (offline) | `claude-opus-5` | Rare, high-judgment |

**Cost controls:** prompt caching on the static system prompt and spec context; cache intent extraction by normalized input hash; stream all user-facing responses; hard per-session token cap; per-user rate limits. Target ≤ $0.05 per completed guided build.

### 13.5 Grounding & guardrails

- All AI context is assembled server-side from the database. The model receives only real part records.
- Responses must cite `part_id` and spec field names; the client renders these as links.
- A post-generation validator scans responses for any number formatted as a price and confirms it matches a live offer; mismatches are stripped.
- Out-of-catalog questions return an explicit "I don't have data on that."
- Prompt-injection surface: user-supplied build names and descriptions are data, never instructions. They are delimited and the system prompt states they carry no authority.
- Every AI response has a visible "how was this generated?" affordance.

---

## 14. System Architecture

### 14.1 Services

| Service | Platform | Responsibility |
|---|---|---|
| **Web app** | Next.js 15 (App Router), TypeScript, on Vercel | UI, SSR/ISR, API routes, auth, AI orchestration |
| **Database** | Postgres via Supabase | Catalog, offers, builds, auth, RLS |
| **Ingestion worker** | Node + TypeScript on Railway | Scheduling, source adapters, matching, upserts |
| **Scraper pool** | Isolated process on Railway | Scraper adapters only, separate egress |
| **Cache** | Vercel Data Cache + Postgres materialized views | Catalog snapshots, facet counts, price rollups |
| **Object storage** | Supabase Storage | Part images, generated OG images |

Shared code (spec schemas, the rules engine, types) lives in a `packages/` workspace consumed by both the app and the worker. **The rules engine has zero runtime dependencies** so it can ship to the browser without weight.

### 14.2 Repository layout

```
apps/
  web/                  Next.js application
  worker/               Ingestion + scheduling
packages/
  schema/               Spec definitions → SSOT for DB, types, facets, UI
  engine/               Compatibility rules engine (pure, isomorphic, zero-dep)
  solver/               Deterministic build solver
  sources/              PriceSource adapters (api | feed | scraper)
  ui/                   Design system components
  db/                   Drizzle schema, migrations, queries
docs/
  PRD.md
```

### 14.3 Rendering & caching strategy

| Surface | Strategy |
|---|---|
| Homepage, marketing | Static |
| Category browse | Server-render the first page; ship the full category dataset (compressed) for client-side filtering |
| Part detail | ISR, 1h revalidate; offers fetched fresh client-side |
| Public build pages | ISR, 1h revalidate — keeps totals current without rebuilds |
| Builder | Client-side, URL-encoded state, engine runs locally |
| AI endpoints | Edge runtime, streamed |

**Payload budget:** a full category dataset must stay under 500KB gzipped. This is achievable with a compact columnar encoding of spec fields and is what makes sub-100ms filtering possible. If a category exceeds it, we paginate server-side rather than degrade the interaction.

### 14.4 Failure modes and degradation

| Failure | Behavior |
|---|---|
| One price source down | Fewer offers shown; source health noted internally; no user-visible error |
| All price sources down | Last-known prices shown with prominent staleness warning |
| LLM unavailable | Guided flow falls back to the chip questionnaire; explanations show a retry affordance; builder is unaffected |
| Solver finds no valid build | Structured explanation of the binding constraint plus the nearest valid alternative |
| Database read replica lag | Serve from cache; builder is fully client-side and unaffected |

---

## 15. Design System & Motion Specification

> **Decided 2026-08-03** (§21 decision 2). This section was previously a recommendation; the visual direction is now settled as the dimensioned-drawing interpretation of "Technical Instrument" described in [`experience.md`](experience.md) §15. §15.2 below carries exact, binding values. §15.1, §15.3 and §15.4 are unchanged and were always binding.

### 15.1 Direction: "Technical Instrument"

The product should feel like a precision measuring tool, not a store and not a chatbot. Reference points: an oscilloscope UI, a professional audio interface, Linear's density discipline. The emotional target is *confidence* — the user should feel the tool knows things.

Concretely:
- **Dark-first**, with a genuine light mode (not an inverted afterthought).
- **Data-dense but not cramped.** Generous line-height, tight component padding.
- **Restrained color.** Neutral surfaces carry the interface; color is reserved almost entirely for compatibility severity and data visualization, so that a red badge is unmissable.
- **Monospace for all numbers.** Prices, clock speeds, dimensions, wattages. Tabular figures so columns align. This single choice does more for the "instrument" feel than anything else.
- **Real depth, sparingly.** Layered surfaces and subtle borders rather than heavy shadows.

### 15.2 Foundations

| Token group | Specification |
|---|---|
| Type | Display: **Archivo**. Body/UI: **IBM Plex Sans**. Numeric/data: **IBM Plex Mono**, tabular figures, everywhere a number appears. All open-licence and self-hosted — no third-party font CDN, as required by the CSP rule in §16.4. Scale: 12/13/14/16/20/24/32/48 |
| Color | **Four** neutral tokens plus one accent, and five semantic colors — the four engine severities plus `success`, which is not a `Severity`. **All are per-theme**; exact values below |
| Spacing | 4px base, 4/8/12/16/24/32/48/64 |
| Radius | 6px default, 10px cards, 2px badges |
| Elevation | 3 levels, expressed as border + subtle shadow, not shadow alone |
| Density | Two modes: comfortable (default, Fiona) and compact (Eli). Persisted per user. Density changes **spacing only** — never font size |

**Typography supersedes the earlier "Inter or Geist / JetBrains Mono or Geist Mono" recommendation.** Plex has equivalent legibility with an origin in exactly this kind of document, and the choice cannot be made cheaply once the design system ships.

#### Neutral tokens and the accent

| Token | Dark | Light | Role |
|---|---|---|---|
| `substrate` | `#0E1113` | `#F2F0EA` | Page ground. Near-black with a faint green cast; light is datasheet paper, not white |
| `board` | `#171B1D` | `#FFFFFF` | Raised surfaces: cards, panels, table headers |
| `silkscreen` | `#E8E6E0` | `#14181A` | Primary text |
| `etch` | `#8A9295` | `#5A6265` | Secondary text, rules, dimension lines |
| `pad` | `#C9A227` | `#86690E` | **The only accent.** Interactive affordances exclusively — links, focus, active state. Never decorative |

#### Semantic colors

Four of these are `Severity` members in `@anvil/engine`; **`success` is not.** It is a semantic colour with no corresponding severity, so a `SEVERITY_META`-style map keyed on `Severity` covers four entries, not five.

Values are **theme-specific and must be**. No single shade can satisfy the 4.5:1 requirement in both themes: clearing it against dark `board` requires relative luminance ≥ 0.22246, and against light `substrate` requires ≤ 0.15475. Those ranges do not overlap, so a shared value is arithmetically impossible, not merely undesirable.

| Token | Dark | vs `substrate` / `board` | Light | vs `substrate` / `board` |
|---|---|---|---|---|
| `blocker` | `#FF7B72` | 7.51 / 6.88 | `#B3261E` | 5.74 / 6.54 |
| `warning` | `#F0913A` | 7.96 / 7.28 | `#8F4A08` | 5.85 / 6.66 |
| `info` | `#79B8FF` | 9.13 / 8.35 | `#1B4FBF` | 6.32 / 7.20 |
| `optimization` | `#C0A9F5` | 9.24 / 8.45 | `#6A35C4` | 6.31 / 7.19 |
| `success` | `#5FD68A` | 10.35 / 9.47 | `#1E6B37` | 5.73 / 6.54 |

Ratios are WCAG 2.1 relative-luminance contrast, measured 2026-08-03. They are recorded so a later edit that breaks one is visible in the diff.

**`warning` is orange rather than amber, deliberately.** A conventional amber sits about 11° from the gold accent in OKLCH hue, which is not a distinguishable difference — the accent would read as a warning, the exact failure the single-accent rule exists to prevent. Pulling it to orange gives 31° (dark) and 33° (light) of separation. This also moves it toward `blocker` red, leaving it roughly equidistant between the two; there is no arrangement of a gold accent that clears both generously. The residual risk is carried by the icon-and-label rule below, not by hue.

#### Accessibility constraints on the palette

These are requirements, not targets. **If an assertion fails, the color changes — never the threshold.**

1. Body text (`silkscreen`) and secondary text (`etch`) pass **4.5:1** against **both** `substrate` and `board`, in both themes. Asserting against `substrate` alone is insufficient: `board` is the harder surface in dark, and it is where cards, panels and table headers put most secondary text.
2. Every severity color passes **4.5:1** against **both** `substrate` and `board` in its own theme.
3. `pad` passes **4.5:1** against both surfaces. It is a link color, and links are text. The **3:1** figure in §16.2 is the separate minimum for non-text focus indicators.
4. `pad` maintains **≥25° OKLCH hue separation** from every severity color, in both themes. The accent must never be mistaken for a verdict.
5. Severity is **never conveyed by color alone** — every severity carries a distinct icon and a text label.

Contrast is asserted over role-specific foreground/background pairs, never over every pair of tokens: `board` on `substrate` is 1.09:1 in dark and 1.14:1 in light *by design*, being adjacent surfaces, so a whole-matrix assertion fails on its first intentional pair.

### 15.3 Motion specification

Motion is functional. Every animation must explain a state change or express a physical relationship; decorative motion is cut.

| Interaction | Specification |
|---|---|
| Part enters a slot | 220ms, spring (stiffness 300, damping 30), slight scale-in from 0.96. Communicates "this snapped into place" |
| Compatibility state change | 160ms color/icon crossfade. Never a flash or shake |
| Blocker appears | Slot border pulses once, 400ms. One pulse — repeated motion reads as an error state and creates anxiety |
| Wattage / price totals | Digits roll to the new value over 300ms with easing. Makes cost consequences legible as you build |
| Guided build reveal | Staged: parts land sequentially, 80ms apart, ~1.2s total. This is the product's signature moment and warrants the extra deliberateness |
| Panel open/close | 180ms ease-out, transform + opacity only |
| Filter application | List reflows with 120ms FLIP transitions on surviving rows |
| Page transitions | View Transitions API where supported; instant fallback |

**Rules:** `prefers-reduced-motion` disables all non-essential motion and reduces the rest to instant state changes — with the guided reveal falling back to a single fade. No animation exceeds 400ms except the guided reveal.

**Animatable properties.** The binding rule is that motion must **never trigger layout**. Animating any of these is a defect:

`width` · `height` · `top` · `right` · `bottom` · `left` · `inset` · `margin` · `padding` · `font-size` · `border-width`

Everything else in this section is permitted: `transform` and `opacity` do the structural work, and `color`, `background-color`, `border-color`, `box-shadow` and `outline-color` carry the state changes this section explicitly requires.

> **This supersedes "all motion is transform/opacity only," which contradicted the table above it.** That rule and the 160ms colour/icon crossfade and the 400ms border pulse could not all hold — colour is neither `transform` nor `opacity`, though it is also not layout-triggering. The allow-list was the mistaken half; the intent, which was to forbid layout thrash, is preserved exactly. Corrected 2026-08-03, found while planning P5.

### 15.4 Signature interactions

Three moments that should be memorably good, because they're what people screenshot:

1. **The guided reveal.** A sentence becomes a machine, part by part, with the verdict assembling alongside.
2. **The live wattage meter.** A continuously updating gauge showing estimated draw against selected PSU capacity, with the headroom band shaded. It moves as you swap parts, making an invisible constraint tangible.
3. **The clearance visualizer.** For every physical-clearance check, a small to-scale diagram showing the two measurements — cooler height against case ceiling, GPU length against case depth. This turns the most abstract failure class into something instantly legible, and it is 2D SVG driven by numbers we already have, at a tiny fraction of 3D's cost.

---

## 16. Non-Functional Requirements

### 16.1 Performance budgets

| Metric | Target |
|---|---|
| LCP (part page, build page) | < 1.8s |
| INP | < 200ms |
| CLS | < 0.05 |
| Compatibility evaluation | < 50ms for a full 8-part build |
| Client-side filter response | < 100ms at 2,000 rows |
| Guided flow, submit → first part | < 4s (p90) |
| Build page TTFB (cached) | < 400ms |
| JS bundle, builder route | < 250KB gzipped |

### 16.2 Accessibility — WCAG 2.2 AA, non-negotiable

- Full keyboard operability for the builder, including slot navigation and part selection.
- Compatibility findings announced via `aria-live="polite"`; new blockers via `assertive`.
- Severity conveyed by icon + text, never color alone.
- Visible focus indicators meeting 3:1 contrast against adjacent colors.
- All spec tables use proper `<table>` semantics with scoped headers.
- Charts have accessible table equivalents.
- Automated axe checks in CI plus manual screen-reader passes (NVDA, VoiceOver) on the builder and part pages before launch.

### 16.3 SEO

Public build pages and part pages are the distribution engine.

- Server-rendered; must be fully readable with JavaScript disabled.
- JSON-LD: `Product` + `AggregateOffer` on part pages, `ItemList` on build pages, `BreadcrumbList` throughout.
- Dynamic OG images per build and per part.
- Programmatic sitemap, split by type, regenerated on publish.
- Canonical URLs; filter permutations are `noindex` to avoid crawl-budget waste.
- Programmatic comparison pages (`/compare/{a}-vs-{b}`) for high-intent queries — Phase 2.

### 16.4 Security & privacy

- Row-level security on all user data; builds are private by default and readable only by owner unless published.
- All secrets server-side; no API keys in client bundles.
- Rate limiting on AI endpoints (per IP and per user) and on all write endpoints.
- Affiliate parameters appended server-side at render, never trusted from the client.
- User-generated content (build names, descriptions) escaped on render and treated as inert data in AI prompts.
- CSP with no `unsafe-inline`.
- CCPA/GDPR: data export and full deletion within 30 days; a cookie/consent layer if analytics are non-essential.
- FTC-compliant affiliate disclosure on every page carrying affiliate links.

### 16.5 Internationalization readiness

Not exposed in v1, but the schema must not preclude it: all money stored as integer cents with an explicit currency code; retailers carry a region; all user-facing strings live in a message catalog from day one. This costs little now and avoids a migration later.

---

## 17. Analytics & Instrumentation

**Tool:** PostHog (product analytics + session replay + feature flags in one, self-hostable if privacy demands it later).

**Core events:**

| Event | Key properties |
|---|---|
| `guided_flow_started` | entry_point |
| `intent_extracted` | budget, use_case, confidence_low_fields |
| `gap_question_answered` | field, answer |
| `build_generated` | duration_ms, total_cents, solver_iterations, fallback_used |
| `build_mutated` | category, action (add/swap/remove), source (manual/suggestion) |
| `finding_raised` | rule_id, severity |
| `finding_resolved` | rule_id, resolution (swap/remove/override) |
| `explanation_requested` | part_id, surface |
| `build_saved` / `build_published` | build_id |
| `export_clicked` | build_id, retailer, total_cents |
| `affiliate_click` | part_id, retailer, price_cents |

**Instrumentation the product depends on, not just the business:**
- `finding_raised` by `rule_id` reveals which rules fire in practice — and a rule that fires constantly is usually a false positive to investigate.
- `finding_resolved` with `resolution: override` is the strongest available signal of a wrong verdict.
- Solver fallback and rebalance rates indicate whether budget profiles are miscalibrated.

**Data quality dashboards (internal):** source health per retailer, offer freshness distribution, unmatched-listing volume, spec-field verification coverage by category, and BLOCKER-field coverage — which gates deploys.

---

## 18. Monetization

**Primary: affiliate revenue.** Commission on parts purchased through export links. Typical PC-component rates run low single-digit percentages, and GPUs and CPUs — high-ticket, high-intent — carry the volume.

Unit-economics sketch, to be validated rather than assumed:
- Average completed build: ~$1,200
- Export click-through on completed builds: target 40%
- Blended commission: ~2.5%
- Attributed conversion: ~15%
- ⇒ ~$4.50 per completed-and-exported build

This means the business scales on **completed builds**, not pageviews — which is precisely why the North Star metric is builds exported, and why guided-flow completion rate is an activation metric rather than a vanity one.

**Deliberately not in v1:** display ads (destroys the interface we're differentiating on), paid tiers (nothing to charge for yet), sponsored placement (destroys the trust that is the entire product).

**Phase 3 candidates, in preference order:** a genuinely useful paid tier (price alerts, build history, deal notifications), then editorial/newsletter sponsorship, then a licensed compatibility API for retailers and system integrators — which is the most interesting long-term business here, since the constraint dataset is the asset.

**Disclosure:** affiliate relationships disclosed clearly on every page with affiliate links, and ranking must never be influenced by commission rate. This is both an FTC requirement and the product's core trust promise.

---

## 19. Legal & Risk Register

| Risk | Severity | Mitigation |
|---|---|---|
| Scraping violates retailer ToS; cease-and-desist or IP blocking | High | Scrapers are one isolated adapter; the site is fully functional without them (automatically tested). Per-retailer kill switch. Migrate each retailer to an official program as soon as one is available |
| Amazon PA-API access revoked for insufficient sales | Medium | Do not depend on Amazon at launch; add it once traffic exists. No single source may exceed 40% of offer coverage |
| Wrong compatibility verdict causes a real financial loss | High | Confidence gating (no BLOCKER on unverified data), golden-build regression corpus, explicit disclaimer, user-facing correction reporting |
| AI hallucinates a part or price | High | Structurally prevented — the LLM never selects parts or reads prices. Post-generation price validation as a second net |
| Product image copyright | Medium | Use only manufacturer/affiliate-program-provided imagery under program terms. No hotlinking, no scraped photography |
| Trademark use of brand names | Low | Nominative fair use; no logos implying endorsement; clear "not affiliated with" footer |
| Spec data errors at scale | Medium | Human review queue prioritized by BLOCKER-relevance and popularity; user correction reports; deploy gate on BLOCKER-field coverage |
| Incumbent copies the guided flow | Medium | The moat is the constraint dataset, not the flow. Ship depth they'd need months to match |
| Solo-founder bus factor | High | Aggressive documentation, typed contracts between packages, no undocumented tribal knowledge in ingestion |
| Hosting/proxy costs outrun affiliate revenue | Medium | Model costs per phase; scraping is the dominant variable cost — cap it and expand paid sources only as revenue supports it |

**Disclaimer requirement:** the site must carry a clear, persistent statement that compatibility results are provided as guidance, that users should verify critical clearances against manufacturer specifications, and that we accept no liability for purchase decisions. Place it in the footer and in the build export flow — not buried in Terms.

---

## 20. Roadmap & Effort Estimates

Estimated for a **solo, AI-assisted developer**. Ranges reflect genuine uncertainty in data work, which is the least predictable component.

### Phase 0 — Data Feasibility Gate (2 weeks, hard-capped)
Measures offer coverage, match precision, verification rate, and source availability against pre-committed thresholds, then declares GO, DESCOPE, or STOP. See [P0](plans/00-data-feasibility-gate.md). **Nothing below starts until this clears.**

### Phase 0.5 — Foundations (2–3 weeks)
- Monorepo, CI, Vercel + Railway + Supabase provisioning
- `packages/schema` spec-definition system and code generation
- Database schema and migrations for 8 categories
- Design system foundations: tokens, primitives, theming, motion utilities
- Auth, RLS policies
- Rules-engine test harness and golden-build corpus format

**Exit:** an empty but fully wired application; one category's schema generating DB, types, and facets end to end.

### Phase 1 — MVP (~24 weeks solo, or ~16 if P0 returns DESCOPE)

> **Corrected (E2).** v1.0 said 9–13 weeks. The per-workstream estimates below sum to more than that on their own, and the sequencing table assumed a second developer. The authoritative schedule is the week-by-week in the [plan index](plans/index.md); the ranges below are per-workstream effort, not calendar time, and they do not overlap for one person.
| Workstream | Estimate |
|---|---|
| Compatibility engine — all rules + full test suite | 2–3 wks |
| Catalog seeding — 8 categories, ~2,000 parts, spec extraction + human verification | 3–4 wks *(largest single risk)* |
| Ingestion pipeline — 3 sources, matching, scheduling, health | 2 wks |
| Manual builder + compatibility UI | 2 wks |
| Browse, filter, compare, part detail pages | 1.5 wks |
| Guided flow — intent extraction, solver, reveal | 2 wks |
| AI explanations + critique | 1 wk |
| Build pages, sharing, SEO, OG images | 1 wk |
| Accounts, saved builds, guest migration | 0.5 wk |
| Polish, a11y audit, performance, launch prep | 1.5 wks |

*(Workstreams overlap; the range accounts for that.)*

**Exit:** all §7.3 acceptance criteria met.

### Phase 2 — Depth (6–9 weeks)
Performance modeling, upgrade-path flow, price alerts, monitors and peripherals, expanded retailers, programmatic comparison pages.

### Phase 3 — Distribution (8–12 weeks)
Community layer, editorial, international expansion.

### Phase 4 — Spatial (open-ended)
3D previewer. Gated on a viable model-sourcing strategy, which is a content and licensing question that should be answered before any engineering starts.

**Critical path:** catalog seeding. Every downstream feature depends on verified spec data, and it is the one workstream that cannot be accelerated by writing code faster. Start it in Phase 0, in parallel with everything else.

---

## 21. Open Decisions

Everything below needs your input before implementation planning. Each carries my recommendation.

| # | Decision | Recommendation |
|---|---|---|
| 1 | **Product name and domain** | Needed before build pages ship, since URLs are permanent. Should be short, memorable, and not hardware-jargon |
| 2 | ~~**Visual direction** (§15 is unconfirmed)~~ | **DECIDED 2026-08-03 — the dimensioned-drawing direction in [`docs/experience.md`](experience.md) §15.** Same "Technical Instrument" thesis as §15 below, made specific enough to build from: Archivo for display, IBM Plex Sans for body, IBM Plex Mono with tabular figures for every number, a single gold accent used only for interactive affordances, and the dimension line as the one signature device at three scales. Severity colours, accessibility constraints, motion rules and performance budgets in §15–§16 are unchanged and remain binding. Typography supersedes §15.2's Inter/Geist. Decided before P5 because typography cannot be changed cheaply once the design system ships |
| 3 | **Launch category depth vs breadth** | 8 categories done completely, per the MVP. Adding monitors and peripherals before the core is verified dilutes the one thing that differentiates us |
| 4 | **Human spec-verification capacity** | This is the schedule's binding constraint. If you can't commit ~3 weeks of review time, cut the catalog to ~800 parts (current gen only) rather than shipping unverified specs |
| 5 | **Scraper aggressiveness at launch** | Launch on APIs and feeds only; enable scrapers per-retailer after the site is stable. Keeps two hard problems from failing simultaneously |
| 6 | **Analytics privacy posture** | PostHog cloud with a consent banner. Self-host only if you want to avoid the banner |
| 7 | **Price history backfill** | Start collecting at launch and accept empty charts for 90 days. Backfilling from third parties is legally murky and not worth it |

---

## Appendix A — Spec Field Dictionary

Fields marked **B** feed BLOCKER rules and therefore require `VERIFIED` confidence for every catalog part.

### CPU
`socket`**B** · `microarchitecture` · `codename` · `p_cores` · `e_cores` · `threads` · `base_clock_mhz` · `boost_clock_mhz` · `tdp_w` · `ppt_w`**B** · `l2_cache_kb` · `l3_cache_kb` · `memory_types[]`**B** · `max_memory_speed_mts` · `memory_channels` · `max_memory_gb`**B** · `ecc_support` · `supported_module_classes[]`**B** *(UDIMM/CUDIMM/RDIMM/LRDIMM — server memory is electrically different and will not POST in a desktop)* · `integrated_graphics`**B** · `pcie_version` · `pcie_lanes` · `included_cooler` · `unlocked` · `lithography_nm`

### GPU
`chipset` · `vram_gb` · `vram_type` · `vram_bus_bits` · `boost_clock_mhz` · `tbp_w`**B** · `transient_multiplier`**B** · `recommended_psu_w`**B** · `length_mm`**B** · `height_mm`**B** · `thickness_mm` · `slot_width`**B** · `power_connectors[]`**B** *(type + count)* · `outputs[]` *(port type, version, count)* · `pcie_interface` · `fan_count`

### Motherboard
`socket`**B** · `chipset`**B** · `form_factor`**B** · `memory_type`**B** · `memory_slots`**B** · `max_memory_gb`**B** · `supported_speeds_mts` · `m2_slots[]`**B** *(child table: key, lengths, **protocols** (nvme/sata — a 2280 SATA drive will not run in an NVMe-only slot), pcie_gen, lane_source, shared_with)* · `sata_ports`**B** · `pcie_slots[]`**B** *(physical_size, electrical_lanes, gen, bifurcation)* · `vrm_phases` · `rear_io` · `internal_headers`**B** *(usb2, usb3, usb_c_front, fan, argb, rgb counts)* · `wifi_standard` · `ethernet_gbps` · `bios_flashback`**B** · `cpu_support[]`**B** *(child table: cpu_mpn, min_bios_version — matched against the part-level MPN, not a spec field)* · `shipped_bios_version`**B** *(nullable; null must be a confirmed absence, not an unfilled cell)* · `dimensions_mm`**B** *(width = edge along the rear I/O panel; depth = rear panel toward the case front — E-A16)* · `eps_connectors_required`**B** · `display_outputs[]`**B** *(video ports on the back panel; without these an iGPU is unusable)*

### Memory
`type`**B** · `module_class`**B** *(UDIMM/CUDIMM/RDIMM/LRDIMM/SODIMM)* · `speed_mts`**B** · `module_count`**B** · `module_capacity_gb`**B** · `cas_latency` · `timings` · `voltage_v` · `ecc` · `registered` · `height_mm`**B** · `heat_spreader` · `rgb` · `profile_type` *(XMP/EXPO)*

### Storage
`interface`**B** *(M.2 PCIe gen×lanes / SATA III / U.2)* · `form_factor`**B** *(2280/2260/22110/2.5"/3.5")* · `capacity_gb` · `nand_type` · `dram_cache` · `seq_read_mbs` · `seq_write_mbs` · `tbw` · `double_sided`**B** · `heatsink_included`**B** · `heatsink_height_mm`**B**

### Power Supply
`wattage`**B** · `efficiency_rating` · `atx_version`**B** · `form_factor`**B** · `length_mm`**B** · `modularity` · `connectors`**B** *(eps8, pcie8, 12v_2x6, sata, molex counts)* · `fanless_mode` · `warranty_years` · `oem_platform` · `protections[]`

### Case
`motherboard_support[]`**B** · `max_gpu_length_mm`**B** · `max_gpu_length_with_front_fan_mm`**B** · `max_gpu_thickness_slots`**B** · `max_motherboard_width_mm`**B** · `max_cooler_height_mm`**B** · `max_psu_length_mm`**B** · `psu_form_factor_support[]`**B** · `radiator_support`**B** *(per mount: sizes[], max_thickness_mm)* · `cages_block_front_radiator`**B** *(whether drive cages must come out for a front radiator)* · `bays_25`**B** · `bays_35`**B** · `fan_mounts` *(per position: size, count)* · `included_fans` · `front_io`**B** · `expansion_slots`**B** · `dimensions_mm` · `volume_liters` · `front_panel_material` · `side_panel_material` · `lighting_connector`**B** *(argb_5v/rgb_12v, nullable — the two connectors physically fit each other and mixing them destroys the devices)* · `side_panel_clearance_mm` *(nullable; power-cable bend room)* · `vertical_gpu_support`

### CPU Cooler
`type`**B** *(air / aio / custom)* · `height_mm`**B** · `socket_support[]`**B** · `tdp_rating_w` · `radiator_size_mm`**B** · `radiator_thickness_mm`**B** · `fan_thickness_mm`**B** · `ram_clearance_mm`**B** · `ram_clearance_height_limit_mm`**B** · `offset_design` · `noise_dba` · `fan_count` · `fan_size_mm` · `backplate_required`

---

## Appendix B — Full Rule Catalog

> **Amended by P2 execution, 2026-08-03.** Implemented: **56 rules — 28 BLOCKER,
> 15 WARNING, 10 INFO, 3 OPTIMIZATION.** The total matches this catalogue; the
> distribution does not, because several rules were reclassified for cause. The
> deltas below are authoritative where they disagree with the tables that follow.
>
> **Deleted**
> - `MEM_CHANNEL_CONFIG` — three DIMMs on a dual-channel CPU work; they run in
>   flex mode. This was a false blocker, the worst failure this engine can
>   produce. Replaced by `MEM_ASYMMETRIC_POPULATION` (INFO).
> - `CASE_EXPANSION_SLOTS` — duplicated `CLEARANCE_GPU_SLOTS` while the graphics
>   card is the only expansion card in the MVP catalogue, producing two findings
>   for one fault. Returns when capture and sound cards become categories.
>
> **Reclassified**
> - `BIOS_UPDATE_REQUIRED` → **`CPU_BOARD_FIRMWARE_SUPPORT`, raised to BLOCKER.**
>   A CPU absent from the board's support list, on a board with no BIOS
>   Flashback, is not a warning — it is a machine that will not start.
> - `M2_HEATSINK_CLEARANCE` — BLOCKER → **WARNING**. Deciding it truly blocks
>   needs each M.2 slot's position relative to the primary PCIe slot, which
>   Appendix A does not capture.
> - `MEM_MODULE_HEIGHT` — BLOCKER → **WARNING**. Tower-cooler fans are
>   height-adjustable, trading memory clearance against total height.
> - `PSU_OVERSIZED` — WARNING → **OPTIMIZATION**. Excess rated capacity is money
>   spent, not a risk.
> - `COOLER_TYPE_CASE` → **`CUSTOM_LOOP_UNVERIFIABLE` (INFO)**. Custom loops are
>   assembled from parts we do not track; the honest output is "we cannot check
>   this", not a pass or a fail.
>
> **Deferred**
> - `FAN_MOUNT_COUNT` — not implementable until fans are a category. The only
>   fans in a build today are `case.includedFans` and `cooler.fanCount`, both of
>   which fit by definition.
>
> **Moved to P8 (Solver)**
> - `BUDGET_MISALLOCATION`, `BETTER_VALUE_AVAILABLE`, `CPU_GPU_IMBALANCE` — each
>   needs live prices, budget profiles or performance data. The engine is pure
>   and catalog-free by design.
>
> **New**
> - **`CASE_LAYOUT_FEASIBILITY` (BLOCKER)** — independent case maxima do not
>   compose. A card, a radiator and a drive cage can each satisfy their own limit
>   while no single arrangement fits all three. No other rule can catch this,
>   because the fault is not in any one constraint.
> - **`RADIATOR_VRM_CONFLICT` (WARNING)** — only answerable once the radiator's
>   mount is known.

**BLOCKER** — the build will not work.

| ID | Rule |
|---|---|
| `SOCKET_CPU_MB` | CPU socket must match motherboard socket |
| `MEM_TYPE_MATCH` | Memory type must match both motherboard and CPU supported types |
| `MEM_SLOT_COUNT` | Module count must not exceed motherboard DIMM slots |
| `MEM_CAPACITY_MAX` | Total capacity must not exceed the lower of motherboard and CPU maximums |
| `FORM_FACTOR_MB_CASE` | Motherboard form factor must be supported by the case |
| `CLEARANCE_GPU_LENGTH` | GPU length must not exceed case maximum |
| `CLEARANCE_GPU_SLOTS` | GPU slot width must not exceed available case expansion slots |
| `CLEARANCE_COOLER_HEIGHT` | Air cooler height must not exceed case maximum |
| `COOLER_SOCKET_SUPPORT` | Cooler must support the CPU socket |
| `RADIATOR_MOUNT_SUPPORT` | AIO radiator size must be supported by at least one case mount |
| `PSU_FORM_FACTOR` | PSU form factor must be supported by the case |
| `CLEARANCE_PSU_LENGTH` | PSU length must not exceed case maximum |
| `PSU_WATTAGE_MIN` | PSU wattage must meet estimated system load |
| `PSU_EPS_CONNECTORS` | PSU EPS connector count must meet motherboard requirement |
| `PSU_PCIE_CONNECTORS` | PSU must provide the GPU's required power connectors, natively or via included adapter |
| `M2_FORM_FACTOR` | M.2 drive length must be supported by an available slot |
| `M2_SLOT_COUNT` | M.2 drive count must not exceed available slots |
| `SATA_PORT_COUNT` | SATA device count must not exceed motherboard ports |
| `DRIVE_BAY_COUNT` | 2.5"/3.5" drive count must not exceed case bays |
| `GRAPHICS_PRESENT` | Build must have either a discrete GPU or a CPU with integrated graphics |
| `MEM_MODULE_HEIGHT` | Memory height must not exceed cooler RAM clearance |
| `RADIATOR_THICKNESS` | Radiator + fan thickness must not exceed the mount's clearance |
| `CASE_EXPANSION_SLOTS` | Total expansion cards must not exceed case slots |
| `PSU_SATA_CONNECTORS` | PSU SATA connectors must meet device count |
| `MB_DIMENSIONS_CASE` | Motherboard physical dimensions must fit case standoffs (E-ATX variance) |
| `CASE_LAYOUT_FEASIBILITY` | **E11.** There must exist one arrangement accommodating the radiator, graphics card and drive cages *simultaneously*. Every other case rule checks one maximum in isolation, and independent maxima do not compose |
| `M2_HEATSINK_CLEARANCE` | M.2 heatsink height must not conflict with GPU or cooler position |
| `COOLER_TYPE_CASE` | Custom loop components must be mountable in the case |
| `PSU_12VHPWR_NATIVE` | GPUs requiring 12V-2x6 must have a native connector or a manufacturer-supplied adapter |
| `FAN_MOUNT_COUNT` | Case fan count must not exceed available mounts |

**WARNING** — likely works, with real risk.

| ID | Rule |
|---|---|
| `CPU_BOARD_FIRMWARE_SUPPORT` | *(replaces `BIOS_UPDATE_REQUIRED`, which was under-severe.)* CPU absent from the board's support list → BLOCKER. Shipped BIOS too old **with** Flashback → WARNING, since the user can recover. Too old **without** Flashback → BLOCKER, since they cannot |
| `PSU_HEADROOM_LOW` | PSU meets load but has under 25% headroom |
| `PSU_TRANSIENT_RISK` | GPU with high transient spikes on a non-ATX-3.x PSU with limited margin |
| `COOLER_TDP_INSUFFICIENT` | Cooler rating is below CPU sustained package power |
| `M2_DISABLES_SATA` | Populating this M.2 slot disables specific SATA ports |
| `M2_REDUCES_GPU_LANES` | This M.2 slot shares lanes with the primary PCIe x16 slot |
| `GPU_LENGTH_WITH_FANS` | GPU fits only if front radiator/fans are not installed |
| `MEM_SPEED_UNSUPPORTED` | Memory speed exceeds officially supported speed; requires XMP/EXPO |
| `MEMORY_MODULE_CLASS` | **BLOCKER.** Module class (RDIMM/LRDIMM) unsupported by the CPU — memory training fails, no POST |
| `FRONT_IO_ELECTRICAL_MATCH` | **BLOCKER.** 5V addressable case lighting against a 12V-only board. Connectors fit; the mismatch destroys the devices |
| `GPU_POWER_CABLE_CLEARANCE` | 12V-2x6 cable bend radius exceeds the case's side-panel clearance |
| `MEM_4DIMM_HIGH_SPEED` | Four high-speed DDR5 modules commonly fail to run at rated speed |
| `USB_C_HEADER_MISSING` | Case has front USB-C but the motherboard lacks the header |
| `FAN_HEADER_SHORTAGE` | More fans than available headers; a hub or splitter is needed |
| `ARGB_HEADER_SHORTAGE` | More ARGB devices than headers |
| `GPU_SIDE_PANEL_CLEARANCE` | GPU height may conflict with side panel or cable routing |
| `RADIATOR_VRM_CONFLICT` | Top-mounted radiator may conflict with tall memory. Only answerable once the layout solver has chosen a mount |
| `PSU_OVERSIZED` | PSU is more than 2.5× estimated load — money spent on unusable capacity |
| `MONITOR_PORT_MISMATCH` | Display requirements exceed the GPU's output ports or bandwidth *(Phase 2)* |

**INFO** — worth knowing.

| ID | Rule |
|---|---|
| `M2_GEN_DOWNGRADE` | Drive supports a newer PCIe generation than the slot provides |
| `GPU_GEN_DOWNGRADE` | GPU supports a newer PCIe generation than the slot provides |
| `CHIPSET_NO_CPU_OC` | Unlocked CPU on a chipset that doesn't support CPU overclocking |
| `NO_WIFI` | Motherboard lacks Wi-Fi |
| `INCLUDED_COOLER` | CPU includes a cooler; the separate cooler may be unnecessary |
| `MEM_SINGLE_CHANNEL` | Single module runs in single-channel mode, reducing performance |
| `MEM_ASYMMETRIC_POPULATION` | Module count is not a multiple of the CPU's memory channels, so some memory runs slower. Works fine — replaces the incorrect `MEM_CHANNEL_CONFIG` blocker (E9) |
| `CASE_AIRFLOW_RESTRICTED` | Solid-front case with a high-heat configuration |
| `NO_INCLUDED_FANS` | Case ships with no fans |

**OPTIMIZATION** — works, but there's a better allocation.

| ID | Rule |
|---|---|
| `CPU_GPU_IMBALANCE` | CPU and GPU tiers are mismatched for the stated workload |
| `BUDGET_MISALLOCATION` | Category spend deviates significantly from the use-case profile |
| `BETTER_VALUE_AVAILABLE` | A comparable part offers materially better value at current prices |
| `STORAGE_UNDERSIZED` | Storage capacity is low for the stated workload |
| `UPGRADE_PATH_LIMITED` | This platform is at end-of-life for CPU upgrades |

---

## Appendix C — API Surface

Internal REST/RPC endpoints, all typed end-to-end.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/catalog/{category}` | Full category dataset, compact encoding, aggressively cached |
| `GET` | `/api/parts/{id}` | Part detail with live offers |
| `GET` | `/api/parts/{id}/history` | Price history series |
| `POST` | `/api/compatibility/evaluate` | Server-side evaluation (parity with client engine; used by API consumers and tests) |
| `POST` | `/api/ai/intent` | Text → `BuildIntent` |
| `POST` | `/api/solver/build` | `BuildIntent` → validated build |
| `POST` | `/api/ai/explain` | Grounded explanation, streamed |
| `POST` | `/api/ai/critique` | Build critique, streamed |
| `GET/POST/PATCH/DELETE` | `/api/builds/{id}` | Build CRUD |
| `POST` | `/api/builds/{id}/publish` | Publish a build page |
| `POST` | `/api/reports/spec` | User-submitted spec correction |
| `GET` | `/api/health/sources` | Internal — ingestion source health |

---

*End of document.*
