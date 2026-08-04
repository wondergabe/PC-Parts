# Engineering Contract

**This file is binding for every agent and human working in this repository.** Codex reads it automatically; Claude Code reads it via `CLAUDE.md`. It overrides any habit, default, or convenience.

If a plan document and this file disagree, **this file wins** — and the disagreement is a bug in the plan. Report it, don't route around it.

---

## 1. Exact test commands

Never write "run the tests." Use these verbatim.

| Purpose | Command |
|---|---|
| Full suite | `pnpm test` |
| Watch mode | `pnpm test:watch` |
| One file | `pnpm vitest run packages/engine/src/rules/platform.test.ts` |
| One test by name | `pnpm vitest run packages/engine/src -t "fires"` |
| One package | `pnpm vitest run packages/engine/src` |
| Typecheck | `pnpm typecheck` |
| Lint | `pnpm lint` |
| Lint with fixes | `pnpm lint:fix` |
| Generate migration | `pnpm --filter @anvil/db generate` |
| UI package only | `pnpm vitest run packages/ui/src` |
| Web app, dev server | `pnpm --filter @anvil/web dev` |
| Web app, production build | `pnpm --filter @anvil/web build` |
| Web app, serve the build | `pnpm --filter @anvil/web start` |
| **Full gate — run before every commit** | `pnpm lint && pnpm typecheck && pnpm test` |

**`pnpm typecheck` runs three projects, not one:** the root, `packages/ui` and `apps/web`. They are separate because `packages/ui` and `apps/web` need `jsx` and the DOM libs while `packages/engine` must not have them — the engine is pure and browser-shippable, and its purity guard bans nondeterministic globals but not `document` or `localStorage`. The chain is `&&`, so **a failure in an earlier project means later ones never run**; when reading probe output, run the project you care about directly.

**The full gate does not cover the browser suite.** P5 moves the assertions jsdom cannot make — axe, focus-indicator contrast, font network requests, first-paint theme, sub-pixel SVG geometry — into Playwright, and Playwright specs are not Vitest specs. `pnpm --filter @anvil/web e2e` and its CI job are added by P5 Task 12; until then, "full gate green" says nothing about any of them. Do not read it as if it does.

Rules:

- **Always state the expected outcome before running.** "Expected: FAIL with `Failed to resolve import`." Then run it and compare. A test that fails for the wrong reason is not a red test — it's a broken test.
- **`pnpm test` does not validate type-level assertions.** Vitest strips types and runs the JavaScript, so a file full of wrong `expectTypeOf` assertions reports a clean pass. Only `pnpm typecheck` enforces them. Never treat a green `pnpm test` as evidence that a type contract holds — verified on 2026-08-02, where a deliberately broken `expectTypeOf` still showed "12 passed".
- **A type-level test you have not watched fail is not a test.** Type assertions are silently satisfiable in ways runtime assertions are not. Break the implementation, confirm `pnpm typecheck` reports an error, then restore.
- **Never report a command's result you did not run.** Paste real output.
- Vitest `-t` matches test *names*, not files. Use it to isolate; never rely on it to prove a suite passes.
- If a command is not in this table and you need it, add it here in the same commit.
- **A test you cannot watch fail is not a test.** A *guard* test asserts a
  constraint rather than a behaviour, so it has no red state — it is green on
  every commit it will ever see, including the one that breaks what it guards.
  Verify one by **violating the constraint on purpose and watching it bite**,
  then reverting. This applies to purity guards, bundle budgets, schema
  conformance and `reads` audits. Where a plan says "run it to verify it fails"
  for a guard test, the instruction is not satisfiable as written; do this
  instead and record why.

---

## 2. TDD is not optional

Every behavioural change follows this cycle. No step may be skipped, reordered, or batched.

1. **Write the failing test.** Real assertions on real behaviour. Not a placeholder, not `expect(true)`.
2. **Run it. Watch it fail.** Confirm it fails *for the reason you expect*. This step is the one people skip and it is the one that catches tests asserting nothing.
3. **Write the minimal implementation.** Only enough to pass. No speculative generality, no "while I'm here."
4. **Run it. Watch it pass.**
5. **Run the full gate** — `pnpm lint && pnpm typecheck && pnpm test`.
6. **Commit.**

Hard prohibitions:

- **Never write implementation before its test exists and has been seen to fail.**
- **Never delete or weaken a test to make a change pass.** If a test is wrong, fix it in its own commit with a message explaining why it was wrong.
- **Never mark a step complete you did not perform.** Checkboxes in plans are a record, not a decoration.
- **Never commit with a failing or skipped test.** `.skip` and `.todo` are prohibited on `main`.

Every rule in `packages/engine` additionally requires **three** test cases: passing, failing, and **the exact boundary** (a 170mm cooler in a 170mm case passes; 171mm fails). Off-by-one in a clearance rule is a false blocker, and false blockers are the worst failure this product has.

---

## 3. The LLM never selects parts and never states prices

This is the product's central architectural invariant. It is what makes the AI layer trustworthy rather than a demo, and it is **structural, not a prompt instruction**.

```
user text → [LLM: extract BuildIntent]  ← the only LLM step before selection
          → [SOLVER: deterministic, catalog-bound, no LLM]
          → validated build
          → [LLM: explain, given the already-chosen parts]
```

**Prohibited, without exception:**

- An LLM returning a part name, model number, or SKU that becomes a selection.
- An LLM emitting a price, total, or "about $X" that reaches the user.
- Passing a free-text model response into anything that queries or filters the catalog.
- "The model is instructed not to" as a mitigation. Instructions are not mechanisms.

**Required mechanisms:**

- Intent extraction uses **forced tool-use** against the `BuildIntent` schema. Prose responses are rejected, not parsed.
- Every part in a returned build carries a `partId` that came from the solver reading the database.
- A **post-generation validator** scans every user-facing model response for currency-formatted numbers and strips any that do not match a live offer row.
- Out-of-catalog questions return an explicit "I don't have data on that part." Never an improvised answer.
- The full guided flow must work with the LLM **disabled** — falling back to the chip questionnaire feeding the same solver. This is tested by actually disabling it, not by inspection.

**Enforcement:** P9 ships an adversarial suite of at least 100 prompts specifically trying to induce a hallucinated part or price. Zero tolerance — one hallucinated part is a release blocker, not a bug ticket.

---

## 4. Confidence-gating invariants

Every spec field carries provenance: `VERIFIED` (human-confirmed against a manufacturer source), `EXTRACTED` (machine-parsed, unreviewed), or `INFERRED` (derived or defaulted).

**The invariants:**

1. **A rule may not emit `BLOCKER` if any field it reads is below `VERIFIED`.** It downgrades to `WARNING` and sets `downgradedFrom: "BLOCKER"`.
2. **`INFERRED` data may never produce anything above `INFO`.**
3. **Confidence is per-field and per-part-instance.** A build with two drives has two independent provenance records. Checking only the first is a **defect** — it lets a BLOCKER fire on unverified data and silently defeats invariant 1.
4. **`reads` must list every field the predicate actually touches.** An undeclared read bypasses gating entirely. This is the highest-severity class of bug in the engine because it fails silently and produces confident wrong answers.
5. **A false blocker is worse than a missed warning.** When uncertain, warn. The user can override a warning; a wrong blocker teaches them the engine is unreliable, and they stop trusting the correct verdicts too.

**Enforcement:** every rule has a test asserting its declared `reads` exactly matches the fields its predicate accesses — **observed, not restated**. A test comparing `rule.reads` against a hand-written expectation map is two copies of the same belief, written by the same person at the same time, and it agrees with itself no matter what the code does. It cannot see a field reached through a helper, which is how every undeclared read found in P2 was introduced. Use the Proxy recorder in `@anvil/engine/testing`, which records what the predicate actually touches. The P3 deploy gate asserts 100% of BLOCKER-relevant fields are `VERIFIED` across the catalog.

**Known open refinement:** gating currently ignores magnitude. A 370mm card in a 320mm case is impossible regardless of measurement uncertainty, yet downgrades to a warning if either field is `EXTRACTED`. Gating should eventually consider whether the violation exceeds plausible extraction error. Tracked, not yet designed. Do not implement ad hoc.

---

## 5. Commit and branch conventions

**Branches**

- `main` is always releasable. Never commit to it directly once P1 lands.
- One branch per plan: `plan/01-foundations`, `plan/02-compatibility-engine`, …
- Fix branches: `fix/<short-slug>`. Spec amendments: `spec/<short-slug>`.
- One PR per plan. A plan is reviewable on its own — that is why the work was decomposed this way.

**Commits**

- Conventional commits: `feat:`, `fix:`, `test:`, `chore:`, `refactor:`, `docs:`, `perf:`.
- Scope with the package: `feat(engine):`, `feat(schema):`, `docs(plans):`.
- **One commit per plan task.** Not per file, not per session. A task is the unit that carries its own test cycle.
- Subject line in the imperative, under 72 characters, no trailing period.
- Body explains **why**, not what — the diff already says what.
- End every commit message with:
  ```
  Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>
  ```
  Codex should attribute itself accordingly instead.

**Prohibited**

- `--no-verify`, `--no-gpg-sign`, or any hook bypass. If a hook fails, fix the cause.
- Force-pushing to `main`.
- Committing secrets, `.env` files, or anything under `.superpowers/`.
- Amending a pushed commit.
- Mixing a refactor with a behavioural change in one commit.

---

## 6. Interface ownership

**Every exported symbol has exactly one owning plan and task.** Only the owner defines or changes it; everyone else imports.

The full registry is [`docs/interfaces.md`](docs/interfaces.md). It is the single source of truth for cross-plan contracts and **must be updated in the same commit** that adds or changes an exported symbol.

Rules:

- Before defining any exported function, type, or constant, **check the registry**. If another plan owns it, import it.
- If you need an owned interface changed, that is a change to the owning plan. Say so; do not fork a parallel version.
- Every plan task declares an `Interfaces` block naming what it **consumes** (exact signatures) and what it **produces** (exact names and types). A task's implementer sees only their own task — that block is how they learn neighbouring names.
- Two symbols doing the same job under different names in different packages is the primary integration risk when work is split across agents. Treat a near-duplicate as a defect.

---

## 7. Required verification before claiming completion

**Evidence before assertions. Always.**

Never say "done", "fixed", "passing", "working", or "complete" without having run the verification and seen the output in this session.

Before claiming a **task** is complete:

- [ ] Every checkbox in the task was actually performed, in order
- [ ] `pnpm lint && pnpm typecheck && pnpm test` run, output seen, all green
- [ ] The new test genuinely fails without the implementation — verified by having watched it fail, not assumed
- [ ] No `.skip`, `.todo`, `.only`, or commented-out assertions introduced
- [ ] `docs/interfaces.md` updated if any exported symbol changed
- [ ] Committed with a conventional-commit message

Before claiming a **plan** is complete:

- [ ] Every task committed
- [ ] The plan's "Definition of Done" checklist verified item by item
- [ ] Full gate green on a clean checkout, not just incrementally
- [ ] Any spec corrections the plan discovered are written back into `docs/PRD.md`
- [ ] No `any` in any exported signature

**Plan code is a sketch, not a specification.**

Executing P2 found roughly thirty defects in its own plan: schema drift in five
places, undeclared transitive reads in four rules, lint-invalid idioms in every
task, three tests that asserted nothing, and one case where the plan's test
contradicted the plan's own implementation — following the test would have
reinstated a deleted false blocker.

So: compile and run plan snippets before trusting any of them, and never treat a
plan's expected test count, severity, or field name as authoritative. When the
plan and reality disagree, **reality wins, and the correction goes back into the
plan file in the same commit** — otherwise the next reader re-derives it.

**Reporting honestly:**

- If tests fail, say so and paste the output. Do not describe the intent and omit the result.
- If you skipped something, say what and why. Scaling work down is the user's call, not yours.
- If you could not verify something, say "unverified" — never imply you checked.
- Partial completion reported accurately is always better than completion claimed falsely. The second kind destroys the ability to trust any report.

---

## Project invariants worth restating

- **All money is integer cents** with an explicit currency code. Never floats.
- **All dimensions are integer millimetres; all power is integer watts.** Units are declared on the field, never implied by the name.
- **`packages/engine` has zero runtime dependencies** and ships to the browser. Enforced by test.
- **Every function in `packages/engine` is pure.** No `Date.now()`, no `Math.random()`, no I/O. Enforced by test.
- **The site must remain fully functional with every scraper disabled.** Enforced by test.
- **Compatibility results are guidance**, and the UI must say so where a user acts on them.
