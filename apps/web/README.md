# @anvil/web

Scaffolded in P5 Task 1. The Next.js application itself is created in Task 8,
which must also add `apps/web/tsconfig.json` and append
`&& tsc -p apps/web/tsconfig.json` to the root `typecheck` script.

**Until it does, nothing under `apps/web` is typechecked.** A tsconfig whose
`include` matches no files fails with TS18003, so the project cannot join the
typecheck chain before it has source. Task 8 verifies it joined by re-running
the `apps/web/src/app` probe from Task 1 Step 2 and watching it error.
