import type { Build, CategoryId, PartOf, Rule } from "../types";

/**
 * Records which spec fields a rule's predicate actually touches.
 *
 * AGENTS.md section 4 invariant 4 requires `reads` to list every field the
 * predicate accesses, and calls an undeclared read the highest-severity bug
 * class in this engine — it bypasses confidence gating silently, so the rule
 * keeps emitting a blocking verdict on data the gate never checked.
 *
 * The obvious test for that is to compare `rule.reads` against a hand-written
 * list of what it *should* read. That is not a mechanism: it is two copies of
 * the same belief, written by the same person at the same time, and it agrees
 * with itself no matter what the code does. It cannot see a field reached
 * through a helper — which is exactly how undeclared reads get introduced, and
 * exactly what happened with `estimateLoad`.
 *
 * So observe the real thing. Each part's `specs` object is wrapped in a Proxy
 * that records every property read while the predicate runs. Transitive reads
 * through `estimateLoad`, `bayCounts`, `slotAccepts` and friends are captured
 * for free, because they all go through the same objects.
 *
 * Only the `specs` level is proxied, so a read of `dimensionsMm.width` records
 * `motherboard.dimensionsMm` — matching how `FieldRef` names fields. Reads of
 * `partId` or `name` are not spec fields and are correctly ignored.
 *
 * One limitation, and it is why callers must union across several builds: a
 * predicate only reads what its code path reaches. A rule that returns early
 * for an air cooler never touches the radiator fields.
 */
export function recordReads(rule: Rule, build: Build): string[] {
  const seen = new Set<string>();

  function spy<S extends object>(part: PartOf<S>, category: CategoryId): PartOf<S> {
    return {
      ...part,
      specs: new Proxy(part.specs, {
        get(target, prop, receiver) {
          if (typeof prop === "string") seen.add(`${category}.${prop}`);
          return Reflect.get(target, prop, receiver);
        },
      }),
    };
  }

  const watched: Build = {
    cpu: build.cpu && spy(build.cpu, "cpu"),
    cooler: build.cooler && spy(build.cooler, "cooler"),
    motherboard: build.motherboard && spy(build.motherboard, "motherboard"),
    gpu: build.gpu && spy(build.gpu, "gpu"),
    psu: build.psu && spy(build.psu, "psu"),
    case: build.case && spy(build.case, "case"),
    memory: build.memory.map((part) => spy(part, "memory")),
    storage: build.storage.map((part) => spy(part, "storage")),
  };

  rule.evaluate(watched);
  return [...seen].sort();
}

/** A rule's declared reads, as `category.field` strings. */
export function declaredReads(rule: Rule): string[] {
  return rule.reads.map((ref) => `${ref.category}.${ref.field}`).sort();
}

/**
 * Every field the predicate reaches across all the supplied builds.
 *
 * Union, because a single build exercises a single code path.
 */
export function observedReads(rule: Rule, builds: Build[]): string[] {
  const seen = new Set<string>();
  for (const build of builds) {
    for (const read of recordReads(rule, build)) seen.add(read);
  }
  return [...seen].sort();
}
