// Adapter factory. A restaurant's `adapter` field selects the implementation; adding a
// new backend type = one new file here + one line below. Adapters are cached per slug and
// are constructed ONLY from the server-side registry (never from request data).
import { createZenosAdapter } from "./zenos.js";
import { createMockAdapter } from "./mock.js";

const FACTORIES = { zenos: createZenosAdapter, mock: createMockAdapter };

export function createAdapterFor(restaurant, opts) {
  const f = FACTORIES[restaurant.adapter];
  if (!f) throw new Error(`Unknown adapter "${restaurant.adapter}" for ${restaurant.slug}`);
  return f(restaurant, opts);
}
export const knownAdapters = () => Object.keys(FACTORIES);
