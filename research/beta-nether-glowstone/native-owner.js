import { planOwnedGlowstone } from "./owned-glowstone.js";

// Disposable adapter: the terrain scheduler must explicitly identify a first build.
export async function decorateFreshOwner({ fresh, target, seed, context, state, native, wait }) {
  if (!fresh || state.read(target) !== undefined) return { skipped: true, placed: [], blocked: [], slices: 0, maxMs: 0, planningMs: 0 };
  // A persisted unfinished owner is deliberately never decorated again.
  state.start(target);
  const plannedAt = Date.now(), terrain = await context(target);
  const planAt = Date.now(), plan = planOwnedGlowstone(seed, terrain, target);
  const planningMs = Date.now() - planAt, contextMs = planAt - plannedAt;
  const placed = [], blocked = [];
  let slices = 0, maxMs = 0;
  for (let index = 0; index < plan.length;) {
    const start = Date.now();
    let count = 0;
    while (index < plan.length && count++ < 24 && Date.now() - start < 5) {
      const block = plan[index++];
      if (native.placeOnlyAir(block)) placed.push(block);
      else blocked.push(block);
    }
    maxMs = Math.max(maxMs, Date.now() - start);
    ++slices;
    if (index < plan.length) await wait();
  }
  state.complete(target);
  return { skipped: false, placed, blocked, slices, maxMs, planningMs, contextMs };
}
