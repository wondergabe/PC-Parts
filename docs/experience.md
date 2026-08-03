# Experience & Data Flow — Anvil

**What the site is, screen by screen, and where every number on it comes from.**

| Field | Value |
|---|---|
| Version | 1.0 |
| Date | 2026-08-03 |
| Status | Derived document — see "How to read this" below |
| Source of truth | [`docs/PRD.md`](PRD.md) |

---

## How to read this

This document does three things the PRD does not:

1. **It flattens the product into a site map and a screen-by-screen spec** — routes, layout, states, transitions. The PRD's §9 describes *features*; this describes *pages*.
2. **It traces the data end to end** — from the retailer or manufacturer, through ingestion, into the catalog, through the solver, onto the screen. The PRD splits this across §11, §12, §13 and §14; a builder needs it in one line.
3. **It tears down the three competitors and proposes a specific visual direction** — [§14](#14-competitive-ux-teardown) and [§15](#15-design-direction). The teardown is from pages observed on 2026-08-03; the design direction is a competing proposal against PRD §21's open decision, not a replacement for PRD §15.

**Everything here is either derived from the PRD or marked as a proposal.** Two markers are used throughout:

| Marker | Meaning |
|---|---|
| *(PRD §N)* | Specified in the PRD. Changing it means changing the PRD |
| **⊕** | Proposed in this document. Not yet in the PRD, not yet decided. Treat as a recommendation with a rationale, not a commitment |

If this document and the PRD disagree, **the PRD wins and this document has a bug**. If this document and [`AGENTS.md`](../AGENTS.md) disagree, AGENTS.md wins. Report either rather than routing around it.

### Current implementation status — read before planning against this

Nothing described below is built. As of 2026-08-03 the repository contains:

| Exists | Does not exist |
|---|---|
| `packages/schema` (partial — P1 tasks 1–7) | `apps/web` — **there is no application yet.** It is scaffolded in P5 |
| PRD, 3 plans, interface registry | Every other package: engine, solver, sources, ui, db |
| Workspace, CI, lint, typecheck, test harness | Any database, any catalog row, any offer |

**And `docs/decisions/` does not exist**, which means [P0's decision memo](plans/00-data-feasibility-gate.md) has not been written. The plan index states "Nothing below starts until this clears." P1 work has been committed regardless. That is a real discrepancy and it matters most to §10 of this document: **every price source named below is a candidate, not a secured source.** Nobody has yet measured whether the offer coverage this entire experience assumes is attainable.

---

## Table of contents

1. [The spine of the product](#1-the-spine-of-the-product)
2. [Who is on each screen](#2-who-is-on-each-screen)
3. [Site map & route inventory](#3-site-map--route-inventory)
4. [Global chrome & cross-cutting UI](#4-global-chrome--cross-cutting-ui)
5. [Screen specifications](#5-screen-specifications)
6. [End-to-end journeys](#6-end-to-end-journeys)
7. [State matrix — empty, loading, error, degraded](#7-state-matrix--empty-loading-error-degraded)
8. [Responsive & accessibility behaviour](#8-responsive--accessibility-behaviour)
9. [Motion inventory](#9-motion-inventory)
10. [Where the data comes from](#10-where-the-data-comes-from)
11. [How a build is actually assembled](#11-how-a-build-is-actually-assembled)
12. [Provenance of every number on screen](#12-provenance-of-every-number-on-screen)
13. [Degradation — what the user sees when data is missing](#13-degradation--what-the-user-sees-when-data-is-missing)
14. [Competitive UX teardown](#14-competitive-ux-teardown)
15. [Design direction](#15-design-direction)
16. [Open questions this document surfaces](#16-open-questions-this-document-surfaces)

---

## 1. The spine of the product

There is one path that matters, and every other screen is a branch off it or a landing point into it.

```
   a sentence                a validated build              a purchase
        │                            │                          │
        ▼                            ▼                          ▼
   ┌─────────┐   intent    ┌──────────────────┐   export   ┌──────────┐
   │  HOME   │ ─────────▶  │     BUILDER      │ ─────────▶ │  EXPORT  │
   │  input  │             │  slots + verdict │            │ per-shop │
   └─────────┘             └──────────────────┘            └──────────┘
                                   ▲  │
                        add/swap    │  │  inspect
                                   │  ▼
                            ┌──────────────┐
                            │ BROWSE ▸ PART│
                            │   ▸ COMPARE  │
                            └──────────────┘
```

**The builder is the centre of gravity.** Home exists to fill it, browse exists to modify it, part pages exist to justify a choice inside it, and export exists to end it. A user who never reaches the builder has not used the product.

Three properties hold everywhere *(PRD §6)*:

- **Guidance is a default, never a wall.** Every guided step has a visible escape into the manual builder, and state carries over intact.
- **Nothing in the build path waits on an LLM to render.** The AI is on the entry ramp and the explanation surface, never in the middle.
- **Speed is a feature of trust.** Filtering is client-side and sub-100ms; compatibility re-evaluates in under 50ms on every mutation, with no network round trip.

---

## 2. Who is on each screen

Personas are specified in PRD §5. What matters for layout is that **they enter at different doors and must not be forced through each other's flow**.

| Persona | Enters at | Primary surface | Must never be forced to |
|---|---|---|---|
| **Fiona** — first build, no hardware knowledge | Home text input, or a search engine result on a build page | Guided flow → builder | Read a spec table before getting a result |
| **Eli** — enthusiast, knows the hardware | `/parts/{category}` from a search result, or straight to the builder | Browse + builder, keyboard-first | Answer a guided-flow question |
| **Uri** — upgrader (v1: partial support) | Builder, adding his existing parts manually | Builder + findings | Start from an empty budget |

**Design constraint carried from PRD §5.3:** every guided step is skippable, and the skip is visible without hovering. A "Skip to manual builder" affordance sits on the guided flow at every step. **⊕** It is a persistent text link in the flow's footer, not a modal escape, so it never reads as an abandon-confirmation.

---

## 3. Site map & route inventory

**⊕ The full route table is proposed here.** The PRD specifies only `/build/{slug}` *(§9.8)*, `/compare/{a}-vs-{b}` *(§16.3, Phase 2)* and the `/api/*` surface *(Appendix C)*.

### 3.1 Public routes

| Route | Rendering *(PRD §14.3)* | Purpose | Indexed |
|---|---|---|---|
| `/` | Static | Entry. Text input + three start chips | Yes |
| `/builder` **⊕** | Client, URL-encoded state | The manual builder. Empty, or hydrated from `?s=` | No |
| `/builder?s={encoded}` **⊕** | Client | A build state, shareable without an account *(§9.2 R6)* | No |
| `/build/{slug}` *(§9.8)* | ISR, 1h revalidate | A published build page | Yes |
| `/parts/{category}` **⊕** | SSR first page + full dataset shipped for client filtering *(§14.3)* | Category browse with facets | Yes |
| `/parts/{category}?{facets}` **⊕** | Client | Filter state, URL-encoded *(§9.4)* | **No** — `noindex`, per §16.3 crawl-budget rule |
| `/parts/{category}/{slug}` **⊕** | ISR 1h; offers fetched fresh client-side | Part detail | Yes |
| `/compare?ids={a},{b},{c},{d}` **⊕** | Client | Up to 4 parts, same category *(§9.6)* | No |
| `/compare/{a}-vs-{b}` *(§16.3)* | Static/ISR | Programmatic comparison page — **Phase 2** | Yes |
| `/about`, `/methodology` **⊕** | Static | How compatibility checking works, what confidence levels mean, the guidance disclaimer *(§19)* | Yes |
| `/sources` **⊕** | Static | Which retailers we read prices from, affiliate disclosure *(§18)* | Yes |
| `/legal/*` **⊕** | Static | Terms, privacy, affiliate disclosure, liability disclaimer | Yes |

### 3.2 Authenticated routes

| Route | Purpose |
|---|---|
| `/account` **⊕** | Saved builds, published builds, delete account *(§9.9)* |
| `/account/builds` **⊕** | Saved build list |
| `/login`, `/auth/callback` **⊕** | Magic link + Google OAuth *(§9.9)* |

### 3.3 Route collision to resolve

**PRD §9.8 puts published builds at `/build/{slug}`.** If the live builder also lives at `/build`, `/build/new` and a build slugged `new` collide.

**⊕ Resolution proposed here:** the builder is `/builder`; published builds keep `/build/{slug}` exactly as the PRD specifies. Build slugs are additionally prohibited from matching a reserved word list. **This is a PRD-adjacent decision and should be confirmed before P10 ships URLs, because published URLs are permanent** *(§21, decision 1)*.

### 3.4 API surface

Specified in PRD Appendix C. Reproduced here because §11 of this document walks the call sequence.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/catalog/{category}` | Full category dataset, compact encoding, aggressively cached |
| `GET` | `/api/parts/{id}` | Part detail with live offers |
| `GET` | `/api/parts/{id}/history` | Price history series |
| `POST` | `/api/compatibility/evaluate` | Server-side evaluation — parity with the client engine |
| `POST` | `/api/ai/intent` | Text → `BuildIntent` |
| `POST` | `/api/solver/build` | `BuildIntent` → validated build |
| `POST` | `/api/ai/explain` | Grounded explanation, streamed |
| `POST` | `/api/ai/critique` | Build critique, streamed |
| `GET/POST/PATCH/DELETE` | `/api/builds/{id}` | Build CRUD |
| `POST` | `/api/builds/{id}/publish` | Publish a build page |
| `POST` | `/api/reports/spec` | User-submitted spec correction |
| `GET` | `/api/health/sources` | Internal — ingestion source health |

---

## 4. Global chrome & cross-cutting UI

### 4.1 Header **⊕**

Persistent, 56px, does not scroll away on the builder (the findings count lives in it).

```
┌────────────────────────────────────────────────────────────────────────┐
│  ANVIL    Build   Parts ▾   Guides        [⌘K]      ○ 2 findings   ▤   │
└────────────────────────────────────────────────────────────────────────┘
                                                       ▲            ▲
                                            active build state    account
```

- **Active build indicator.** When a build exists in session, the header shows the finding count with its highest severity colour *and icon*. Clicking returns to `/builder`. This is what makes the builder recoverable from any page.
- **`⌘K` / `Ctrl+K` command palette.** **⊕** Part search, category jump, build actions. This is Eli's primary navigation and costs little.
- **Density toggle** lives in the account menu, persisted per user *(§15.2)*.

### 4.2 Footer — carries two required disclosures

Both are contract requirements, not design choices:

1. **Compatibility guidance disclaimer** *(§19)* — "Compatibility results are guidance. Verify critical clearances against manufacturer specifications." Present in the footer **and** in the export flow, not buried in Terms.
2. **FTC affiliate disclosure** *(§16.4, §18)* — on every page carrying affiliate links.

Plus: "Not affiliated with any manufacturer" trademark notice *(§19)*.

### 4.3 The severity system — the product's most important UI primitive

*(PRD §9.3, §15.2, §16.2)*

| Severity | Colour | Icon **⊕** | Label | Behaviour |
|---|---|---|---|---|
| **BLOCKER** | Red | Filled octagon | "Won't work" | Blocks export with a confirm-override; persistent banner |
| **WARNING** | Amber | Triangle | "Check this" | Inline badge; expandable detail |
| **INFO** | Blue | Circle-i | "Worth knowing" | Collapsed by default |
| **OPTIMIZATION** | Violet | Upward chevron | "Could be better" | Separate "Improvements" section |

**Hard rules:**

- Severity is **never** conveyed by colour alone — icon *and* text label always *(§16.2)*.
- Every semantic colour passes 4.5:1 against its surface in both themes, automated-tested *(§15.2)*.
- Colour is reserved almost entirely for severity and data visualisation, so a red badge is unmissable *(§15.1)*.

### 4.4 The finding card — one component, used in four places

Every finding must contain *(§9.3)*:

```
┌──────────────────────────────────────────────────────────────┐
│ ⬣  Your cooler is too tall for this case                     │
│                                                              │
│    Cooler is 165mm. The case fits 160mm — 5mm too tall.      │
│                                                              │
│    ┌────────────────────────┐                                │
│    │   [clearance diagram]  │  ← to-scale 2D SVG (§15.4)     │
│    └────────────────────────┘                                │
│                                                              │
│    Affects: Noctua NH-D15 ▸   ·   Fractal North ▸            │
│                                                              │
│    ▸ Swap to Thermalright PA120 — 155mm, +$4    [Apply]      │
│    ▸ Choose a different case                                 │
│                                                              │
│    ⌄ Details                            CLEARANCE_COOLER_HEIGHT │
└──────────────────────────────────────────────────────────────┘
```

Required elements, all four present or the card is incomplete:

| Element | Requirement |
|---|---|
| Plain-language title | No jargon a first-time builder wouldn't understand. Technical detail goes in "Details" |
| The precise numbers | Both measurements and the delta |
| The parts involved | As links |
| At least one actionable fix | One-click where possible — `Fix` descriptors come from the engine *(P2, `Fix` type)* |
| Rule ID | Visible, for support and debugging |

**Appears in:** the builder's summary rail, inline on the affected slot, the build critique panel, and the public build page's verdict section. One component, four mounts — this is what keeps the phrasing consistent.

### 4.5 Confidence disclosure **⊕**

PRD §11.4 defines three confidence levels but does not say how they surface. Proposal:

| Where | Treatment |
|---|---|
| Part detail spec table | `EXTRACTED` fields carry a small dotted underline; hovering/focusing says "Machine-read from the spec sheet, not yet human-verified." `VERIFIED` gets no marker — verified is the expected state and marking it creates noise |
| A downgraded finding | The finding says so explicitly: "This would normally be a blocker, but we couldn't confirm the case's cooler clearance from a manufacturer source" — this is the `downgradedFrom` field on `Finding` |
| `INFERRED` fields | Never surfaced as fact *(§11.4)*. Shown as "—" with "not published by the manufacturer" |

**Rationale for showing this at all:** PRD §6 principle 1 is "never state something we cannot ground." A silently-downgraded blocker means the user sees a warning where the engine wanted to stop them, and they deserve to know which of the two situations they are in.

---

## 5. Screen specifications

### 5.1 Home — `/`

**Job:** get a sentence out of Fiona in under ten seconds, and get out of Eli's way.

```
┌───────────────────────────────────────────────────────────────────────┐
│                                                                       │
│              Tell us what you want the PC to do.                      │
│                                                                       │
│   ┌───────────────────────────────────────────────────────────┐       │
│   │  Tarkov at 1440p high, under $1500, quiet          →      │       │
│   └───────────────────────────────────────────────────────────┘       │
│         ▲ rotating example prompts as placeholder                     │
│                                                                       │
│        [ Gaming ]   [ Creative work ]   [ General / office ]          │
│                                                                       │
│        or  build it yourself ▸        browse parts ▸                  │
│                                                                       │
└───────────────────────────────────────────────────────────────────────┘
```

*(PRD §9.1 entry)*

| Element | Spec |
|---|---|
| Text input | Free text. Autofocus on desktop, **not** on mobile (avoids the keyboard covering the chips) **⊕** |
| Rotating placeholders | Example prompts, rotating. Pauses on focus **⊕** |
| Three chips | `Gaming`, `Creative work`, `General / office` — for users who don't want to type *(§9.1)*. A chip is a pre-seeded intent, and lands on the gap-fill step rather than skipping it **⊕** |
| Manual escape | "build it yourself" → `/builder` empty. Never hidden **⊕** |
| Rendering | Static *(§14.3)*. No data fetch, no auth check, nothing that delays paint |

**Below the fold **⊕**:** a short "how this works" strip — *we check 30 physical and electrical constraints, we never let an AI pick your parts, prices are live* — three claims that are also the three differentiators. Plus the disclaimer footer.

### 5.2 Guided flow — the flagship

*(PRD §9.1)* Four steps. **⊕ The flow renders as an overlay on `/builder`, not a separate route**, so step 5 (refine) is a state change rather than a navigation, and the manual escape at every step is a dismiss rather than a redirect.

#### Step 1 — Intent capture

User submits free text → `POST /api/ai/intent` → an LLM extracts a structured `BuildIntent` *(§13.2)* via **forced tool-use**. No prose is generated at this step, and prose responses are rejected rather than parsed *(AGENTS.md §3)*.

**UI during the call:** the input stays visible with a progress affordance. **⊕** Not a spinner — a line of text naming what is happening ("Reading what you asked for…"), because a labelled wait feels shorter and this is the moment a first-time user decides whether to trust the tool.

#### Step 2 — Gap fill

If required `BuildIntent` fields are missing or the per-field `confidence` map is low, present **at most three** follow-up questions *(§9.1)*.

| Rule | Spec |
|---|---|
| Format | Tappable multiple-choice cards. **Never a chat box** |
| Count | Never more than three |
| Default | A recommended option is pre-highlighted |
| Selection | Which questions get asked is driven by the `confidence` map — we ask only about fields the model was genuinely unsure of, not the same three questions for everyone *(§13.2)* |
| Typical | Budget band, resolution/refresh target, noise vs. performance priority |

```
┌──────────────────────────────────────────────────────────────┐
│  Two quick questions.                          skip to build │
│                                                              │
│  What's your budget?                                         │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌─────────┐             │
│  │ under   │ │ $800–   │ │ $1200–  │ │ $2000+  │             │
│  │  $800   │ │  1200   │ │  2000 ◆ │ │         │             │
│  └─────────┘ └─────────┘ └─────────┘ └─────────┘             │
│                            ▲ recommended from your message   │
│                                                              │
│  What are you playing on?                                    │
│  ┌─────────┐ ┌─────────┐ ┌─────────┐                         │
│  │  1080p  │ │ 1440p ◆ │ │   4K    │                         │
│  └─────────┘ └─────────┘ └─────────┘                         │
└──────────────────────────────────────────────────────────────┘
```

**This step is also the LLM-down fallback path.** With the AI disabled, the flow degrades to this chip questionnaire feeding the same solver *(§9.1 R4)*. The feature becomes non-conversational; it does not break. **AGENTS.md §3 requires this to be tested by actually disabling the LLM, not by inspection.**

#### Step 3 — Synthesis (invisible)

`BuildIntent` → `POST /api/solver/build` → the **deterministic solver** *(§13.3)* selects real parts from the catalog. **The LLM does not choose parts.** See §11 of this document for the full call sequence.

#### Step 4 — The reveal

The product's signature moment *(§15.4)*.

| Property | Spec |
|---|---|
| Sequence | Parts land in their slots sequentially, 80ms apart, ~1.2s total *(§15.3)* |
| Per-part animation | 220ms spring (stiffness 300, damping 30), scale-in from 0.96 — "this snapped into place" |
| Per-part content | Name, price, and a **one-line reason** *(§9.1)* |
| Assembling alongside | Running total (digits rolling, 300ms) and the verdict — "All checks passed" in green, or the finding summary |
| Timing budget | Submit → first rendered part ≤ 4s at p90 *(§9.1 R1, §16.1)* |
| Reduced motion | Falls back to a single fade *(§15.3)* |

**The verdict is not decorative.** It is the output of `evaluate(build)` from the engine, run client-side. If the solver did its job the answer is zero blockers *(§9.1 R2)* — but the verdict is computed, not asserted, and the two are independently implemented for exactly that reason.

#### Step 5 — Refine

The overlay dismisses and the build is live in the manual builder. Every part offers `Swap`, `Cheaper`, `Better`, `Why this?` *(§9.1)*.

#### Infeasible result

If no valid build exists, the solver returns a **structured explanation of the binding constraint** *(§9.1 R2, §13.3)* — not an apology.

```
┌──────────────────────────────────────────────────────────────┐
│  ⬣  No valid build at $600 with a discrete graphics card.    │
│                                                              │
│     The cheapest complete build meeting your other           │
│     requirements is $740. The binding constraint is the      │
│     graphics card — the cheapest one that clears your        │
│     1440p target is $280.                                    │
│                                                              │
│     [ Raise budget to $740 ]  [ Drop to 1080p ]              │
│     [ Use integrated graphics ]                              │
└──────────────────────────────────────────────────────────────┘
```

Each button is a mutation of the `BuildIntent` and a re-solve, not a new conversation.

### 5.3 Builder — `/builder`

*(PRD §9.2)* Three regions.

```
┌──────────────────────┬──────────────────────────────┬────────────────┐
│  SLOTS               │  SELECTION PANEL             │  SUMMARY RAIL  │
│                      │  (opens in place)            │                │
│  ▸ CPU        ✓      │                              │  $1,247        │
│  ▸ Cooler     ⚠      │  ┌────────────────────────┐  │  ▁▃▅ 412W      │
│  ▸ Motherboard ✓     │  │ filter · sort · search │  │  of 750W       │
│  ▸ Memory     ✓      │  ├────────────────────────┤  │                │
│  ▸ Storage    ✓      │  │ [part rows, virtual]   │  │  ⬣ 0 blockers  │
│  ▸ Graphics   ✓      │  │                        │  │  △ 2 warnings  │
│  ▸ Power      ✓      │  │ 34 hidden — don't fit  │  │  ⓘ 1 note      │
│  ▸ Case       ⬣      │  │        [show all]      │  │                │
│                      │  └────────────────────────┘  │  [finding      │
│  + Add another drive │                              │   cards…]      │
│                      │                              │                │
│                      │                              │  [Export ▸]    │
└──────────────────────┴──────────────────────────────┴────────────────┘
```

| Req *(§9.2)* | Spec | Where it's enforced |
|---|---|---|
| R1 | Compatibility re-evaluates on every mutation in **< 50ms, client-side**. No network round-trip | `packages/engine` ships to the browser with zero runtime dependencies, under 15KB gzipped |
| R2 | Adding a part filters every other category to compatible options **by default**, with a visible one-click toggle and **a count of what's hidden** | The hidden count is not optional — a silent filter is indistinguishable from a small catalog |
| R3 | Findings appear inline on affected slots **and** in the summary rail | Same finding card component §4.4 |
| R4 | Undo/redo across the full session (`Cmd/Ctrl+Z`) | |
| R5 | Fully keyboard operable — arrows between slots, `Enter` to open selection, `/` to search, `Esc` to close | Keyboard-only build completion is a P7 exit criterion |
| R6 | Build state URL-encoded, shareable without an account | `?s=` |
| R7 | Autosave to local storage every mutation; to server every 5s when authenticated | |

**The wattage meter** *(§15.4)* — a continuously-updating gauge showing estimated draw against selected PSU capacity, headroom band shaded. It moves as parts swap. This makes an invisible constraint tangible and is one of the three signature interactions. It consumes `PowerEstimate` from the engine — `{ loadW, recommendedPsuW, breakdown }` — and the breakdown is what powers a hover explaining where the watts went.

**Multi-instance slots.** `memory` and `storage` are arrays in the engine's `Build` type, not single slots. The UI reflects this: "+ Add another drive." **Confidence is per-part-instance** *(AGENTS.md §4, invariant 3)* — a build with two drives has two independent provenance records, and both are checked.

### 5.4 Browse — `/parts/{category}`

*(PRD §9.4)*

| Element | Spec |
|---|---|
| Filtering | **All client-side** after initial category load. Sub-100ms at 2,000 rows *(§16.1)* |
| Facets | Category-specific, **generated from the spec schema** — `toFacets(category)` from `@anvil/schema`. Facets are never hand-written, which is what stops the filter UI drifting from the database |
| Filter state | URL-encoded, `noindex` |
| Payload | Full category dataset under **500KB gzipped**, compact columnar encoding *(§14.3)*. Over budget → paginate server-side rather than degrade the interaction |
| Rendering | Virtualized list, smooth at 2,000 rows |
| Row content | Image, name, 3–4 key specs, current best price, retailer count, and a **compatibility state chip when a build is active** |
| Sort | Price, release date, popularity. Price-per-performance is Phase 2 |
| Empty state | **Never a bare "no results."** Always "no results — the narrowest filter is *max height 140mm*. Remove it?" |

The compatibility chip on each row is what makes browse feel connected to the builder rather than parallel to it. It is the same `evaluate()` call, run against the current build plus the candidate part.

### 5.5 Part detail — `/parts/{category}/{slug}`

*(PRD §9.5)* Server-rendered, ISR 1h, offers fetched fresh client-side. This page and build pages are the SEO distribution engine, so **it must be fully readable with JavaScript disabled** *(§16.3)*.

```
┌───────────────────────────────────────────────────────────────────┐
│  [image]   Noctua NH-D15 chromax.black                            │
│            Air cooler · 165mm · LGA1851, AM5, …                   │
│                                                                   │
│            $119.95  best price   ·  4 retailers  ·  ✓ 12 min ago  │
│            [ Add to build ]   ⚠ 5mm too tall for your case        │
├───────────────────────────────────────────────────────────────────┤
│  OFFERS                                                           │
│  Retailer      Price    Shipping  Stock       Checked      →      │
│  ────────────────────────────────────────────────────────────     │
│  Newegg       $119.95   Free      In stock    12 min ago   Buy ▸  │
│  eBay         $124.00   $8.99     In stock    41 min ago   Buy ▸  │
│  …                                                                │
├───────────────────────────────────────────────────────────────────┤
│  PRICE — 90 days                              min $109 · max $145 │
│  [chart, with accessible table equivalent]                        │
├───────────────────────────────────────────────────────────────────┤
│  SPECIFICATIONS                          ⚑ report an error        │
│  Height              165 mm                                       │
│  RAM clearance       ̲6̲4̲ ̲m̲m̲  ← dotted = machine-read, unverified   │
│  Socket support      LGA1851, LGA1700, AM5, AM4      ⓘ            │
├───────────────────────────────────────────────────────────────────┤
│  ALTERNATIVES     cheaper · better · most similar                 │
└───────────────────────────────────────────────────────────────────┘
```

| Element | Spec |
|---|---|
| Spec table | Full normalized specs, **grouped**, with a "what does this mean?" tooltip on **every** technically-named field. Proper `<table>` semantics with scoped headers *(§16.2)* |
| Offers table | Retailer, price, shipping, stock, **last-checked timestamp**, affiliate CTA. Affiliate params appended **server-side at render**, never trusted from the client *(§16.4)* |
| Price history | 90-day chart, min/max/current markers. Charts have accessible table equivalents *(§16.2)*. **Empty for the first 90 days after launch** — backfill was rejected as legally murky *(§21, decision 7)* |
| Add to build | Immediate compatibility feedback against the active build |
| Correction affordance | "Report an error" → `POST /api/reports/spec` → review queue. Corrections are the cheapest quality mechanism available *(§11.4)* |
| Structured data | JSON-LD `Product` + `AggregateOffer`, canonical URL |

### 5.6 Compare — `/compare?ids=…`

*(PRD §9.6)* Up to 4 parts, **same category only**. Differences highlighted, "show only differences" toggle, best value per row indicated, shareable URL.

**⊕ Interaction detail:** parts are added to comparison from browse rows and part pages via a persistent compare tray, so building a comparison never requires leaving the list.

### 5.7 Public build page — `/build/{slug}`

*(PRD §9.8)* The distribution surface. Server-rendered, indexable, must render with JavaScript disabled.

Contains: parts table with **current** prices, total, compatibility verdict, estimated wattage, and the build's stated purpose. JSON-LD `ItemList` of `Product`s. Dynamically generated OG image (parts + total + verdict) for link previews.

| Concern | Spec |
|---|---|
| Freshness | ISR, 1h revalidation, so an old build page doesn't show a stale total |
| Privacy | **Private by default.** Publishing is an explicit action with a clear notice about what becomes public *(§9.8)*. RLS enforces this at the database, verified by test *(P10)* |
| Verdict | Re-evaluated server-side on revalidation — a build that was valid in March can acquire a finding if a spec correction lands. **⊕ This means a published page can change its own verdict, which the publish notice should say** |

### 5.8 Export — the North Star surface

*(PRD §9.1 step 6)* "Buy this build" produces a per-retailer breakdown with affiliate links and a copyable parts list.

**⚠ This surface has no owning plan.** The plan index lists it as a known gap: *"Multi-retailer cart export — the North Star metric is 'builds exported to cart' and the revenue model depends entirely on it, yet no plan delivers it."* Everything below is therefore **⊕**, and it needs an owner before P10.

```
┌───────────────────────────────────────────────────────────────┐
│  Buy this build                                    $1,247.43  │
│                                                               │
│  ⬣  1 blocker unresolved — your cooler doesn't fit.           │
│     [ Fix it ]    [ Export anyway ]                           │
│                                                               │
│  ── Newegg — 5 items ─────────────────────── $891.02 ──────   │
│     CPU, motherboard, memory, storage, case      [ Open ▸ ]   │
│  ── eBay — 2 items ───────────────────────── $312.45 ──────   │
│     Graphics card, power supply                  [ Open ▸ ]   │
│  ── No current offer — 1 item ────────────────────────────    │
│     CPU cooler — we don't have a live price for this          │
│                                                               │
│  [ Copy parts list ]                                          │
│                                                               │
│  Compatibility results are guidance. Verify critical          │
│  clearances against manufacturer specifications.              │
│  We earn a commission on purchases made through these links.  │
└───────────────────────────────────────────────────────────────┘
```

Required behaviours:

- A BLOCKER **blocks export with a confirm-override** *(§9.3)*, and the override is instrumented — `finding_resolved` with `resolution: override` is the strongest available signal of a wrong verdict *(§17)*.
- Both disclosures appear here, not only in the footer *(§19, §18)*.
- The parts-without-offers group is explicit. **We would rather show no price than a wrong one** *(§12.5)*.

### 5.9 Account — `/account`

*(PRD §9.9)* Supabase Auth: email magic link + Google OAuth. Saved builds (unlimited, private by default), published builds, delete account with full data deletion within 30 days *(§16.4)*.

**Guest → user migration:** local-storage builds are claimed on first sign-in. **⊕ The claim is offered, not automatic** — a one-time card on first authenticated load: "You have 3 builds saved on this device. Add them to your account?" Silent claiming of local state surprises people who signed in on a shared machine.

---

## 6. End-to-end journeys

### 6.1 Fiona — sentence to cart

The path the product is optimized for. Target: **under 3 minutes** *(§4.1 G1)*.

| # | Action | System | Budget |
|---|---|---|---|
| 1 | Types "I want to play Valorant and edit videos, around $1200" | Static page, no fetch | — |
| 2 | Submits | `POST /api/ai/intent` — forced tool-use → `BuildIntent` | |
| 3 | Sees 2 gap-fill cards (resolution, noise priority), taps both | Client-side; no LLM call | |
| 4 | — | `POST /api/solver/build` — branch-and-bound over the live catalog | < 500ms *(§13.3)* |
| 5 | Watches 8 parts land, total rolling up, "All checks passed" | Engine runs client-side | first part ≤ 4s p90 |
| 6 | Taps "Why this graphics card?" | `POST /api/ai/explain`, streamed. Grounded in the chosen parts | non-blocking |
| 7 | Taps "Cheaper" on the case, picks one, sees a warning appear | `evaluate()` client-side | < 50ms |
| 8 | Resolves the warning with a one-click fix | | < 50ms |
| 9 | "Buy this build" → per-retailer breakdown → opens Newegg | Affiliate params server-side | |

**Failure mode to prevent** *(§5.1)*: overwhelmed by choice in the first 10 seconds and leaves. This is why home is one input and three chips, and why step 5 is a reveal rather than a table.

### 6.2 Eli — browse to build, keyboard only

| # | Action | Note |
|---|---|---|
| 1 | Lands on `/parts/motherboard` from a search result | SSR, full dataset shipped |
| 2 | Facets: AM5, mATX, ≥ 2 M.2 slots | Client-side, < 100ms |
| 3 | Compares 3 boards | `/compare?ids=…` |
| 4 | Adds one to build → header shows the active build | |
| 5 | `⌘K` → jumps to CPU browse, filtered to compatible sockets automatically | R2: compatible-by-default, with the hidden count visible |
| 6 | Builds out via arrows + `Enter`, never touching the mouse | R5 |
| 7 | Switches to compact density | Persisted per user |

**Eli must never be forced through Fiona's flow** *(§5.3)*. He never sees the guided overlay unless he starts from home and types.

### 6.3 Uri — upgrade check (v1: partial)

Full upgrade-path analysis is Phase 2. In v1 he is served by the manual builder plus the engine *(§5.2)*: he adds his existing motherboard and PSU, adds a candidate GPU, and reads the findings — `PSU_WATTAGE_MIN`, `PSU_PCIE_CONNECTORS`, `CLEARANCE_GPU_LENGTH`, `M2_REDUCES_GPU_LANES`. **⊕ The gap in v1 is that nothing tells him this is a supported use of the builder.** A "check an upgrade" entry point on home would cost little and serve a real segment; it is not currently planned.

---

## 7. State matrix — empty, loading, error, degraded

Every surface needs all five states specified before it is built. **⊕ This whole table is proposed.**

| Surface | Empty | Loading | Error | Degraded |
|---|---|---|---|---|
| Home | n/a | n/a | Input still works; the flow reports failure at step 1 | LLM down → submitting routes straight to gap-fill chips |
| Guided step 1 | n/a | Labelled progress line, not a spinner | "We couldn't read that — try the chips below" → chip questionnaire | Same as error |
| Guided reveal | n/a | Staged reveal *is* the loading state | Solver infeasible → structured binding-constraint card §5.2 | Parts with no live offer show "no current price," build still valid |
| Builder | Empty slots with category labels and "add" affordances | n/a — client-side | n/a | Engine is local; unaffected by any backend failure |
| Browse | Actionable empty state naming the narrowest filter | Skeleton rows matching final row height (CLS < 0.05) | Category dataset failed → server-paginated fallback list | Missing prices → "no current price" per row, rows still browsable |
| Part detail | "No current offers" — explicit, never a stale number | ISR-cached shell; offers stream in | Offers fetch fails → the shell page still renders full specs | Specs render without any offers at all |
| Compare | "Add parts to compare" | Skeleton columns | | |
| Build page | n/a | ISR — no user-visible load | 404 for unpublished/private | Prices missing → totals show as partial with an explicit note |
| Export | Blocked with an explanation if the build is incomplete | | | Parts without offers grouped separately, never silently dropped |
| Account | "No saved builds yet" + link to `/builder` | | | |

**The rule underneath the table** *(§6 principle 5)*: degrade, don't fail. A dead price source, a stale scraper, or an AI timeout must reduce functionality, never break the page.

---

## 8. Responsive & accessibility behaviour

### 8.1 Responsive

Responsive from **360px** *(§7.1)*. Not a native app — responsive web only *(§4.2)*.

| Surface | Desktop | Tablet | Mobile **⊕** |
|---|---|---|---|
| Builder | 3 columns: slots · selection · summary | 2 columns: slots+selection · summary drawer | 1 column. Slots list; tapping a slot pushes a full-screen selection view; summary is a persistent bottom bar showing total + finding count, expanding to a sheet |
| Browse | Facet sidebar + list | Collapsible facet drawer | Facets in a bottom sheet; filter count on the trigger |
| Part detail | 2 columns | Stacked | Stacked; offers table becomes cards |
| Compare | 4 columns | 2–3 columns | Horizontal scroll with a sticky first column |
| Guided flow | Centred overlay, max 640px | Same | Full screen |

**Mobile builder is the hardest surface** and the one most likely to be under-designed, because the desktop three-column layout does not decompose cleanly. The persistent summary bar is what keeps the verdict visible while a part is being chosen.

### 8.2 Accessibility — WCAG 2.2 AA, non-negotiable *(§16.2)*

| Requirement | Applies to |
|---|---|
| Full keyboard operability including slot navigation and part selection | Builder |
| Findings announced `aria-live="polite"`; new blockers `assertive` | Builder, guided reveal |
| Severity by icon + text, never colour alone | Everywhere |
| Visible focus indicators at 3:1 against adjacent colours | Everywhere |
| Proper `<table>` semantics with scoped headers | Spec tables, offers tables |
| Accessible table equivalents for charts | Price history, wattage meter |
| `prefers-reduced-motion` disables non-essential motion; the guided reveal falls back to a single fade | Everywhere |

**Verification:** automated axe checks in CI **plus manual screen-reader passes (NVDA, VoiceOver) on the builder and part pages before launch.** Automated checks do not catch the things that actually break the builder for a screen-reader user — announcement timing on rapid mutations, and focus management when the selection panel opens.

---

## 9. Motion inventory

*(PRD §15.3)* Motion is functional. Every animation must explain a state change or express a physical relationship; decorative motion is cut.

| Interaction | Spec |
|---|---|
| Part enters a slot | 220ms spring (stiffness 300, damping 30), scale-in from 0.96 |
| Compatibility state change | 160ms colour/icon crossfade. Never a flash or shake |
| Blocker appears | Slot border pulses **once**, 400ms. Repeated motion reads as an error state and creates anxiety |
| Wattage / price totals | Digits roll to the new value over 300ms with easing |
| Guided reveal | Staged, 80ms apart, ~1.2s total |
| Panel open/close | 180ms ease-out, transform + opacity only |
| Filter application | 120ms FLIP transitions on surviving rows |
| Page transitions | View Transitions API where supported; instant fallback |

**Hard rules:** transform/opacity only — never layout-triggering properties. Nothing exceeds 400ms except the guided reveal. `prefers-reduced-motion` reduces everything else to instant state changes.

---

## 10. Where the data comes from

This is the half of the product that is not code. **The PRD is explicit that data, not UI, is the hard part** *(§1)*.

### 10.1 Two pipelines, not one

They are separated because they have different sources, cadences, failure modes and costs. Conflating them is the mistake that makes both harder.

```
    SPECS                                    PRICES
    "what is this part?"                     "what does it cost right now?"

    manufacturer spec sheets                 retailer APIs · affiliate feeds
    (HTML, PDF)                              · scrapers
          │                                        │
          ▼                                        ▼
    LLM-assisted extraction                  fetch on a schedule
    → EXTRACTED confidence                   (30min – 48h by tier)
          │                                        │
          ▼                                        ▼
    automated sanity checks                  match listing → canonical part
    (units, ranges, cross-field)             (4-stage cascade)
          │                                        │
          ▼                                        ▼
    HUMAN REVIEW QUEUE                        upsert offers
    → VERIFIED confidence                     append price_history
          │                                        │
          ▼                                        ▼
    category spec tables                     offers table
    + part_field_confidence                  (fetched_at per row)

    ONE-TIME per part. ~8 min each.          CONTINUOUS. Forever.
    The single largest cost in the           The ongoing operating cost.
    entire project, engineering included.
```

### 10.2 Spec data — where the constraint model comes from

**Source:** manufacturer spec sheets, HTML or PDF *(§12.6)*. Not retailers — retailer spec listings are inconsistent and frequently wrong, and a wrong clearance number is a false blocker.

**Pipeline** *(§12.6)*:

1. Acquire the manufacturer spec sheet.
2. **LLM-assisted structured extraction** against the category's generated schema — `claude-opus-5`, offline, batch, accuracy over latency *(§13.4)*. Produces `EXTRACTED`-confidence fields.
3. **Automated sanity checks** — units, plausible ranges, cross-field consistency.
4. **Human review queue**, prioritized by (a) whether the field feeds a BLOCKER rule and (b) part popularity. Approving promotes fields to `VERIFIED`.

**The cost, stated honestly** *(§12.6, corrected as errata E1)*: at ~10–20 minutes of human review per part, 2,000 parts is **333–667 hours — 42–83 workdays**. The PRD's original 15–20 day figure contradicted its own per-part number.

> **Do not re-estimate this. Measure it.** [P0 Task 5](plans/00-data-feasibility-gate.md) runs a timer over 30 real parts across all 8 categories. If the measured median exceeds ~8 minutes, the catalog is not solo-achievable at 2,000 parts and launch scope drops to 300–500 current-generation parts.

**Why this shapes the experience directly:** PRD §11.4 forbids a BLOCKER firing on any field below `VERIFIED`. An unverified catalog does not produce a slightly-worse product — it produces a product where the engine silently downgrades every blocker to a warning, which is precisely the failure the confidence model exists to prevent. **800 verified parts beats 2,000 unverified ones.**

**Spec field inventory:** PRD Appendix A, 40–60 fields per category. Fields marked **B** feed BLOCKER rules and require `VERIFIED` on every catalog part. The four hardest structures — `m2_slots`, `pcie_slots`, `power_connectors`, `radiator_mounts` — are **child tables, not JSONB** *(errata E4)*, because they are exactly what the rules query and because **a JSONB blob has one confidence value for an entire array** while gating requires per-row provenance.

### 10.3 Price data — where the offers come from

**Architecture** *(§12.1)*: a standalone worker service, deployed separately from the web app, structured as a job queue with pluggable source adapters.

```
Scheduler → Queue → SourceAdapter.fetch() → parse → normalize
          → match/dedupe → upsert offers → append price_history
          → invalidate cache → emit metrics
```

The central abstraction is `PriceSource`, and **every source implements the same contract regardless of how it gets its data**:

```ts
interface PriceSource {
  id: string
  type: 'api' | 'feed' | 'scraper'
  fetchOffers(parts: PartRef[]): Promise<RawOffer[]>
  health(): SourceHealth
}
```

Consequences: adding a retailer touches one file; a scraper can be swapped for an official API with zero application changes; and any source can be killed at runtime via a feature flag without a deploy.

#### Source tiers *(§12.2)* — **all candidates, none secured**

| Tier | Type | Candidates | Status |
|---|---|---|---|
| 1 | Official APIs | eBay Browse API; Best Buy API | **Unverified.** eBay historically has the fastest approval. Best Buy availability has varied |
| 2 | Affiliate product feeds | Impact / CJ / Rakuten merchant catalogs (Newegg and others) | **Unverified.** Bulk CSV/XML, daily. High coverage, low freshness |
| 3 | Amazon | Amazon | **⚠ Terms in PRD v1.0 are obsolete (errata E8).** PA-API was replaced in 2026 with stricter qualifying-sales and inactivity-revocation rules. **Do not plan around Amazon being available at launch** |
| 4 | Scrapers | Retailers without programs | Isolated, expendable — see below |

**The honest status:** [P0 Task 2](plans/00-data-feasibility-gate.md) requires applying to at least four programs and getting **≥ 2 actually returning real data** before any of this is real. `docs/decisions/` is empty, so that has not happened. Every retailer named above is an assumption.

**Two structural rules that constrain the roadmap** *(§19)*:

- No single source may exceed **40% of offer coverage**.
- The recommendation is to **launch on APIs and feeds only**, enabling scrapers per-retailer after the site is stable — keeping two hard problems from failing simultaneously *(§21, decision 5)*.

#### Scraper isolation *(§12.4)*

Scrapers are treated as an untrusted, expendable subsystem:

- Separate process, separate IP pool, separate failure domain.
- Per-retailer kill switch, exponential backoff, circuit breaker after N consecutive failures.
- Conservative request rates; `robots.txt` respected where terms permit our use case at all.
- Output is lower-trust: cross-checked against feed/API prices where both exist, outliers quarantined rather than displayed.
- **The site must remain fully functional with every scraper disabled** — a hard architectural requirement, verified by an automated test that runs the app with all `type: 'scraper'` sources off. This is also restated in AGENTS.md as a project invariant.

#### Part matching — the hardest correctness problem *(§12.3)*

Mapping a retailer's listing to our canonical part. Four stages, and only the first two auto-accept:

| # | Stage | Outcome |
|---|---|---|
| 1 | Exact match on **MPN or UPC/EAN** | Accept |
| 2 | **Normalized-title match** — strip retailer boilerplate, normalize brand aliases and model tokens | Accept above a strict threshold |
| 3 | **Embedding similarity** on title + brand + key specs | **Review queue. Never auto-accept** |
| 4 | Unmatched | Logged for catalog expansion |

> **Invariant:** a mismatched offer is worse than a missing offer, because it shows a wrong price on the right part. Ambiguous matches are always rejected, never guessed.

P0 Task 4 gates this at **≥ 99% match precision**, audited by hand over 100 matches weighted toward title-matched rather than MPN-matched, since that is where the errors live.

The cases that break naive matching, and which the audit specifically checks: revision suffixes, colour/edition variants, memory-capacity variants, cooler variants, bundles, condition, and marketplace seller. This is why the `offers` unique key is `(part_id, retailer_id, condition, seller_name, location_id)` and not the three-column key in PRD v1.0, which silently collapsed multiple marketplace sellers and store-pickup locations into one row and **discarded the cheapest offer at random** *(errata E5)*.

#### Freshness *(§12.5)*

| Part tier | Poll interval |
|---|---|
| Top 200 by popularity | 30–60 minutes |
| Active catalog | 6–12 hours |
| EOL / long tail | 24–48 hours |

| Offer age | UI behaviour |
|---|---|
| < 24h | Shown normally with a "checked N ago" timestamp |
| 24–72h | Shown with a **staleness indicator** |
| > 72h | **Hidden entirely** |

> **We would rather show no price than a wrong one.** This resolves the contradiction with PRD §14.4, which had promised last-known prices during a total source outage. §12.5 wins; a total outage produces an explicit no-current-price state, not a stale number *(errata E3)*.

**The subtlety that most freshness implementations get wrong** *(§12.5)*: `fetched_at` measures when *we polled*, not when *the merchant changed the price*. Polling a daily feed every 30 minutes does not make it 30 minutes fresh. Each source therefore declares its own **maximum useful freshness**, and displayed staleness is `max(age_since_fetch, source_update_interval)`. A source whose real update interval exceeds 24h can never show a "current" price, however often we poll it.

### 10.4 What is deliberately not a data source

| Not used | Why |
|---|---|
| Third-party benchmark datasets | Licensed or scraped, and wrong numbers destroy trust. Phase 2 *(§7.2)*. Until then the explanation model is **given no performance data**, so any performance claim is fabricated by construction and is stripped *(§13.1)* |
| Scraped product photography | Copyright. Manufacturer/affiliate-program imagery only, under program terms. No hotlinking *(§19)* |
| Backfilled price history | Legally murky and not worth it. Charts are empty for 90 days after launch *(§21, decision 7)* |
| Anything an LLM says about a part | Structural. See §11 |

---

## 11. How a build is actually assembled

This is the sequence the PRD's central invariant protects. **The LLM never selects parts and never states prices** *(§13.1, AGENTS.md §3)* — and that is structural, not a prompt instruction.

```
   ┌──────────────┐
   │  user text   │  "Tarkov at 1440p high, under $1500, quiet"
   └──────┬───────┘
          │
          ▼
   ┌──────────────────────────────────────────────────────┐
   │  1.  LLM — INTENT EXTRACTION ONLY                    │
   │      forced tool-use against the BuildIntent schema  │
   │      prose responses are REJECTED, not parsed        │
   │      output: structured JSON. No part names.         │
   └──────┬───────────────────────────────────────────────┘
          │  BuildIntent { budget, primary_use, workloads,
          │                target_resolution, priorities,
          │                constraints, confidence }
          ▼
   ┌──────────────────────────────────────────────────────┐
   │  2.  GAP FILL (if confidence map is low)             │
   │      ≤ 3 tappable cards. No LLM call.                │
   └──────┬───────────────────────────────────────────────┘
          │
          ▼
   ┌──────────────────────────────────────────────────────┐
   │  3.  SOLVER — DETERMINISTIC, CATALOG-BOUND, NO LLM   │
   │                                                      │
   │   a. budget allocation — versioned use-case profiles │
   │      (gaming 1440p → GPU 35–40%, CPU ~15%, …)        │
   │   b. candidate generation — query parts in band,     │
   │      ranked by value score, FROM THE DATABASE        │
   │   c. branch-and-bound over a CSP formulation         │
   │      (NOT beam search — errata E7)                   │
   │   d. rebalance if a category can't be filled         │
   │   e. score complete builds against stated priorities │
   │                                                      │
   │   output: partIds. Every one read from the database. │
   └──────┬───────────────────────────────────────────────┘
          │  Build { cpu: partId, gpu: partId, … }
          ▼
   ┌──────────────────────────────────────────────────────┐
   │  4.  ENGINE — evaluate(build) → Finding[]            │
   │      pure, zero-dep, isomorphic. Runs client-side.   │
   │      Confidence-gated: no BLOCKER on unverified data │
   └──────┬───────────────────────────────────────────────┘
          │
          ▼
   ┌──────────────────────────────────────────────────────┐
   │  5.  RENDER                                          │
   │      names + specs ← category tables                 │
   │      prices        ← offers table, with fetched_at   │
   │      verdict       ← engine findings                 │
   │      wattage       ← engine estimateLoad()           │
   └──────┬───────────────────────────────────────────────┘
          │
          ▼
   ┌──────────────────────────────────────────────────────┐
   │  6.  LLM — EXPLANATION, given already-chosen parts   │
   │      context assembled server-side from the DB       │
   │      must cite part_id + spec field names            │
   │                                                      │
   │      POST-GENERATION VALIDATOR:                      │
   │      · any currency-formatted number not matching a  │
   │        live offer row is STRIPPED                    │
   │      · uncited comparatives are STRIPPED             │
   │      · performance/thermal/acoustic claims are       │
   │        prohibited outright until Phase 2             │
   └──────────────────────────────────────────────────────┘
```

### 11.1 Why the solver is deterministic

*(§13.3)* It is testable, explainable, fast (< 500ms), free per call, and **reproducible** — the same request yields the same build, which is a property users notice and trust. A determinism test asserting identical input yields byte-identical output is a P8 exit criterion.

**Two corrections the PRD applied to itself, both load-bearing:**

- **Beam search was replaced by branch-and-bound over a CSP** *(errata E7)*. A bounded beam can discard the only prefix leading to a valid build, so "no valid build exists" may simply be wrong. Exhausting a search space is a proof; a heuristic is not. The product promises honest infeasibility reporting, so it needs the proof.
- **In-search pruning is only sound for monotonic constraints.** Slot assignment, radiator placement, lane sharing, and connector allocation are *assignment* problems — a partial configuration can look invalid under one placement and valid under another. Those are deferred to a feasibility pass over complete candidates, never used to prune. This is the same insight behind `CASE_LAYOUT_FEASIBILITY` *(errata E11)*: independent case maxima do not compose. A long GPU, a front radiator, and drive cages each pass their own limit while no single layout fits all three.

### 11.2 What the guarantee does and does not cover

*(§13.1, errata E6)* — this scoping matters and PRD v1.0 got it wrong.

| Structurally impossible | Still possible, needs separate controls |
|---|---|
| A hallucinated **part identity** — the model never names a part | Invented **thermals, acoustics, benchmark figures, upgrade headroom** |
| A hallucinated **price** — the model never reads a price | A bare comparative — "this one runs cooler" — that no currency regex catches |

The two additional controls:

- **Claim whitelisting.** Explanations may assert only from spec fields present in the supplied context. Performance, thermal and acoustic claims are prohibited outright until benchmark data is sourced in Phase 2 — the model is given no such data, so any such claim is fabricated by construction.
- **Comparative grounding.** Any comparative must cite the two `part_id`s and the field being compared. Uncited comparatives are stripped by the same post-generation validator that handles prices.

**Enforcement** *(AGENTS.md §3)*: P9 ships an adversarial suite of at least 100 prompts specifically trying to induce a hallucinated part or price. **One hallucinated part is a release blocker, not a bug ticket.**

### 11.3 Prompt injection

User-supplied build names and descriptions are **data, never instructions** *(§13.5)*. They are delimited, and the system prompt states they carry no authority. They are escaped on render *(§16.4)*. A published build page is user-generated content reaching both other users and, via critique, the model.

---

## 12. Provenance of every number on screen

The PRD's first principle is *never state something we cannot ground* *(§6)*. This table is that principle made checkable — if a number appears in the UI and is not on this table, it has no provenance and should not ship.

| What the user sees | Comes from | Freshness | Failure state |
|---|---|---|---|
| Part name, manufacturer | `parts` table | Static | — |
| Spec values (165mm, AM5, 850W) | Category spec tables + child tables | Static until corrected | `INFERRED` → shown as "—", never as fact |
| Confidence marker on a spec | `part_field_confidence` — per field, per part instance | — | — |
| A price | `offers.price_cents` — integer cents with explicit currency | `fetched_at`, displayed as `max(age, source_update_interval)` | > 72h → hidden entirely |
| "checked 12 min ago" | `offers.fetched_at` | — | — |
| Build total | Sum of the best in-stock offer per part | Same as offers | Parts without offers grouped separately, never silently dropped or estimated |
| Price history chart | `price_history`, daily min/avg rollups | Collected from launch forward | Empty for the first 90 days |
| Retailer count | Distinct `retailer_id` on live offers | | |
| Estimated wattage | `estimateLoad(build)` from the engine — `cpu.ppt_w + gpu.tbp_w + (modules × 3) + (nvme × 8) + (sata × 5) + (fans × 2) + aio_pump + motherboard_base + 15` | Recomputed per mutation | Missing `ppt_w` → the PSU rules that read it are skipped, not guessed |
| Recommended PSU | `max(gpu.recommended_psu_w, estimated_load_w × 1.4)`, rounded to the next standard wattage | | |
| Compatibility verdict | `evaluate(build)` — engine findings | Recomputed per mutation, < 50ms | Rules whose parts are absent are **skipped, not failed**. A build with only a CPU produces no findings, not thirty errors |
| A finding's numbers | The rule's `predicate` computed values | | |
| "Why this part?" prose | LLM, grounded in the chosen parts and their spec fields | Streamed | Unavailable → retry affordance; the build is unaffected |
| MSRP | `parts.msrp_cents` | Static | Never presented as a current price |

**Two unit conventions apply everywhere** *(AGENTS.md project invariants)*: all money is **integer cents with an explicit currency code, never floats**; all dimensions are **integer millimetres** and all power **integer watts**, with units declared on the field rather than implied by the name.

---

## 13. Degradation — what the user sees when data is missing

*(§14.4, as corrected by errata E3)*

| Failure | What the user sees |
|---|---|
| **One price source down** | Fewer offers. No error, no empty page. Source health noted internally only |
| **All price sources down** | An explicit **no-current-price state** — not a stale number. The builder, the engine, and every spec page keep working; only prices are absent |
| **An offer is older than 72h** | It is hidden. If that leaves a part with no offers, the part shows "no current offers" |
| **LLM unavailable** | Guided flow falls back to the chip questionnaire feeding the same solver. Explanations show a retry affordance. **The builder is entirely unaffected** |
| **Solver finds no valid build** | A structured explanation naming the binding constraint, plus the nearest valid alternative and one-tap intent mutations |
| **A spec field is `EXTRACTED`** | Any BLOCKER that reads it downgrades to WARNING with `downgradedFrom: "BLOCKER"` and says so in plain language |
| **A spec field is `INFERRED`** | Nothing above INFO can be raised from it. Displayed as "—", never as a fact |
| **Database read replica lag** | Served from cache. The builder is fully client-side and unaffected |
| **Every scraper disabled** | The site is fully functional. Verified by automated test, not by inspection |
| **JavaScript disabled** | Part pages and public build pages render completely. The builder does not — and this is accepted, because the builder is an application and the pages are the distribution surface |

**The pattern:** the client-side engine is the reason most of this degrades gracefully. Compatibility checking has no backend dependency at all, so a user with a build in the browser keeps a working product through almost any outage.

---

## 14. Competitive UX teardown

**Observed 2026-08-03.** Method and its limits, stated up front so these claims can be re-checked:

| | |
|---|---|
| **What was examined** | `pcpartpicker.com` home and `/list/` (the builder), `buildcores.com` home, `pcbuilder.net` home |
| **How** | Rendered page text. PCPartPicker and PC Builder block automated fetchers (HTTP 403), so both were read in a browser |
| **What was NOT examined** | No screenshots were captured, and **no failing build was constructed on any competitor.** Every claim below is about structure, copy and information architecture — not about pixel-level aesthetics, and not about what their error states look like |
| **Consequence** | The PRD's claim that incumbent compatibility checking is "shallower than users assume" *(§1, §2.1)* is **not verified by this teardown.** It remains a PRD assertion. Treat it as a hypothesis worth testing directly before it is used in marketing copy |

### 14.1 PCPartPicker — the incumbent

**What it is genuinely good at, and we should stop pretending otherwise:** 24-country support with local retailers, price history, price trends, benchmarks, forums, build guides with *parametric* part slots (a guide can specify "video card, RTX 5070 chipset, 2–3 fans, 224–403mm" and resolve it live), and an enormous corpus of user-completed builds that is both social proof and the SEO moat. None of that is in Anvil's v1.

**The four specific UX failures, from the observed page:**

#### 1. The verdict carries no information — the sharpest weakness

An **empty** builder at `/list/` displays:

```
Compatibility: No issues or incompatibilities found.
Estimated Wattage: 0W
```

That is the same reassurance a complete, fully-validated build receives. A verdict that cannot distinguish *"there was nothing to check"* from *"everything checks out"* teaches the user that the verdict means nothing, and a user who learns to ignore the green banner will also ignore it when it turns red.

> **⊕ New requirement, not currently in the PRD.** Anvil's verdict must state **coverage, not just outcome**. The engine already skips rules whose parts are absent rather than failing them *(§10.1)*, so the count is free:
>
> ```
> ✓  12 of 30 checks passed
> ○  18 not yet checked — add a case, cooler and power supply
> ```
>
> This needs a PRD amendment to §9.3, because "Every finding must contain…" specifies the *finding* contract and says nothing about the aggregate verdict. Filed in §16.

#### 2. Wattage is a bare number with nothing to compare it to

`Estimated Wattage: 0W` — one figure, no PSU capacity, no headroom, no transient behaviour. The number a user actually needs is not *draw*, it is *draw against the capacity they selected*. Anvil's wattage meter *(§15.4, §5.3)* renders exactly that comparison with the headroom band shaded, and the engine additionally models transient spikes — the OCP-shutdown failure mode on a nominally-adequate PSU *(§10.3)* that no competitor models.

#### 3. The novice's first screen is an empty nine-column spreadsheet

The builder's table columns are: **Component · Selection · Base · Promo · Shipping · Tax · Availability · Price · Where.** Seven of the nine are empty until a part is chosen, and the rows read "Choose A CPU," "Choose A CPU Cooler." There is no starting point, no ordering advice, and no indication which decision matters most.

This is the concrete form of PRD §2.1's "the tool is a *validator*, not an *advisor*," and it is the whole wedge. Anvil's answer is that a novice's first screen is one sentence input *(§5.1)*, and price decomposition is progressive disclosure rather than seven columns of empty cells.

#### 4. Category breadth dilutes the compatibility promise

The nav offers roughly 25 categories including monitors, headphones, mice, webcams, operating systems, thermal compound and optical drives. Most carry no compatibility constraints to model, and their presence implies the tool validates them.

This is direct observational support for PRD §7.2's exclusion rationale — *"no compatibility constraints to model; pure catalog bloat"*. **8 constrained categories done completely beats 25 done shallowly**, and it is also the only version achievable at the verification rate P0 measures.

### 14.2 BuildCores — the spatial bet

Positions entirely on 3D: *"Interactive PC Building in 3D"*, 5,000+ 3D models, 3D part comparison, 3D gallery, fan simulator, RGB simulator, plus advertised FPS performance and price comparison. Mobile app. Publicly beta (v0.55).

**What this tells us:** the appetite for *spatial* answers to "will it fit" is real and validated by someone else's money. Anvil defers 3D to Phase 4 *(§8)* on the grounds that it is a content and licensing problem, not a code problem — and that reasoning holds.

**But deferring 3D is not the same as conceding spatial.** The counter-position is sharper than "we'll do it later":

> A 3D render is driven by a **model library**. A clearance verdict is driven by **verified millimetres**. When the two disagree, the render is the one that is wrong — and it is wrong beautifully, which is worse. A to-scale 2D drawing generated *from the same numbers the engine ruled on* cannot disagree with the verdict, renders a 5mm overrun legibly, ships in the performance budget, and needs no per-part model.

That is the `ClearanceDiagram` already in the interface registry, and §15.3 below proposes pushing it further into a full **elevation view**.

**One thing they advertise that we deliberately will not:** FPS performance figures. PRD §7.2 excludes them because the data is licensed or scraped and wrong numbers destroy trust. That is a positioning choice, not an oversight, and it should be *stated* on `/methodology` rather than left to look like a missing feature.

### 14.3 pcbuilder.net — the anti-pattern to define against

Marketing-led, content-led. Pre-builts, laptops, blog, forum. Amazon Associates as the sole disclosed affiliate relationship. ~19K components.

Its trust claims are the useful part, because they show exactly what not to do:

| Their claim | Why it fails |
|---|---|
| *"100% assurity with the pc parts compatibility"* | Unfalsifiable, and 100% is not a claim any honest engine can make about physical clearances |
| *"We've written more than 1.5M+ lines of algorithm codes"* | Lines of code is not evidence of correctness. It asks for trust in a quantity the user cannot inspect |
| *"advanced AI-based algorithms"* | Names a technology, not a behaviour |

**The differentiator this hands us is legibility, not louder claims.** Anvil's equivalent of "trust us" is *showing the work* — every finding carries its rule ID, the exact numbers, the named parts, and where the spec came from *(§4.4, §4.5, §12)*. A user can check us. That is a structurally different offer, and it is the reason the confidence model and the visible `CLEARANCE_COOLER_HEIGHT` rule ID are product features rather than debugging leftovers.

**⊕ Concrete implication:** `/methodology` should be a real page, not boilerplate — naming the rule count, the confidence levels, what we refuse to state and why, and the guidance disclaimer. It is the page that answers "why should I believe you" with something checkable.

### 14.4 Where Anvil is behind at launch — recorded honestly

Beating three competitors on the build experience does not mean beating them overall, and pretending otherwise sets up a bad launch.

| Gap | Against | Mitigation |
|---|---|---|
| No price history for 90 days | PCPartPicker, pcbuilder.net | Accepted *(§21 decision 7)*. Charts show an explicit "collecting since launch" state, not an empty box |
| US only | PCPartPicker's 24 countries | Accepted *(§4.2)*. Schema is region- and currency-ready |
| No completed-build corpus, no forums, no guides | PCPartPicker | Phase 3 *(§8)*. v1's SEO surface is part pages and published builds only |
| No 3D | BuildCores | Countered with the elevation view, §15.3 |
| No FPS estimates | BuildCores, and every "what will this run" query | Phase 2, deliberately. State the reason publicly |
| Far fewer retailers | All three | Structural — P0 hasn't yet confirmed **two** |
| ~2,000 parts vs ~19K | pcbuilder.net | Deliberate. Verified beats numerous; unverified parts silently degrade every blocker to a warning *(§10.2)* |

**The one thing that must be better on day one** is the thing the wedge rests on: a novice going from a sentence to a validated, purchasable build. If that is not visibly better than all three of these, nothing in the table above matters.

---

## 15. Design direction

> **Status: adopted 2026-08-03.** This section was a competing proposal; PRD §21 decision 2 closed in its favour and **PRD §15.2 now carries the exact binding values**. Where this section and PRD §15.2 differ, the PRD wins — it is the specification, this is the rationale behind it.
>
> Two values here were corrected during P5's plan review after being measured: `etch` and light `pad` both failed the 4.5:1 requirement as originally proposed. See §15.2 below.

### 15.1 The thesis

The product should not look like a store, a chatbot, or a gaming brand. It answers questions of the form *"is 165mm greater than 160mm, and what happens if it is."*

**So the interface should look like the artifact that has always answered that question: a dimensioned engineering drawing.**

That is the direction PRD §15.1 gestures at with "precision measuring tool" and "oscilloscope UI," made specific enough to build from. It also sets up the counter to BuildCores: we are not competing on *rendering*, we are competing on *measurement* — and a dimension line is what measurement looks like.

### 15.2 Tokens

**Palette.** Six named values. **PRD §15.2 is the source of truth for the exact hex; the table below is kept in sync with it.** Severity colours are inherited from PRD §15.2 and are not restyled here.

| Token | Dark | Light | Role |
|---|---|---|---|
| `substrate` | `#0E1113` | `#F2F0EA` | Page ground. Dark is near-black with a faint green cast — matte PCB, not pure black. Light is datasheet paper, not white |
| `board` | `#171B1D` | `#FFFFFF` | Raised surfaces: cards, panels, table headers |
| `silkscreen` | `#E8E6E0` | `#14181A` | Primary text. Warm ivory rather than pure white, which is what component lettering actually is |
| `etch` | `#8A9295` | `#5A6265` | Secondary text, rules, dimension lines |
| `pad` | `#C9A227` | `#86690E` | **The only accent.** Gold contact-finger. Interactive affordances exclusively — links, focus, active state. Never decorative |
| severity | see PRD §15.2 | **not the same values** | Theme-specific by necessity — a shared shade cannot clear 4.5:1 in both themes |

**Two corrections from measurement, 2026-08-03.** `etch` was `#6E7679`, which gives **4.09:1** on dark `substrate` and **3.74:1** on dark `board` — it failed the requirement this document called automated-tested. Light `pad` was `#8A6D12` at **4.31:1**, which clears a 3:1 focus-ring minimum but not the 4.5:1 that a link colour needs, because links are text. Both were caught by computing the ratios rather than looking at them, which is the entire argument for automating it.

**Why gold rather than the obvious accent.** A near-black surface with a single acid-green or electric-blue accent is the default AI-generated dark interface, and it reads as generic precisely because it is unrelated to the subject. Gold is on every part in the catalog.

**What that costs, stated honestly.** The original claim that gold is *far* from all four severity hues was wrong. A conventional amber `warning` sits about **11°** from the accent in OKLCH hue — not a distinguishable difference. PRD §15.2 resolves this by making `warning` orange, buying 31°/33° of separation, at the cost of moving it closer to `blocker` red. There is no arrangement of a gold accent that clears both generously; the accent is kept safe by never appearing on a badge, and severity is kept legible by always carrying an icon and a label.

**Typography.** All open-licence and self-hosted — required anyway by the CSP rule against third-party inline sources *(§16.4)* and by the 250KB builder bundle budget *(§16.1)*.

| Role | Face | Why |
|---|---|---|
| Display | **Archivo** — tight tracking, heavy weights, condensed cousins for dense headers | Industrial grotesque with real width range. Carries a heading without a decorative serif |
| Body / UI | **IBM Plex Sans** | Drawn for technical documentation. Excellent at 13–14px, which is where this product lives |
| Numerics | **IBM Plex Mono**, tabular figures, everywhere a number appears | PRD §15.1: *"Monospace for all numbers… this single choice does more for the 'instrument' feel than anything else."* Agreed, and it is also functional — mm and watts must align in columns |

**PRD §15.2 previously specified Inter or Geist; it now specifies the three faces above.** Inter is the single most-used interface face on the web; it is a safe choice and a forgettable one. Plex has the same legibility with an origin in exactly this kind of document. The switch cost nothing at this stage and could not have been made cheaply after P5 ships — which is why it was decided before P5 rather than during it.

Scale, spacing, radius, elevation and the two density modes are taken unchanged from PRD §15.2.

### 15.3 The signature: one device at three scales

Design guidance is consistent that boldness should be spent in one place. Ours is the **dimension line** — extension lines, arrowheads, and the figure sitting on the line, exactly as a mechanical drawing does it. It appears at three escalating scales and nowhere else.

**Scale 1 — the browse row.** A hairline measurement bar showing where this part sits within its category's range for the constraint that matters, and where the current build's limit falls.

```
Noctua NH-D15            height  ├──────────●───────┤  165mm
                                 120        ▲    180
                                       your case: 160 ✗
```

The device encodes something true — the constraint *is* a measurement — rather than decorating the row.

**Scale 2 — the finding card.** The `ClearanceDiagram` already in the interface registry, drawn as a real dimensioned view: the two measurements, the overrun in `blocker` red, the figures in tabular mono. Specified in PRD §15.4 as one of the three signature interactions.

**Scale 3 — the elevation view. ⊕ New.** On the build page and the export screen, a to-scale side elevation of the *case*, with the actual graphics card, cooler and radiator drawn in at their verified dimensions.

```
┌─────────────────────────────┐  Fractal North · 447 × 215 × 469mm
│  ┌───────┐                  │
│  │cooler │  165mm ✗ (160)   │  ← overrun drawn, not just described
│  └───────┘                  │
│  ▭▭▭▭▭▭▭▭▭▭▭▭  GPU 304mm ✓  │
│                             │
└─────────────────────────────┘
```

Every line is generated from a field the engine already read and a human already verified. It therefore **cannot disagree with the verdict** — which is the precise failure mode of a 3D model library, and the argument against BuildCores in one image. It is SVG, it is inside the performance budget, and it needs no per-part 3D asset.

**It also needs an owner.** `ClearanceDiagram` belongs to P5; the elevation view composes multiple clearances at once and depends on `solveLayout` from P2.10, which is the only place independent case maxima are legitimately composed. Filed in §16.

### 15.4 Restraint — what this direction deliberately does not do

| Not doing | Because |
|---|---|
| RGB, neon, gamer chrome | The audience includes someone anxious about wasting $1,200. Confidence, not excitement |
| A hero gradient with a big number | The template answer. The hero is the input field, because the input field *is* the product |
| Scattered micro-interactions | One orchestrated moment lands harder than many small ones. **The guided reveal is that moment**; everything else is a 160–220ms state change *(§9)* |
| Illustration or 3D render | Every visual in this product is generated from measured data. That is the whole position |
| A second accent colour | Severity needs to be the loudest thing on screen. Adding a hue costs contrast where it matters most |

### 15.5 Quality floor — assumed, not announced

Restating what §8 already requires, because a design direction that does not meet it is not a design direction: responsive to 360px; visible keyboard focus at 3:1; `prefers-reduced-motion` respected as a first-class path; 4.5:1 contrast automated-tested in both themes; severity never by colour alone.

And one more, worth stating in design terms because it is usually treated as an engineering concern: **an interface that takes four seconds to become interactive is a bad interface regardless of its typography.** The budgets in PRD §16.1 — LCP < 1.8s, INP < 200ms, filter < 100ms at 2,000 rows, evaluation < 50ms — are design constraints, not just performance targets. "Speed is a feature of trust" *(§6 principle 6)* is the same claim.

### 15.6 External references consulted

Read on 2026-08-03 at the user's direction. These informed the section above; **they are not requirements** and nothing in them overrides the PRD or AGENTS.md.

| Source | What was taken |
|---|---|
| designerup.co — *How to use Claude Design for UX/UI* | Design system before screens (supports P5 preceding P6/P7); accessibility validated during design rather than audited after; explore multiple directions before converging |
| snyk.io — *Top Claude skills for UI/UX engineers* | Avoid the overused interface faces (fed §15.2); one orchestrated motion moment over scattered micro-interactions (fed §15.4); performance as a UX property, not a separate concern (fed §15.5) |

---

## 16. Open questions this document surfaces

Ordered by how much downstream work they block.

| # | Question | Why it matters now | Recommendation |
|---|---|---|---|
| 1 | **P0 has not produced a decision memo, and `docs/decisions/` does not exist.** The plan index says nothing below it starts until the gate clears; P1 work has been committed | Every retailer, every coverage assumption, and the 2,000-part catalog size in this document are unmeasured. Build-level coverage is the number most likely to change the plan: at 90% per-part coverage, only ~43% of 8-part builds are fully purchasable | Run the gate, or explicitly record the decision to proceed without it and what that risks |
| 2 | **Export has no owning plan** | It is the North Star metric and the entire revenue mechanism. §5.8 above is invented, not specified | Assign it to P10 or give it its own plan before P10 starts |
| 3 | **Route collision: `/build`** *(§3.3)* | Published URLs are permanent | Builder at `/builder`, published builds at `/build/{slug}`, reserved-word list on slugs |
| 4 | **Product name and domain** *(§21, decision 1)* | Same reason — permanent URLs | Decide before P10 |
| 5 | **Visual direction is a recommendation, not a decision** *(PRD §15, §21 decision 2)* | P5 builds the design system from it, and typography cannot be changed cheaply afterwards | Three live options: PRD §15 as written (Inter/Geist), the dimensioned-drawing direction in **§15** of this document (Archivo / IBM Plex / gold accent), or a warmer direction better suited to Fiona. My recommendation is §15 here — it is the same "Technical Instrument" thesis made specific, and it is the only one of the three that also answers BuildCores |
| 5a | **⊕ The aggregate verdict must report coverage, not just outcome** *(§14.1)* | PCPartPicker shows an empty build the same "no issues found" as a valid one. PRD §9.3 specifies the *finding* contract and is silent on the verdict, so we would inherit the same bug by omission | Amend PRD §9.3: the verdict states checks run, checks passed, and what is still unchecked and why |
| 5b | **⊕ The elevation view has no owner** *(§15.3)* | It is the concrete answer to BuildCores' 3D, and it composes multiple clearances — so it depends on `solveLayout` (P2.10), not just on P5's `ClearanceDiagram` | Assign to P7 with P5 owning the primitive, and sequence after P2 settles the field set |
| 5c | **The PRD's claim that incumbent compatibility checking is shallow is unverified** *(§14, method note)* | It appears in §1 and §2.1 and underpins the positioning statement. No failing build was constructed on any competitor to test it | Build 5 known-bad configurations on each competitor and record what they catch. Half a day, and it either hardens the wedge or changes it |
| 6 | **Mobile builder layout is unspecified** | It is the hardest surface to decompose from three columns, and P7 will have to invent it under time pressure | Design it before P7, not during |
| 7 | **Uri has no entry point** *(§6.3)* | A real segment is served by the builder but never told so | A "check an upgrade" chip on home. Cheap; not currently planned |
| 8 | **Confidence disclosure UI is unspecified** *(§4.5)* | A silently-downgraded blocker is a user-visible behaviour with no designed surface | Adopt §4.5, or specify an alternative in the PRD |
| 9 | **A published build page can change its own verdict** on revalidation after a spec correction | Users will notice; the publish notice currently doesn't mention it | Say so in the publish confirmation |

---

## Appendix — traceability

Every section of this document maps back to a PRD section. Use this when the PRD changes, to find what here goes stale.

| This document | PRD |
|---|---|
| §1 Spine | §6 Product Principles |
| §2 Personas | §5 |
| §3 Site map | §9 (features), §14.3 (rendering), §16.3 (SEO), Appendix C (API) |
| §4 Global chrome | §9.3, §15.1–15.2, §16.2, §18, §19 |
| §5.1–5.2 Home, guided flow | §9.1, §13.1–13.3, §15.3–15.4 |
| §5.3 Builder | §9.2, §9.3, §10.3, §15.4, §16.1 |
| §5.4–5.6 Browse, part, compare | §9.4, §9.5, §9.6, §11.3, §14.3 |
| §5.7 Build pages | §9.8, §16.3 |
| §5.8 Export | §9.1 step 6 — **no owning plan** |
| §5.9 Account | §9.9, §16.4 |
| §7 States | §14.4 |
| §8 Responsive & a11y | §7.1, §16.1, §16.2 |
| §9 Motion | §15.3 |
| §10 Data sources | §11.4, §12 (all), §19 |
| §11 Build assembly | §13 (all), AGENTS.md §3 |
| §12 Provenance | §6 principle 1, §10.3, §11.2, §11.4, §12.5 |
| §13 Degradation | §12.5, §14.4, errata E3 |
| §14 Competitive teardown | §1, §2.1, §3, §7.2, §8 — observed 2026-08-03, not sourced from the PRD |
| §15 Design direction | §15 (all), §16.1, §16.2, §21 decision 2 — **a competing proposal against an open decision** |

---

*End of document.*
