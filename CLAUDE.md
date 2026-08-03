# Project Instructions

The engineering contract for this repository is in **[`AGENTS.md`](AGENTS.md)**. It is binding — read it before doing anything in this repo.

@AGENTS.md

It covers, in order:

1. **Exact test commands** — never write "run the tests"
2. **TDD is not optional** — write the failing test, *watch it fail*, then implement
3. **The LLM never selects parts and never states prices** — the central architectural invariant
4. **Confidence-gating invariants** — a false blocker is worse than a missed warning
5. **Commit and branch conventions** — one commit per plan task, no hook bypasses
6. **Interface ownership** — registry at [`docs/interfaces.md`](docs/interfaces.md)
7. **Required verification before claiming completion** — evidence before assertions

If `AGENTS.md` and a plan document disagree, `AGENTS.md` wins and the plan has a bug. Report it rather than routing around it.

## Where things are

| Path | Contents |
|---|---|
| [`docs/PRD.md`](docs/PRD.md) | Product requirements |
| [`docs/experience.md`](docs/experience.md) | Site map, screen-by-screen UX spec, competitive teardown, and the end-to-end data flow. Derived from the PRD — where they disagree, the PRD wins |
| [`docs/plans/index.md`](docs/plans/index.md) | Plan decomposition, dependency graph, sequencing |
| [`docs/plans/NN-*.md`](docs/plans/) | Implementation plans, numbered in dependency order |
| [`docs/interfaces.md`](docs/interfaces.md) | Which plan and task owns each exported symbol |

Plans go in `docs/plans/` with numeric prefixes — **not** the superpowers default of `docs/superpowers/plans/YYYY-MM-DD-*.md`, and not dated filenames.

Keep the repository flat. Root holds only `README.md`, `AGENTS.md`, `CLAUDE.md`, `.gitignore`, `.gitattributes`, and workspace config.
