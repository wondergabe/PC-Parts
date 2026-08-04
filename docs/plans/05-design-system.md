# P5 — Design System — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
>
> **Status: reviewed 2026-08-03.** The draft was reviewed adversarially before Task 1, as the draft itself instructed. It contained roughly forty defects, twelve of them BLOCKER-class, including three separate ways the verification gates would have reported green having inspected none of this plan's code. See [Review corrections](#review-corrections-2026-08-03). Assume defects remain; when this plan and reality disagree, **reality wins and the correction is written back here in the same commit**.

**Goal:** Build `packages/ui` — tokens, theming, primitives, motion utilities and the three signature components — plus `apps/web`, the Next.js application that hosts the gallery they are reviewed in.

**Tech Stack:** TypeScript (repo resolves **5.9.3**, not the 5.7.2 in `package.json`'s range) · React 19.2.8 · **Next.js 16.3.0** (App Router) · Tailwind CSS 4.3.3 · shadcn/ui · Vitest + Testing Library · Playwright + `@axe-core/playwright`

> Next is **16**, not the 15 this plan originally specified. `next@latest` resolved to 16.3.0 — the exact scenario Task 1 Step 4 warned about. Both majors declare the same React peer range, so the choice was open and 16 was taken deliberately. Full reasoning and the pinned version table are in Step 4.

**Source spec:** [`docs/PRD.md`](../PRD.md) §15.2 (tokens — **exact values live there, not here**), §15.3 (motion), §16.1 (performance), §16.2 (accessibility), §9.3 (finding presentation)
**Visual direction:** [`docs/experience.md`](../experience.md) §15 — decided, PRD §21 decision 2 closed 2026-08-03
**Depends on:** P1 (`@anvil/schema`), P2 (`@anvil/engine`)

---

## Prerequisites — none of this plan starts until these land

The review found three changes P5 needs that **P5 does not own**. AGENTS.md §6: a change to an owned interface belongs to the owning plan.

| # | Change | Gates | Status |
|---|---|---|---|
| 1 | **PRD §15.2 exact tokens** — the spec named severity colours by word, with no hex anywhere in the repo, so Task 2 could not assert a ratio against "amber" | Task 2 | merged |
| 2 | **`Finding.measurement` + `estimateTransientPeakW`** in `@anvil/engine` — `Finding` carried the compared millimetres only inside prose | **Task 10 only** | merged |
| 3 | **PRD §15.3 animatable properties** — the section forbade two of the eight interactions it mandates | Task 4 | in flight |

> The `Facet` registry correction was listed here as a third prerequisite. **It is not one** — `Facet` appears nowhere in this plan, and the registry records P6 as its consumer. It was fixed anyway, but it never gated P5.
>
> Prerequisite 2 was recorded as gating Tasks 9 *and* 10. **Task 9 consumes no engine type** — `DimensionLine` takes plain numbers. Only Task 10 is gated.

**Do not begin Task 4 until prerequisite 3 is merged.** Tasks 1–3 depend on none of these.

---

## Why this plan exists and what it is not

P5 needs no data. That is the whole reason it can run now, with P0 unresolved and the catalog empty. Everything here is built and reviewed against fixtures from `@anvil/engine/testing`.

**It is not a component library for its own sake.** Three components carry real product weight and the rest is scaffolding:

| Component | Consumes | Why it matters |
|---|---|---|
| `SeverityBadge` | `Severity`, `Finding["downgradedFrom"]` | PRD §16.2 forbids colour as the only signal. Every verdict the engine produces renders through this |
| `WattageMeter` | `PowerEstimate`, `estimateTransientPeakW` | The `breakdown` is a contract, not a debugging aid — P2 pinned it by test specifically so this could render it |
| `ClearanceDiagram` | `Finding["measurement"]` | The answer to BuildCores' 3D. Fed the operands the predicate compared, so it **cannot disagree with the verdict** |

---

## Global Constraints

Every task's requirements implicitly include this section.

- **Contrast is automated, not eyeballed.** Asserted over an explicit `CONTRAST_CASES` table of role-specific foreground/background pairs — **never over every pair of tokens**. `board` on `substrate` is 1.09:1 dark and 1.14:1 light *by design*, being adjacent surfaces, so a whole-matrix assertion fails on its first intentional pair. Text is checked against **both** `substrate` and `board`; `board` is the harder surface in dark, and it is where most secondary text actually sits.
- **Severity is never colour alone** (PRD §16.2). Icon, colour and a text label, always.
- **`prefers-reduced-motion` is a first-class path.** Every motion utility ships both branches, and a test asserts the reduced branch **removes** transitions rather than shortening them — and that the state change still happens. The failure mode is gating the state change on animation completion, which gives reduced-motion users a component that never opens.
- **No layout-triggering animation.** Asserted as a **deny list**, taken verbatim from **PRD §15.3's "Animatable properties"**: `width`, `height`, `top`, `right`, `bottom`, `left`, `inset`, `margin`, `padding`, `font-size`, `border-width`. This plan does **not** define that list — an earlier revision did, overriding the PRD's then-current "transform/opacity only" wording on its own authority, which is exactly backwards: AGENTS.md §1 says the contract wins and the plan has the bug. The PRD was amended instead, and this plan cites it. **There is no Biome rule for this** — verified against Biome 1.9.4, which formats CSS but does not lint animated properties. It must be a test, and the test must scan authored CSS and keyframes as well as TS/TSX, because a raw `className` bypasses anything that only inspects `transition()`.
- **Fonts are self-hosted**, per the CSP rule in PRD §16.4 and the 250KB budget in §16.1. No Google Fonts CDN. They are configured in **`apps/web`** via `next/font/local` — `packages/ui` must never import `next/*`.
- **Every number renders in tabular figures.** Functional, not stylistic.
- **`packages/ui` may not import `@anvil/db`, `drizzle-orm`, `pg`, `server-only`, `next/*`, or any Node built-in** (with or without the `node:` prefix).

---

## The visual direction, as build inputs

**PRD §15.2 is the source of truth for exact values.** The tables below are rationale and must match it; a test asserts `TOKENS` equals what the PRD records, so drift is a build failure rather than a discovery.

**Palette.** **Four** neutrals plus one accent, per theme. Severity colours are **theme-specific** — see below. Note that `success` is a semantic colour with no `Severity` member, so it is not one of the four the badge renders.

| Token | Dark | Light | Role |
|---|---|---|---|
| `substrate` | `#0E1113` | `#F2F0EA` | Page ground |
| `board` | `#171B1D` | `#FFFFFF` | Raised surfaces: cards, panels, table headers |
| `silkscreen` | `#E8E6E0` | `#14181A` | Primary text |
| `etch` | `#8A9295` | `#5A6265` | Secondary text, rules, dimension lines |
| `pad` | `#C9A227` | `#86690E` | **The only accent.** Interactive affordances exclusively |

> **Two values were corrected by measurement.** `etch` was `#6E7679` — **4.09:1** on dark `substrate` and **3.74:1** on dark `board`, failing the requirement the draft called automated-tested. Light `pad` was `#8A6D12` at **4.31:1**, which clears a 3:1 focus ring but not the 4.5:1 a link colour needs, because links are text. Both were caught by computing the ratios, which is the entire argument for automating it.

**Severity colours cannot be shared across themes.** Clearing 4.5:1 against dark `board` requires relative luminance ≥ 0.22246; against light `substrate`, ≤ 0.15475. Those ranges do not overlap. The draft's table said "same" for both themes, which is arithmetically impossible. Ten values are specified in PRD §15.2.

**The accent/warning collision, stated honestly.** The draft justified gold on the grounds that it is *"far from all four severity hues."* That was false: a conventional amber warning sits about **11°** from the accent in OKLCH hue. PRD §15.2 resolves it by making `warning` orange, buying 31°/33°, at the cost of moving it nearer `blocker` red. No arrangement of a gold accent clears both generously. The accent is kept safe by never appearing on a badge, and severity by always carrying an icon and label.

**Typography.** Archivo (display), IBM Plex Sans (body/UI), IBM Plex Mono tabular (numerics). All open-licence, self-hosted.

**The signature device is the dimension line** — extension lines, arrowheads, the figure on the line. Three scales, nowhere else.

---

## File Structure

| File | Responsibility |
|---|---|
| `packages/ui/src/tokens.ts` | Token values as data — the single source both CSS and tests read |
| `packages/ui/src/tokens.css` | **Generated**, never hand-edited. A test regenerates and compares byte-for-byte |
| `packages/ui/src/contrast.ts` | `contrastRatio`, `oklchHue`, and the `CONTRAST_CASES` table |
| `packages/ui/src/theme.tsx` | `ThemeProvider`, `useTheme`, the `data-theme` contract |
| `packages/ui/src/motion.ts` | Duration/easing tokens, `useReducedMotion`, `MotionProvider` |
| `packages/ui/src/primitives/*` | Button, Input, Select, Dialog, Tooltip, Table, Card on shadcn/ui |
| `packages/ui/src/severity/SeverityBadge.tsx` | Icon + colour + label |
| `packages/ui/src/numeric/*` | `Measurement`, `Wattage`, `Money` |
| `packages/ui/src/density.tsx` | `DensityProvider`, `useDensity` |
| `packages/ui/src/diagram/DimensionLine.tsx` | The primitive the three scales share |
| `packages/ui/src/diagram/ClearanceDiagram.tsx` | 2D to-scale clearance visual |
| `packages/ui/src/meter/WattageMeter.tsx` | Consumes `PowerEstimate` |
| `packages/ui/src/manifest.ts` | `PRIMITIVES` — exported manifest the gallery and its coverage test both read |
| `apps/web/` | Next.js app; `/gallery` route |
| `apps/web/e2e/` | Playwright specs for everything jsdom cannot see |

---

## Task 1: Scaffold, and make the gates able to see this plan's code

**Interfaces:** Produces the workspace packages and `packages/ui/src/index.ts` (empty). **Produces no `PRIMITIVES`** — that manifest is Task 7's alone. Two tasks producing one symbol violates AGENTS.md §6, and an empty manifest seeded here would let Task 7's "for each primitive" tests and Task 11's gallery-coverage test both pass over zero entries.

**This is the highest-risk task in the plan and the draft treated it as boilerplate.** Three separate gates would have passed while inspecting none of P5's source.

- [ ] **Step 1: Create the two workspace packages**

`pnpm-workspace.yaml` already declares `packages/*` and `apps/*`; `apps/` does not exist. Create:

| Path | Contents |
|---|---|
| `packages/ui/package.json` | `name: "@anvil/ui"`, `private: true`, `type: "module"`. **No dependencies yet** — they arrive in Step 4 |
| `packages/ui/tsconfig.json` | Extends the base; adds `"jsx": "react-jsx"` and the DOM libs in Step 3 |
| `apps/web/package.json` | `name: "@anvil/web"`, `private: true`, `type: "module"` |
| `apps/web/tsconfig.json` | Same shape as `packages/ui`'s |

The Next application goes at **`apps/web/src/app/`**, not the `apps/web/app/` default. Step 2 measures why.

**Also create `packages/ui/src/index.ts` here**, not at Step 7. A tsconfig whose `include` matches no files fails with **TS18003**, so `packages/ui` cannot be typechecked at all until one source file exists. Step 7 still owns the `exports` map and the rule that every later task adds to it.

**Do not create `apps/web/tsconfig.json` yet.** It would hit the same TS18003, because the Next application does not exist until Step 8. Step 8 creates it *and* appends `&& tsc -p apps/web/tsconfig.json` to the root `typecheck` script — and verifies it by re-running the `apps/web/src/app` probe and watching it error. Until then **nothing under `apps/web` is typechecked**, which is recorded in `apps/web/README.md` so it cannot be forgotten quietly.

> **This step was missing entirely** until it was noticed while executing the task. The rewrite replaced the draft's "add both packages to the workspace" with the probe work and never put the scaffolding back — so a task named "Scaffold" scaffolded nothing, and every later step operated on packages that did not exist.

- [ ] **Step 2: Write the probes and watch them fail — before touching any config**

The draft had this backwards: it fixed the harness first and added the sentinel afterwards, which is implementation before test and violates AGENTS.md §2. The probes *are* this task's failing test.

Add all five, run both commands, record the output:

| Probe | Location | Expected |
|---|---|---|
| `export const p: number = "no";` | `packages/ui/src/probe.tsx` | `pnpm typecheck` reports **nothing** — the file is not compiled |
| `export const p = document.title;` | `packages/ui/src/probe-dom.ts` | `error TS2584: Cannot find name 'document'` |
| `expect(1).toBe(2)` | `packages/ui/src/probe.test.tsx` | `pnpm test` reports the **same** counts as before — never collected |
| `export const p: number = "no";` | `apps/web/app/probe-app.ts` — the **Next default** location | `pnpm typecheck` reports **nothing**. This is why the app is housed under `src/app/` instead |
| `export const p: number = "no";` | `apps/web/src/app/probe-app.ts` | `error TS2322` — this path **is** already covered, and the probe exists to prove the chosen layout works |

> **Run all five, 2026-08-03, before any config edit — recorded output:**
>
> ```
> apps/web/src/app/probe-app.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
> packages/ui/src/probe-dom.ts(1,25): error TS2584: Cannot find name 'document'.
> ```
>
> `packages/ui/src/probe.tsx` and `apps/web/app/probe-app.ts` produced **no output at all**, and `pnpm test` reported `540 passed (29 files)` — unchanged, with `probe.test.tsx` asserting `1 === 2`.
>
> An earlier revision of this table expected the `src/app` probe to report nothing. **That was wrong**, and only running it showed why: `apps/*/src/**` already covers `apps/web/src/app/`, so the defect lives at the Next *default* path, not at the corrected one. The probe was testing the right idea at the wrong location — which is exactly the class of error this plan exists to catch, found in the plan by the plan's own first step.

- [ ] **Step 3: Fix the harness, rerun the same probes, watch them turn red**

Each probe must now produce its real error. Only then delete them.

| File | Defect | Correction |
|---|---|---|
| `tsconfig.json` | `include` is `["packages/*/src/**/*.ts", "apps/*/src/**/*.ts", "*.config.ts"]` | Cover `.tsx`, **and cover the app tree that actually exists**. `apps/*/src/**` does not match `apps/web/app/` — a Next App Router project conventionally lives at `app/`, so the entire web application would go unchecked. This plan puts it under `apps/web/src/app/` so one glob covers it; if you choose `apps/web/app/` instead, the glob must change to match |
| `vitest.config.ts` | `include` is `["packages/**/src/**/*.test.ts", "apps/**/src/**/*.test.ts"]` | Same two defects. Use `**/*.test.{ts,tsx}` and a path that covers wherever the app's tests actually live. Every Testing Library test in Tasks 3–11 is otherwise invisible while the suite reports green |
| `tsconfig.base.json` | No `jsx` option; `"lib": ["ES2023"]`; `"types": ["node"]` | **Do not add `DOM` to the base config.** It is shared with `packages/engine` and `packages/schema`, and the engine is a pure, browser-shippable package whose purity guard bans nondeterministic globals but *not* `document`, `window` or `localStorage`. Widening the base lib would let engine code reach the DOM with no typecheck error and no guard to catch it. Use a per-project config: `packages/ui` and `apps/web` get `"jsx": "react-jsx"` and `"DOM"`/`"DOM.Iterable"`; engine and schema keep the narrower environment |
| `vitest.config.ts` | No `environment` | `jsdom` (or `happy-dom`) for `packages/ui` and `apps/web`, `node` elsewhere. Testing Library cannot render otherwise. **This one belongs in Step 4, not here** — naming an environment Vitest cannot resolve fails the whole suite, and `jsdom` is not installed until then |

> **Executed 2026-08-04. Recorded output after the fix:**
>
> ```
> packages/ui/src/probe.tsx(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
> apps/web/src/app/probe-app.ts(1,14): error TS2322: Type 'string' is not assignable to type 'number'.
> ❯ packages/ui/src/probe.test.tsx (1 test | 1 failed)
> Test Files  1 failed | 29 passed (30)
>      Tests  1 failed | 540 passed (541)
> ```
>
> All four real defects now report. `probe-dom.ts` stopped erroring, which is the DOM lib arriving in `packages/ui` only. `apps/web/app/probe-app.ts` still reports nothing — correct, and the reason the app is housed under `src/app/`.
>
> **The engine boundary was verified by deliberate violation:** `document.title` added to `packages/engine/src` still fails with TS2584 while `packages/ui` compiles it. The split works; a shared-config fix would have silently removed that.
>
> Note the typecheck chain **short-circuits on `&&`** — a failure in `packages/ui` means `apps/web` never runs. Verify each project individually when reading probe output, or a later project's silence will look like a pass.

> **The DOM-lib defect is the subtle one.** The obvious fix — one line in the base config — silently removes the boundary that makes `packages/engine` safe to ship to the browser and to reason about as pure. Adding a DOM global to a shared config is exactly the kind of change that looks like configuration and behaves like an architectural decision.

> The same three probes were run against `packages/engine/src` before this plan was corrected, with identical results — the blindness is repo-wide, not a property of the new packages.

- [ ] **Step 4: Install and pin exact versions**

**Installed 2026-08-04, exact pins, no ranges:**

| Package | Version | Where |
|---|---|---|
| `next` | **16.3.0** | `apps/web` |
| `react`, `react-dom` | 19.2.8 | `apps/web` deps; `packages/ui` dev + **peer** `^19.0.0` |
| `@types/react` / `@types/react-dom` | 19.2.18 / 19.2.4 | both |
| `tailwindcss`, `@tailwindcss/postcss` | 4.3.3 | `apps/web` |
| `@testing-library/react` | 16.3.2 | root |
| `@testing-library/user-event` | 14.6.3 | root |
| `jsdom` | 30.0.1 | root |
| `@playwright/test` | 1.62.1 | root |
| `@axe-core/playwright` | 4.12.1 | root |

> **Next is 16, not 15.** The plan specified 15 and `next@latest` resolved to **16.3.0** — confirming the warning that an unpinned scaffold in 2026 would not produce 15. Both majors declare the identical React peer range (`^18.2.0 || ^19.0.0`) and the repo's Node ≥22 satisfies both, so the choice was open rather than forced. 16 was taken deliberately: this is greenfield with nothing to migrate, and starting a major behind buys only a future upgrade. The cost is that shadcn's Tailwind 4 integration guidance targets 15, so **Task 8 should expect friction there and record whatever it finds.**

React is a **peer** dependency of `packages/ui`, not a bundled one — two copies of React in one tree breaks hooks, and the app supplies it.

TypeScript is left at the root's `^5.7.2` resolving to 5.9.3; pinning it is a repo-wide change and does not belong in P5.

- [ ] **Step 5: Leave a permanent collection regression test**

Deleting all five probes leaves nothing proving the harness *stays* fixed — a later config edit could silently re-narrow the globs and every suite would go quiet again. Keep one **passing** `.test.tsx` that renders a trivial component and asserts on the rendered DOM. It fails loudly if TSX collection or the jsdom environment ever regresses, and unlike the probes it belongs in the tree permanently.

> It comes after Step 4 because it renders: it needs React, Testing Library and the jsdom environment, none of which exist until the install.

> **Executed 2026-08-04.** `packages/ui/src/tsx-collection.test.tsx` asserts all three failure modes at once — collection, JSX compilation, and a DOM to render into. Watched failing first with the environment unset:
>
> ```
> ReferenceError: document is not defined
>  ❯ Proxy.render node_modules/@testing-library/react/dist/pure.js:256:5
> ```
>
> That is the correct red: the file *was* collected and the JSX *did* compile, so only the environment was missing. After adding `environmentMatchGlobs`, green — and the suite went from 540/29 to **541/30**.
>
> **`packages/engine` was confirmed to stay on `node`**: a temporary test asserting `typeof document === "undefined"` there passed, so the jsdom environment did not leak into the package whose purity guarantees depend on not having one.

- [ ] **Step 6: Write the server-import guard**

`packages/ui/src/no-server-imports.test.ts`. Scan **non-test `.ts` and `.tsx`** recursively. Reject `@anvil/db`, `drizzle-orm`, `pg`, `server-only`, `next/*`, and every Node built-in with and without the `node:` prefix. Also assert none of those appear in `packages/ui/package.json` dependencies.

> A guard test. Per AGENTS.md §1 it has no red state — verify it with **separate** deliberate violations, one per branch, since a guard that catches only the case you tested is a guard for that case alone.
>
> **Verified 2026-08-04, six branches, each watched failing and reverted:**
>
> | Violation | Guard output |
> |---|---|
> | `import { sql } from "drizzle-orm"` | `expected [ 'violation.tsx imports drizzle-orm' ] to deeply equal []` |
> | `import { headers } from "next/headers"` | `+ "violation.tsx imports next/headers"` |
> | `import { readFileSync } from "fs"` | `expected [ 'violation.tsx imports fs' ] to deeply equal []` |
> | `import { readFileSync } from "node:fs"` | `expected [ 'violation.tsx imports node:fs' ] to deeply equal []` |
> | `pg` added to `dependencies` | `expected [ 'pg' ] to deeply equal []` |
> | source directory emptied | `expected 0 to be greater than 0` |
>
> The bare-vs-prefixed pair matters: `fs` and `node:fs` are different specifiers and a guard checking one form silently permits the other. The last row is the anti-vacuous branch — without it the suite passes most confidently when it is checking nothing, because an empty scan is a clean scan.
>
> **The guard must declare `@vitest-environment node`.** Under the package-wide jsdom environment `import.meta.url` is an http URL, not a file one, and `fileURLToPath` rejects it with *"The URL must be of scheme file"* — a collection error, reported as `no tests`, which reads like a pass at a glance.
>
> **The draft's "expected: FAIL until `tokens.ts` lands" was not satisfiable**: `tokens.ts` is Task 2's output, and AGENTS.md §2 forbids committing with a failing test, so Task 1 could never have completed.

- [ ] **Step 7: Create the package's public entry point**

`packages/ui/src/index.ts` plus the `exports` map in `packages/ui/package.json`, mirroring how `@anvil/engine` publishes its two entry points. **The draft never created one.** Every later task's tests import from relative paths inside `src`, so they would all pass while P6 and P7 could not import a single symbol — and Task 12's bundle budget would measure an empty entry and report a comfortably small number.

Each later task adds its exports here **and** to `docs/interfaces.md` in the same commit (AGENTS.md §6).

- [ ] **Step 8: shadcn and fonts**

Create `components.json`, the Next App Router scaffold under `apps/web/src/app/`, `next.config.ts` with `transpilePackages: ["@anvil/ui"]`, and `postcss.config.mjs` for Tailwind 4. **Recreate `apps/web/tsconfig.json` and append it to the root `typecheck` script** — verified by putting a type error under `apps/web/src/app/` and watching the chain report it.

Fonts go in `apps/web/src/app/fonts/` and are wired in `fonts.ts` via `next/font/local`, applied in `layout.tsx`. `packages/ui` consumes only the CSS variables and never imports `next/*`.

> **Executed 2026-08-04.** Four latin WOFF2 subsets, 110,236 bytes total: Archivo variable (34.9KB), IBM Plex Sans variable (45.7KB), IBM Plex Mono 400 and 500 (14.7KB each). Google publishes 31 subsets across these families; only latin ships, because v1 is English and PRD §16.5 wants i18n *possible*, not paid for now.
>
> `next build` emits all four to `/_next/static/media/` and **no reference to `fonts.gstatic.com` or `fonts.googleapis.com` survives anywhere in the build output** — grepped, not assumed. That is PRD §16.4's CSP requirement satisfied at the only point where it can be checked.
>
> **Next 16 gave no trouble.** The concern that shadcn's Tailwind 4 guidance targets Next 15 did not materialise here; `next build` succeeded first time with Tailwind 4.3.3 and a transpiled workspace package. It may still bite when Task 7 generates actual shadcn components.
>
> `next-env.d.ts` is **gitignored**, matching Next's own template. It is generated on build and `import`s `./.next/types/…`, which is itself ignored — committing it would put a generated file pointing at build output into the tree. Typecheck passes with or without it, verified both ways.

- [ ] **Step 9: Register every command in AGENTS.md §1**

**Register only commands that work.** Added here, each verified running: `pnpm --filter @anvil/web dev`, `pnpm --filter @anvil/web build`, `pnpm --filter @anvil/web start`, `pnpm vitest run packages/ui/src`.

`pnpm --filter @anvil/ui generate:tokens` belongs to **Task 2** and `pnpm --filter @anvil/web e2e` to **Task 12**, registered in the commits that create them. Listing a command before its script exists puts a broken instruction in the contract, which is worse than a late one.

AGENTS.md §1 also gains two notes this task earned: that `pnpm typecheck` now runs three projects and short-circuits on `&&`, and that the full gate does **not** cover the browser suite — so "full gate green" must not be read as covering axe, focus contrast or font requests. The draft's *"and whatever the gallery route needs"* is not an exact command and AGENTS.md §1 forbids it.

- [ ] **Step 10:** Run `pnpm lint && pnpm typecheck && pnpm test`. Commit.

---

## Task 2: Tokens as data, and the contrast gate

**Interfaces:** Produces `TOKENS`, `type ThemeName = "light" | "dark"`, `contrastRatio(a: string, b: string): number`, `oklchHue(hex: string): number`, `CONTRAST_CASES`

**This task is what makes the palette trustworthy.** Everything after it inherits whatever this gets right or wrong.

- [ ] **Step 1: Write the failing test** — `packages/ui/src/tokens.test.ts`

- `TOKENS` matches PRD §15.2 exactly, both themes — every neutral, the accent, and all ten severity values
- `CONTRAST_CASES` is an explicit `{ foreground, background, minimum, usage }[]`, and **every entry passes**
- the table **covers every role**: primary text, secondary text, accent-as-text, focus indicator, and each of the five severities — asserted, so a role cannot be silently omitted
- `silkscreen` and `etch` ≥ **4.5** against both `substrate` and `board`, both themes
- every severity ≥ **4.5** against both surfaces in its own theme — **not 3.0.** PRD §15.2 requires 4.5:1 for every semantic colour; the draft asserted 3.0, which is the plan lowering a binding threshold
- `pad` ≥ **4.5** against both surfaces (it is a link colour, and links are text); the 3:1 minimum applies separately to non-text focus indicators
- **`pad` is ≥25° from every severity colour in OKLCH hue**, both themes — a named metric with a numeric threshold, not "minimum hue distance." The current palette passes at 31°/33°; a conventional amber fails at 11°, which is what forced `warning` to orange

- [ ] **Step 2: Run it. Watch it fail.** Expected: `Failed to resolve import "./tokens"`.

- [ ] **Step 3: Implement `tokens.ts` and the `tokens.css` generator**

Tokens are **data first, CSS second**. `tokens.css` is generated by `pnpm --filter @anvil/ui generate:tokens` — registered in AGENTS.md §1 in this task's commit — and never hand-edited.

- [ ] **Step 4: Write the drift guard**

A test regenerates the CSS in memory and compares it byte-for-byte with the committed `tokens.css`. Without it, "drift is impossible" is false — a checked-in stylesheet can be hand-edited while tests reading only `TOKENS` stay green. Guard test: verify by changing one generated variable on purpose and watching it fail.

- [ ] **Step 5: The raw-hex rule, stated so it can pass**

Assert **no author-written colour literals outside `tokens.ts`**, explicitly exempting the generated `tokens.css`. The draft's "no raw hex anywhere outside `tokens.ts`" was already false when written — `tokens.css` is hex by definition.

- [ ] **Step 6: If a contrast assertion fails, change the colour, not the threshold.** Recorded because it is the obvious wrong move under pressure — and because the draft's own palette failed this test.

- [ ] **Step 7:** Full gate. Commit.

---

## Task 3: Theming, and the `data-theme` contract

**Interfaces:** Produces `ThemeProvider`, `useTheme(): { theme: ThemeName | "system"; resolved: ThemeName; setTheme(t: ThemeName | "system"): void }` — `theme` is the *selection* and must be able to report `"system"`, since that is the default; only `resolved` is narrowed to light or dark

- [ ] **Step 1: Write the failing test**

- default follows `prefers-color-scheme`
- an explicit choice stamps `data-theme` on the root and **overrides the media query in both directions** — a naive implementation only handles dark→light, so light-preferring users who choose dark get the media query back on reload
- the choice persists across reload
- Tailwind's dark variant is wired to `[data-theme="dark"]`, not the default `prefers-color-scheme` behaviour, or shadcn primitives will ignore the explicit choice

- [ ] **Step 2: The pre-hydration bootstrap must satisfy the CSP**

PRD §16.4 forbids `unsafe-inline`, and the conventional no-flash theme script is inline. Use a blocking **external same-origin** script in `<head>`, or a nonce/hash the production CSP accepts. **A unit test cannot prove absence of a first-paint flash** — that assertion belongs in Playwright, checking the first painted frame before hydration.

- [ ] **Steps 3–5:** Watch fail, implement, `pnpm lint && pnpm typecheck && pnpm test`, commit.

---

## Task 4: Motion utilities and the reduced-motion path

**Interfaces:** Produces `DURATION`, `EASING`, `useReducedMotion()`, `MotionProvider`, `transition()`

- [ ] **Step 1: Enumerate PRD §15.3 — all of it**

The draft asserted *"every duration is within 160–220ms"*, which contradicts the spec it cites. PRD §15.3 mandates **120ms** filter FLIP, **180ms** panel, **220ms** slot entry, **300ms** digit roll, **400ms** blocker pulse and **~1.2s** guided reveal. 160–220ms applies to **ordinary state changes only**. Every interaction in §15.3 gets an entry with its exact duration, curve and reduced-motion behaviour.

- [ ] **Step 2: Write the failing test**

- `DURATION` and `EASING` have an **exact key set with exact values** — `Object.values(DURATION).every(inRange)` passes for `{}` and asserts nothing
- `transition()` returns a **non-empty** result for known inputs, and emits no property on the layout-triggering deny list
- under `prefers-reduced-motion: reduce`, transitions are **removed, not shortened**
- **the reduced branch still changes state.** Mount a stateful harness and assert it opens in both motion modes. This is the failure that matters: a component that never opens for reduced-motion users
- the guided reveal reduces to a **single fade**, not to nothing — PRD §15.3 says so explicitly, and it is the one exception to "remove the transition"

- [ ] **Step 3:** `MotionProvider` carries a test and gallery override, since Task 11's toggle cannot work off the media query alone.

- [ ] **Steps 4–6:** Watch fail, implement, full gate, commit.

---

## Task 5: The severity system

**Interfaces:** Consumes `Severity`, `Finding["downgradedFrom"]` from `@anvil/engine`. Produces `SEVERITY_META`, `SeverityBadge(props: { severity: Severity; downgradedFrom?: Severity }): ReactElement`

- [ ] **Step 1: Write the failing test**

- `SEVERITY_META` is declared `satisfies Record<Severity, SeverityMeta>` and tests render from `Object.entries(SEVERITY_META)`. **A runtime test cannot be "driven off the type"** — `Severity` is erased at runtime, so a hand-written array silently fails to gain a fifth member. `satisfies` is what makes an added severity a compile error. Verify the guard by deleting one key, running `pnpm typecheck`, observing the error, and restoring it
- `success` is **not** a severity. PRD §15.2 lists five semantic colours; `Severity` has four members. `SEVERITY_META` covers the four
- each carries an icon **and** a text label, not colour alone (PRD §16.2)
- `downgradedFrom` renders a distinct affordance with **exact accessible copy**, asserted by string — a finding that *was* a blocker must not look identical to one that never was
- axe reports no violations

> **This closes a gap the experience document flagged.** `docs/experience.md` §16 open question 8 notes that a silently-downgraded blocker is a user-visible behaviour with no designed surface. This is that surface.

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 6: Numeric components

**Interfaces:** Produces `NumericMeasurement`, `Wattage`, `Money`

> **Renamed from `Measurement` to resolve a collision.** `@anvil/engine` exports a `Measurement` type. P2 also exports `ClearanceMeasurement`, so Task 10 imports that by name — but two `Measurement`s across two packages is the integration risk AGENTS.md §6 calls a defect, and the fix belongs in the name rather than in a call-site alias every consumer has to remember.

- [ ] **Step 1: Write the failing test**

- tabular figures applied — assert the computed `font-variant-numeric`
- units render from the field's declared unit, never hardcoded at the call site — `Measurement` accepts the unit as a prop sourced from schema metadata
- `Money` takes **integer cents and a currency code**. TypeScript's `number` cannot exclude floats, so it must **reject non-integer cents at runtime** or take a branded `Cents`. A type annotation alone is not the invariant
- **column alignment is a Playwright assertion, not a jsdom one.** jsdom has no font metrics and reports every advance width as zero, so a jsdom test would pass against a proportional face

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 7: Primitives on shadcn/ui

**Interfaces:** Produces Button, Input, Select, Dialog, Tooltip, Table, Card, and `PRIMITIVES` — **owned solely by this task**; the exported manifest Task 11's gallery and its coverage test both read

- [ ] **Step 1: Write the failing test**

Assert `PRIMITIVES` has **exactly** the seven expected keys and that each resolves to a real component — otherwise "for each primitive" iterates an empty or partial manifest and passes vacuously.

Then per primitive, assert the behaviour that primitive actually owes, not a generic smoke test. "Keyboard operable" is satisfied by seven plain buttons:

| Primitive | Asserted |
|---|---|
| Button | Activates on Enter and Space; disabled state is not activatable |
| Input | Has an associated label; describedby wires the error text |
| Select | Opens on Enter/Space, arrows move selection, Escape closes and restores focus |
| Dialog | Traps focus, closes on Escape, restores focus to the trigger |
| Tooltip | Appears on keyboard focus, not hover alone |
| Table | Real `<table>` semantics with scoped headers (PRD §16.2) |
| Card | Renders its heading at the right level for the surrounding outline |

- [ ] **Step 2:** Map Anvil tokens through Tailwind 4's `@theme inline`, and assert generated shadcn components use those variables and **not** shadcn's default palette. The draft never created this wiring, and shadcn's Tailwind 4 integration does not work without it.

- [ ] **Step 3:** Focus-indicator contrast at 3:1 against adjacent colours is a **Playwright** assertion — it depends on rendered adjacency, which jsdom does not compute.

- [ ] **Step 4:** Full gate. Commit.

---

## Task 8: Density modes

*(Was Task 11. Moved earlier because the gallery renders both density modes and cannot be built before them.)*

**Interfaces:** Produces `DensityProvider`, `useDensity()`

- [ ] Two modes per PRD §15.2. Assert spacing tokens change and **font size does not** — density is spacing, not shrinking text below legibility.
- [ ] **Persistence, which the draft omitted.** PRD §15.2 says density is persisted per user. Test the default, an explicit choice, and survival across reload, behind a storage adapter boundary so P10 can swap in the account-backed one.
- [ ] Full six-step cycle: failing test, watched red, minimal implementation, watched green, full gate, one commit.

---

## Task 9: `DimensionLine` — the signature primitive

**Interfaces:** Produces `DimensionLine`

- [ ] **Step 1: Write the failing test**

- renders to scale — assert rendered length is proportional to the value across three different inputs
- an overrun renders in `blocker` red **and** is labelled, never colour alone
- figures use tabular mono
- the SVG carries an accessible text alternative stating both measurements and the difference — a diagram a screen reader cannot convey is decoration

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 10: `ClearanceDiagram` and `WattageMeter`

**Interfaces:** Consumes `Finding["measurement"]`, `PowerEstimate`, `estimateTransientPeakW` from `@anvil/engine`. Produces `ClearanceDiagram(props: { measurement: ClearanceMeasurement })` — importing the engine's `ClearanceMeasurement` directly, since P2 now exports it — and `WattageMeter(props: { estimate: PowerEstimate; capacityW: number; transientPeakW: number | null })`

- [ ] **Step 1: Write the failing tests**

`ClearanceDiagram`:
- consumes `Finding.measurement` — the operands the predicate compared, passed in. It must **not** parse `detail` prose and must **not** re-read part specs. This is the property that makes it unable to disagree with the verdict, and it is the entire argument against a 3D model library
- a 5mm overrun is legibly visible, not sub-pixel — **Playwright**, since jsdom computes no geometry

`WattageMeter`:
- renders `PowerEstimate.breakdown` and the segments sum to `loadW` — P2 pinned that invariant by test specifically so this could rely on it
- shows draw **against the selected PSU's capacity**, with the headroom band shaded. `capacityW` is a prop from the selected PSU; it is not on `PowerEstimate`. PCPartPicker shows a bare wattage number, and the figure a user needs is the comparison
- the transient spike comes from `estimateTransientPeakW(build)`, whose return type is `number | null`. The prop is therefore `number | null`, **not** an optional `number` — passing the helper's result straight through would not typecheck. The caller computes it, which keeps this component presentation-only and leaves P7 owning the `Build`
- **Neither `PSU_TRANSIENT_RISK` nor `POWER_RULES` is importable from `@anvil/engine`.** `PSU_TRANSIENT_RISK` is a module-private `const`; `rules/index.ts` imports `POWER_RULES` but exports only `ALL_RULES`, and the package root re-exports that file — so no rule array is reachable from outside. An earlier revision of this plan said "only `POWER_RULES` is exported", which was wrong. Match evaluated findings on `ruleId`

- [ ] **Steps 2–4:** Watch fail, implement, full gate, commit.

---

## Task 11: The gallery route

*(Was Task 8. Moved after Tasks 9 and 10, whose components it renders, and after Task 8's density modes.)*

**Interfaces:** Produces `/gallery` in `apps/web`

The design system is not reviewable as a test suite. This is the route where a human looks at it.

- [ ] Every primitive, every severity, both themes, both density modes, and a reduced-motion toggle driven by `MotionProvider`.
- [ ] **Coverage is asserted, not asserted-by-eye.** A test reads `PRIMITIVES` and fails if any entry has no gallery entry. "Every primitive documented" is otherwise a checkbox nobody can falsify.
- [ ] A contrast readout per `CONTRAST_CASES` entry, rendered from the same `contrastRatio` the test uses — so the gallery cannot claim a ratio the test would fail.
- [ ] Full six-step cycle and one commit.

---

## Task 12: Accessibility and performance gates

- [ ] axe over `/gallery` via `@axe-core/playwright`, zero violations. **jsdom axe is not sufficient** — colour-contrast and other layout-dependent checks are skipped there, so a jsdom run would report clean while proving nothing about the thing this plan spent Task 2 on.
- [ ] Keyboard-only traversal of every primitive, in a real browser.
- [ ] Reduced-motion verified by emulating the media feature, not by reading the code.
- [ ] No layout-triggering animation properties anywhere — scanning TS, TSX, authored CSS, keyframes and the generated production CSS.
- [ ] Zero external font requests, asserted from the Playwright network log.
- [ ] **`@anvil/ui` package bundle budget**, measured and asserted the way P2 measures its own.
- [ ] **The `/builder` route budget belongs to P7, not here.** PRD §16.1's 250KB figure is for the builder route, which P5 never creates. The gallery deliberately imports every component and is not a valid proxy for it. P7 measures the real route's client chunks after `next build`.
- [ ] **Every guard in this task needs a recorded red-state procedure** — the deliberate violation and its exact expected error. Per AGENTS.md §1 a guard is green on every commit it will ever see, so "watch it fail" is not satisfiable as written and adding it after the fact proves nothing.

- [ ] **Add the browser suite to `.github/workflows/ci.yml`, as a second job**

**Nothing above this line runs in CI otherwise, and that is the trap.** `.github/workflows/ci.yml` runs `pnpm lint`, `pnpm typecheck` and `pnpm test`. `pnpm test` is Vitest over `**/src/**/*.test.ts`; Playwright specs live in `apps/web/e2e/` and are not Vitest specs. So every assertion this plan moved into the browser — axe, focus contrast, the font network log, first-paint theme, sub-pixel SVG legibility, column alignment — would run **nowhere** on a pull request while CI reported green.

The job needs `pnpm exec playwright install --with-deps chromium`, a production `next build`, then `pnpm --filter @anvil/web e2e`. Keep it a separate job from `check`, so a browser flake is distinguishable from a unit failure.

> **This is a defect the plan's own rewrite introduced.** The first review found that CI ran neither of Task 12's gates; the rewrite then moved *more* work into the browser without giving that work anywhere to run. Recorded rather than quietly patched, because the lesson generalises: moving an assertion to a better tool is only half the change, and the half that gets forgotten is the one that makes it run.

- [ ] **`pnpm lint && pnpm typecheck && pnpm test` is no longer the whole gate for this package.** Say so in AGENTS.md §1 in the same commit: the browser suite is a separate command, and "full gate green" does not imply it ran.

- [ ] Full six-step cycle and one commit.

---

## Definition of Done

Each item names the test or command that proves it. An item that cannot be mechanically checked is one that gets ticked without being true.

- [ ] All 12 tasks committed, one commit each
- [ ] `pnpm lint && pnpm typecheck && pnpm test` green on a clean checkout
- [ ] The Task 1 sentinel was observed failing in **both** `pnpm typecheck` and `pnpm test` before deletion — proving the gates can see `.tsx` at all
- [ ] `TOKENS` matches PRD §15.2 exactly — `tokens.test.ts`
- [ ] Every `CONTRAST_CASES` entry passes, and the table covers every role — `tokens.test.ts`
- [ ] `tokens.css` matches its generator byte-for-byte — drift guard, verified by deliberate violation
- [ ] Severity never conveyed by colour alone, all four rendered from `SEVERITY_META` — `severity.test.tsx`
- [ ] `downgradedFrom` renders its designed surface with the exact accessible copy asserted
- [ ] Reduced motion removes transitions **and** the state change still occurs — stateful harness test
- [ ] Zero layout-triggering animation properties across TS, TSX, authored CSS, keyframes and generated CSS
- [ ] `packages/ui` imports nothing server-only — guard verified by deliberate violation
- [ ] Zero external font requests — Playwright network assertion
- [ ] axe over `/gallery` reports zero violations — `@axe-core/playwright`
- [ ] **The browser suite runs in CI** — a second job in `.github/workflows/ci.yml`, observed passing on a pull request. Every Playwright assertion in this plan is worthless if nothing runs it
- [ ] Gallery covers every entry in `PRIMITIVES` — coverage test
- [ ] `@anvil/ui` bundle measured against its stated budget
- [ ] No `any` in any exported signature
- [ ] Every correction this plan's execution discovered written back into this file

---

## Review corrections, 2026-08-03

The draft was reviewed before Task 1, as it instructed. Roughly forty defects; the ones that changed the plan's shape:

**Would have produced green gates that inspected nothing** — `tsconfig.json` and `vitest.config.ts` matched `.ts` only, so no `.tsx` source or test would have been typechecked or run; `tsconfig.base.json` had no `jsx` option and no `DOM` lib. Now Task 1 Steps 1 and 3, with a sentinel that must be watched failing.

**Task 1 could not have completed** — its guard test was specified to fail until Task 2's `tokens.ts` existed, while AGENTS.md §2 forbids committing with a failing test.

**The plan lowered a binding threshold** — Task 2 asserted severity contrast at 3.0 where PRD §15.2 requires 4.5. Three lines below the rule "change the colour, not the threshold."

**The proposed palette failed its own test** — dark `etch` at 4.09:1 and 3.74:1. Fixed in PRD §15.2.

**Severity could not be theme-shared** — the luminance ranges do not overlap.

**"Full token matrix at 4.5:1" was unsatisfiable** — adjacent surfaces are 1.09:1 by design.

**The motion allow-list contradicted PRD §15.3** — which requires colour crossfades, and durations from 120ms to 1.2s.

**Task 8 depended on Tasks 9–11** — gallery and density swapped.

**Task 12 measured a route P5 never creates** — the `/builder` budget moved to P7.

**Three prerequisites were outside P5's ownership** — PRD §15.2 values, `Finding.measurement` and `estimateTransientPeakW`, and the `Facet` registry row.

**Tasks 8, 11 and 12 had no TDD cycle or commit step**, and fonts, `components.json` and Tailwind 4 `@theme inline` wiring had a DoD line but no owning task.

### Second review, same day — 35 further findings

The rewrite was itself reviewed. It had introduced defects of the same class it fixed:

- **The App Router tree was outside both gates.** Correcting `include` to cover `.tsx` was half the fix; `apps/*/src/**` never matched `apps/web/app/`, so the entire Next application would have gone unchecked and untested. The app now lives under `apps/web/src/app/`.
- **`DOM` was to be added to `tsconfig.base.json`** — shared with `packages/engine`, whose purity guard bans nondeterministic globals but not `document` or `localStorage`. One line of "configuration" would have removed the boundary that makes the engine safe to ship and reason about. Per-project configs instead.
- **Task 1 fixed the harness before writing the sentinel** — implementation before test, which is the one ordering AGENTS.md §2 does not permit. The probes come first now, and one converts into a permanent collection regression test rather than being deleted.
- **The plan overrode the PRD.** PRD §15.3 said "all motion is transform/opacity only" while mandating a colour crossfade. The rewrite resolved that inside the plan; the correct move was to amend the PRD, which now carries the deny list. The plan cites it.
- **`PRIMITIVES` was produced by two tasks**, and an empty manifest seeded in Task 1 would have let Task 7's per-primitive tests and Task 11's coverage test both pass over zero entries.
- **`packages/ui` had no public entry point.** Every test imports relative paths inside `src`, so all of them would pass while P6 and P7 could import nothing — and Task 12's bundle budget would have measured an empty module.
- **Two prerequisites were wrong.** The `Facet` row never gated P5 at all; the engine measurement change gates Task 10 only, not Task 9.
- **"Only `POWER_RULES` is exported" was false** — `rules/index.ts` exports only `ALL_RULES`, so no rule array is reachable from the package root.
- **Four neutrals, not five**, and `success` is not a `Severity`. Both errors had also reached the PRD.

**Found in the rewrite itself, after it was committed:** the rewrite moved axe, focus contrast, the font network log, first-paint theme and SVG legibility into Playwright — and Playwright specs run in neither `pnpm test` nor CI. The corrected plan's most important accessibility assertions would have executed nowhere while the gate reported green. Task 12 now adds a browser job to `.github/workflows/ci.yml`, and the DoD requires it observed passing. Moving an assertion to a better tool is only half the change.

---

## Notes for P6 and P7

- `ClearanceDiagram` is the primitive; **the elevation view is not built here.** It composes multiple clearances and depends on `solveLayout` from P2 Task 10. `docs/experience.md` §16 open question 5b assigns it to P7 with P5 owning the primitive.
- `WattageMeter` consumes `PowerEstimate` plus a `capacityW` prop. If P7 needs a different shape, that is a change to P2's contract and belongs there — not a second meter.
- The aggregate verdict surface (`docs/experience.md` §16 open question 5a) is **not in this plan.** It needs a PRD §9.3 amendment first. Flagged so it is not silently dropped.
- **`docs/interfaces.md` must be updated in the same commit as every task that exports a symbol** (AGENTS.md §6). P5 produces roughly 25 exports; the registry currently carries four rows for `@anvil/ui`. No draft task mentioned this.
