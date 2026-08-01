# PC-Parts *(working name: Anvil)*

An AI-native PC part picker and compatibility engine.

Describe what you want — *"Tarkov at 1440p high, under $1500, quiet"* — and get a real, purchasable, fully-validated build back, then refine it in a live builder that explains every tradeoff as you make it.

**Status:** planning. No implementation code yet.

---

## The idea in one paragraph

Existing part pickers validate what you already chose; they don't help you choose. They also under-check *physical* compatibility — cooler-versus-memory height, radiator thickness, M.2 lane muxing, connector counts — which is exactly the class of mistake that gets parts returned. This project attacks three things the incumbent can't easily retrofit: a novice-first guided flow, a genuinely deep compatibility engine, and an interface built with actual craft.

## Documents

| Document | What it covers |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Full product requirements — 24 sections, MVP definition, architecture, risk register, full compatibility rule catalog |
| [`docs/superpowers/plans/00-plan-index.md`](docs/superpowers/plans/00-plan-index.md) | Decomposition into 11 implementation plans, dependency graph, sequencing |
| [`docs/superpowers/plans/2026-08-01-01-foundations-and-spec-schema.md`](docs/superpowers/plans/2026-08-01-01-foundations-and-spec-schema.md) | P1 — monorepo and the spec-schema single source of truth |
| [`docs/superpowers/plans/2026-08-01-02-compatibility-engine.md`](docs/superpowers/plans/2026-08-01-02-compatibility-engine.md) | P2 — the compatibility engine (Tasks 1–6 written) |

## Planned architecture

```
apps/
  web/        Next.js 15 · App Router · Vercel
  worker/     Ingestion, scheduling, price sources · Railway
packages/
  schema/     Spec definitions → DB, types, validators, filter facets
  engine/     Compatibility rules · pure, zero-dep, isomorphic
  solver/     Deterministic build solver · no LLM
  sources/    Price source adapters (api | feed | scraper)
  ui/         Design system
  db/         Drizzle schema and migrations
```

## Two decisions that shape everything

**The LLM never picks parts.** Natural language becomes a structured `BuildIntent`, a deterministic solver selects real parts from the catalog under compatibility constraints, and the LLM explains the result. Hallucinated parts and prices are structurally impossible rather than prompt-mitigated.

**Confidence gates severity.** Every spec field carries provenance. A field that was machine-extracted but never human-verified can raise a warning, never a blocker. A false blocker destroys trust in every other verdict the engine gives.

## Disclaimer

Compatibility results are guidance. Verify critical clearances against manufacturer specifications before purchasing.
