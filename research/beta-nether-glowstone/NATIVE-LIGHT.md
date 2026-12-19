# Disposable native light proof

[Bedrock CI](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50514399522)
generated a 3×3 Nether area for seed 1024, sampled the bare terrain, then
decorated only first-build chunk owners. The pure planner is unchanged.
The test adapter is added only to the disposable BDS copy.

- 64 placed blocks read back as native `minecraft:glowstone`.
- 19 nearby air observations rose from zero to positive with sky light
  confirmed zero. The strongest was light level 14.
- The pre-existing sentinel placed at an eligible raw-air coordinate
  remained polished andesite. Two owners already marked completed or
  interrupted received no writes, including no cross-owner overlap.
  All nine repeated dispatches skipped. An explicitly old, untracked
  owner skipped without even requesting raw context.
- Base terrain completed and was measured at 195 ticks. A cold decoration
  pass cost another 171 ticks to complete (excluding the final 25 ticks
  for propagation measurements). Most of those ticks were deliberate
  guard-terrain work yields: 160 yields, 1,983 ms halo CPU across 16
  additional raw chunks, worst eight-step guard generation burst 99 ms.
  Planner CPU was 189 ms aggregate. Five write bursts all registered
  below 1 ms on the wall-clock used in the fixture. These are a same-area
  bare baseline and an additive cold pass, not retail rendering or an
  independent randomized A/B.

## Recovery contract

Only the terrain lifecycle can mint a first-build signal; the adapter must
not infer freshness from an empty decoration marker. Mark a fresh owner
started before any writes; mark complete only after native writes are done,
before announcing availability to new arrivals. A persisted started mark
is intentionally skipped instead of replaying partial decoration. If a
save is already playable, completed, old, ambiguous or edited, do not
issue the first-build signal. Dynamic properties participate in normal
Bedrock saves. The proof simulates these persisted-state decisions rather
than claiming atomic journal flush or hard-crash recovery.

This proves native local emission, not the atmosphere on Daniel's phone.
Do not promote the cold guard path unchanged. Reuse the streaming raw
cache or precompute immutable source proposals incrementally, and rerun on
warm and cold play paths without gating the existing release.
