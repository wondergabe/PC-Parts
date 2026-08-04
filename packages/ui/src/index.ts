// The public surface of `@anvil/ui`. Everything P6 and P7 import comes from
// here — never from a relative path into `src`, which is how a package ends up
// with tests that all pass while nothing is actually importable.
//
// Each P5 task adds its exports to this file and to `docs/interfaces.md` in the
// same commit (AGENTS.md section 6).
//
// It exists this early because `packages/ui/tsconfig.json` errors with TS18003
// when its `include` matches no files, so the package cannot be typechecked at
// all until one source file exists.
export {};
