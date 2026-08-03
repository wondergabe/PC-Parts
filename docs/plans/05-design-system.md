# P5 — Design System — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Status: DRAFT, not yet adversarially reviewed.** P2's plan looked finished and contained roughly thirty defects that only appeared under execution. Assume this one does too. Run a Codex review before Task 1.

**Goal:** Build `packages/ui` — tokens, theming, primitives, motion utilities and the three signature components — plus `apps/web`, the Next.js application that hosts the gallery they are reviewed in.

**Tech Stack:** TypeScript 5.7 (strict) · React 19 · Next.js 15 (App Router) · Tailwind CSS 4 · shadcn/ui · Vitest + Testing Library · axe-core

**Source spec:** [`docs/PRD.md`](../PRD.md) §15 (design system), §16.1 (performance), §16.2 (accessibility), §9.3 (finding presentation)
**Visual direction:** [`docs/experience.md`](../experience.md) §15 — **decided**, PRD §21 decision 2 closed 2026-08-03
**Depends on:** P1 (`@anvil/schema` for facet types), P2 (`@anvil/engine` for `Finding`, `PowerEstimate`, `Feasibility`)

---

## Why this plan exists and what it is not

P5 needs no data. That is the whole reason it can run now, with P0 unresolved and the catalog empty. Everything here is built and reviewed against fixtures from `@anvil/engine/testing`.

**It is not a component library for its own sake.** Three components carry real product weight and the rest is scaffolding:

| Component | Consumes | Why it matters |
|---|---|---|
| `SeverityBadge` | `Finding["severity"]` | PRD §16.2 forbids colour as the only signal. Every verdict the engine produces renders through this |
| `WattageMeter` | `PowerEstimate` | The `breakdown` is a contract, not a debugging aid — P2 pinned it by test specifically so this could render it |
| `ClearanceDiagram` | `Finding` + part dimensions | The answer to BuildCores' 3D. Generated from the same verified millimetres the engine ruled on, so it **cannot disagree with the verdict** |

---

## Global Constraints

Every task's requirements implicitly include this section.

- **Contrast is automated, not eyeballed.** 4.5:1 for body text in **both** themes, asserted by test over the token set. A palette that has never been measured is a palette that fails on the one screen nobody checked.
- **Severity is never colour alone** (PRD §16.2). Icon, colour and a text label, always. Enforced by a test that renders every severity and asserts a non-colour signal is present.
- **`prefers-reduced-motion` is a first-class path, not an afterthought.** Every motion utility ships both branches, and a test asserts the reduced branch removes transform and opacity transitions rather than shortening them.
- **No layout-triggering animation.** `transform` and `opacity` only. Enforced by a lint rule or a token-level test — animating `width`, `height`, `top` or `left` is a defect.
- **Fonts are self-hosted.** Required by the CSP rule in PRD §16.4 (no third-party inline sources) and by the 250KB builder budget in §16.1. No Google Fonts CDN.
- **Every number renders in tabular figures.** Millimetres and watts must align in columns. This is functional, not stylistic.
- **`packages/ui` may not import `@anvil/db`, `drizzle-orm`, or any server-only module.** It ships to the browser inside the same 250KB budget the engine's 12.7KB already sits in.

---

## The visual direction, as build inputs

Settled in `docs/experience.md` §15 and PRD §21 decision 2. Restated here as values, because a plan that says "see the other document" gets implemented from memory.

**Palette — six named tokens.** Severity colours are inherited unchanged from PRD §15.2 and are *not* restyled here.

| Token | Dark | Light | Role |
|---|---|---|---|
| `substrate` | `#0E1113` | `#F2F0EA` | Page ground. Near-black with a faint green cast; light is datasheet paper, not white |
| `board` | `#171B1D` | `#FFFFFF` | Raised surfaces: cards, panels, table headers |
| `silkscreen` | `#E8E6E0` | `#14181A` | Primary text. Warm ivory, which is what component lettering actually is |
| `etch` | `#6E7679` | `#5A6265` | Secondary text, rules, dimension lines |
| `pad` | `#C9A227` | `#8A6D12` | **The only accent.** Interactive affordances exclusively — links, focus, active state. Never decorative |
| severity | red / amber / blue / violet / green | same | Locked by PRD §15.2 |

**Why gold rather than acid green or electric blue:** those are the default AI-generated dark-interface accents and read as generic because they are unrelated to the subject. Gold is on every part in the catalog. More importantly it is *far* from all four severity hues — the accent must never be mistaken for a warning.

**Typography.** All open-licence, self-hosted.

| Role | Face | Why |
|---|---|---|
| Display | **Archivo** | Industrial grotesque with real width range; carries a heading without a decorative serif |
| Body / UI | **IBM Plex Sans** | Drawn for technical documentation, excellent at 13–14px, which is where this product lives |
| Numerics | **IBM Plex Mono**, tabular | PRD §15.1 asks for monospace numerals; this also makes mm and W align in columns |

**The signature device is the dimension line** — extension lines, arrowheads, the figure sitting on the line, as a mechanical drawing does it. It appears at three scales and nowhere else. Boldness spent in one place.

---

## File Structure

| File | Responsibility |
|---|---|
| `packages/ui/src/tokens.ts` | Token values as data — the single source both CSS and tests read |
| `packages/ui/src/tokens.css` | Generated custom properties, light and dark |
| `packages/ui/src/theme.tsx` | `ThemeProvider`, `useTheme`, the `data-theme` contract |
| `packages/ui/src/motion.ts` | Duration/easing tokens and the reduced-motion branch |
| `packages/ui/src/primitives/*` | Button, Input, Select, Dialog, Tooltip, Table, Card on shadcn/ui |
| `packages/ui/src/severity/SeverityBadge.tsx` | Icon + colour + label |
| `packages/ui/src/numeric/*` | `Measurement`, `Wattage`, `Money` — tabular figures, unit suffixes |
| `packages/ui/src/diagram/DimensionLine.tsx` | The primitive the three scales share |
| `packages/ui/src/diagram/ClearanceDiagram.tsx` | 2D to-scale clearance visual |
| `packages/ui/src/meter/WattageMeter.tsx` | Consumes `PowerEstimate` |
| `apps/web/` | Next.js app; `/gallery` route hosting every primitive |

---

## Task 1: Scaffold `apps/web` and `packages/ui`

**Interfaces:** Produces the workspace packages. No exported symbols yet.

- [ ] **Step 1: Add both packages to the workspace**

`apps/web` is a Next.js 15 App Router application. P1 declared `apps/*` in `pnpm-workspace.yaml` and created nothing under it; this is where that is filled in.

- [ ] **Step 2: Write the failing test**

`packages/ui/src/no-server-imports.test.ts` — the mirror of the engine's `no-deps.test.ts`. Assert `packages/ui/src` contains no import of `@anvil/db`, `drizzle-orm`, `pg`, or `node:*`.

**Expected: FAIL** on "finds source files to check" until `tokens.ts` lands, then PASS.

> This is a guard test. Per AGENTS.md §1 it has no red state to observe — verify it by adding a temporary file importing `drizzle-orm`, watching it fail, and deleting it.

- [ ] **Step 3: Add the exact commands to AGENTS.md §1**

`pnpm --filter @anvil/web dev`, `pnpm --filter @anvil/web build`, and whatever the gallery route needs. AGENTS.md §1 requires any command used to be in the table, added in the same commit.

- [ ] **Step 4: Full gate and commit**

---

## Task 2: Tokens as data, and the contrast gate

**Interfaces:** Produces `TOKENS`, `type ThemeName = "light" | "dark"`, `contrastRatio(a, b): number`

**This task is the one that makes the palette trustworthy.** Everything after it inherits whatever this gets right or wrong.

- [ ] **Step 1: Write the failing test**

`packages/ui/src/tokens.test.ts`:

- every token in the table above exists for both themes
- `contrastRatio(silkscreen, substrate) >= 4.5` in **both** themes
- `contrastRatio(etch, substrate) >= 4.5` in both themes — secondary text is still text
- `contrastRatio(pad, substrate) >= 3.0` in both themes — the focus-ring minimum from PRD §16.2
- every severity colour is at least 3.0 against both `substrate` and `board`
- **the accent is not confusable with any severity hue** — assert a minimum hue distance between `pad` and each severity colour

That last assertion is the one that encodes a decision rather than a measurement. It is why the accent is gold.

- [ ] **Step 2: Run it. Watch it fail.** Expected: `Failed to resolve import "./tokens"`.

- [ ] **Step 3: Implement `tokens.ts` and generate `tokens.css`**

Tokens are **data first, CSS second**. The test reads the same values the stylesheet does, so a hand-edited CSS variable that drifts from the token set is impossible.

- [ ] **Step 4: If a contrast assertion fails, change the colour, not the threshold.**

Recorded explicitly because it is the obvious wrong move under time pressure. The values above are a proposal; 4.5:1 is a requirement.

- [ ] **Step 5: Full gate and commit**

---

## Task 3: Theming, and the `data-theme` contract

**Interfaces:** Produces `ThemeProvider`, `useTheme()`

- [ ] **Step 1: Write the failing test**

- default follows `prefers-color-scheme`
- an explicit choice stamps `data-theme` on the root element and **overrides the media query in both directions**
- the choice persists across reload
- no flash of the wrong theme on first paint — the resolution script runs before hydration

The two-directions assertion matters: a naive implementation only overrides dark→light, and light-preferring users who choose dark get the media query back on reload.

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 4: Motion utilities and the reduced-motion path

**Interfaces:** Produces `DURATION`, `EASING`, `useReducedMotion()`, `transition()`

- [ ] **Step 1: Write the failing test**

- every duration is within the PRD §15.3 range (160–220ms for state changes)
- `transition()` emits only `transform` and `opacity` — asserting that no returned property triggers layout
- under `prefers-reduced-motion: reduce`, transitions are **removed, not shortened**
- the reduced branch still changes state — a disabled animation must not disable the interaction

The last one is the failure mode: reduced-motion implementations that gate the state change on the animation completing, so reduced-motion users get a component that never opens.

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 5: The severity system

**Interfaces:** Consumes `Severity` from `@anvil/engine`. Produces `SeverityBadge`, `SEVERITY_META`

- [ ] **Step 1: Write the failing test**

- renders all four severities from `@anvil/engine`'s `Severity` union — **exhaustively, driven off the type**, so adding a fifth severity fails to compile rather than rendering blank
- each carries an icon **and** a text label, not colour alone (PRD §16.2)
- `downgradedFrom` renders a distinct affordance — a finding that *was* a blocker must not look identical to one that never was, because that is the user-visible half of the confidence model and PRD §4.5 leaves it unspecified
- axe reports no violations

> **This closes a gap the experience document flagged.** `docs/experience.md` §16 open question 8 notes that a silently-downgraded blocker is a user-visible behaviour with no designed surface. This is that surface.

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 6: Numeric components

**Interfaces:** Produces `Measurement`, `Wattage`, `Money`

- [ ] **Step 1: Write the failing test**

- tabular figures applied — assert the computed `font-variant-numeric`
- units render from the field's declared unit, never hardcoded at the call site
- `Money` takes **integer cents and a currency code** and never a float, matching the project invariant
- a column of differing values aligns — assert equal advance width across digits

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 7: Primitives on shadcn/ui

**Interfaces:** Produces Button, Input, Select, Dialog, Tooltip, Table, Card

- [ ] **Step 1: Write the failing test** — for each primitive: renders, is keyboard operable, has a visible focus indicator at 3:1, passes axe.

- [ ] **Step 2: Watch fail. Step 3: Implement against the tokens** — no raw hex anywhere outside `tokens.ts`, asserted by test.

- [ ] **Step 4: Full gate and commit**

---

## Task 8: The gallery route

**Interfaces:** Produces `/gallery` in `apps/web`

The design system is not reviewable as a test suite. This is the route where a human looks at it.

- [ ] Every primitive, every severity, both themes, both density modes, and a reduced-motion toggle.
- [ ] A contrast readout per token pair, rendered from the same `contrastRatio` the test uses — so the gallery cannot claim a ratio the test would fail.

---

## Task 9: `DimensionLine` — the signature primitive

**Interfaces:** Produces `DimensionLine`

The device all three scales share: extension lines, arrowheads, the figure on the line.

- [ ] **Step 1: Write the failing test**

- renders to scale — assert the rendered length is proportional to the value across three different inputs
- an overrun renders in `blocker` red **and** is labelled, never colour alone
- figures use tabular mono
- the SVG carries an accessible text alternative stating both measurements and the difference — a diagram a screen reader cannot convey is decoration

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 10: `ClearanceDiagram` and `WattageMeter`

**Interfaces:** Consumes `Finding`, `PowerEstimate` from `@anvil/engine`. Produces `ClearanceDiagram`, `WattageMeter`

- [ ] **Step 1: Write the failing tests**

`ClearanceDiagram`:
- built from the **same numbers the engine ruled on**, passed in — never re-derived, never re-measured. This is the property that makes it unable to disagree with the verdict, and it is the entire argument against a 3D model library
- a 5mm overrun is legibly visible, not sub-pixel

`WattageMeter`:
- renders `PowerEstimate.breakdown` and the segments sum to `loadW` — P2 pinned that invariant by test specifically so this could rely on it
- shows draw **against the selected PSU's capacity**, with the headroom band shaded. PCPartPicker shows a bare wattage number, and the figure a user needs is the comparison, not the draw
- the transient spike from `PSU_TRANSIENT_RISK` is representable

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 11: Density modes

**Interfaces:** Produces `DensityProvider`, `useDensity()`

- [ ] Two modes per PRD §15.2. Assert spacing tokens change and **font size does not** — density is spacing, not shrinking text below legibility.

---

## Task 12: Accessibility and performance gates

- [ ] axe in CI over the gallery route, zero violations
- [ ] contrast asserted at 4.5:1 across the full token matrix, both themes
- [ ] keyboard-only traversal of every primitive, verified by test
- [ ] reduced-motion verified by test, not by inspection
- [ ] no layout-triggering animation properties anywhere, asserted
- [ ] `apps/web` first-load JS budget measured and asserted, the way P2 measures its bundle — PRD §16.1 allows 250KB and the engine already occupies 12.7KB of it

---

## Definition of Done

- [ ] All 12 tasks committed
- [ ] Every primitive documented in the gallery, both themes, both densities
- [ ] Contrast automated-tested at 4.5:1 in both themes
- [ ] Severity never conveyed by colour alone, asserted by test
- [ ] `downgradedFrom` has a designed, tested surface
- [ ] Reduced-motion verified by disabling motion, not by reading the code
- [ ] Zero layout-triggering animation properties
- [ ] `packages/ui` imports nothing server-only, verified by test
- [ ] Fonts self-hosted; no third-party font requests in the network log
- [ ] First-load JS measured against the §16.1 budget
- [ ] No `any` in any exported signature
- [ ] PRD §15.2 amended to record the typography decision as shipped

---

## Notes for P6 and P7

- `ClearanceDiagram` is the primitive; **the elevation view is not built here.** It composes multiple clearances at once and therefore depends on `solveLayout` from P2 Task 10, not just on this component. `docs/experience.md` §16 open question 5b assigns it to P7 with P5 owning the primitive.
- `WattageMeter` consumes `PowerEstimate` directly. If P7 needs a different shape, that is a change to P2's contract and belongs there — not a second meter.
- The aggregate verdict surface (`docs/experience.md` §16 open question 5a — reporting checks *run* and *not yet run*, rather than a bare "no issues found") is **not in this plan.** It needs a PRD §9.3 amendment first. Flagged so it is not silently dropped.
