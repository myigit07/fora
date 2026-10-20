// Node resolve hook for the tsx scripts (tests, smoke, reconcile, seed): `import "server-only"`
// is a bundler marker — Next aliases it (empty on the server, a build error in a
// client bundle). Plain Node has no such alias, so resolve it to an empty module
// here. Only this one specifier is touched. registerHooks (sync, in-thread) covers
// both import and require (tsx loads some files as CJS).
// Used via `tsx --import ./scripts/server-only-shim.mjs`.
import { registerHooks } from "node:module";

const EMPTY = new URL("./server-only-empty.cjs", import.meta.url).href;

registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "server-only") return { url: EMPTY, format: "commonjs", shortCircuit: true };
    return next(specifier, context);
  },
});
