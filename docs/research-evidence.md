# Goldenrock: retained evidence and branch cleanup

The active integration anchor for the private Nether is [Warm default](https://github.com/Daedracore/golden-age-bedrock/tree/research/beta-nether-warm-default). Do not infer public release readiness from the preview. The release checklist is [here](v1-release-checklist.md).

## Worth keeping

- **Portal rules:** the [native Bedrock oracle](https://github.com/Daedracore/golden-age-bedrock/commit/8f23bc3) found 8:1 X/Z scaling, unchanged Y, nearest usable portal ranked in 3D within a square of ±128 destination blocks, and independent return selection. Multiple source portals can share one exit. Preserve the dry fallback, continuous Survival dwell and bidirectional checks.
- **Light:** [original Java Beta probe](https://github.com/Daedracore/golden-age-bedrock/commit/9ea559d) and [Bedrock comparison](https://github.com/Daedracore/golden-age-bedrock/commit/721713d) measured the same physical lighting for lava, fire and glowstone at the sampled distances. Java Beta has a render-only minimum in the Nether. The Warm HUD overlay approximates it for retail Simple/Fancy without changing light propagation. A server cannot certify a phone's renderer.
- **Streaming:** [empty write-phase skip](https://github.com/Daedracore/golden-age-bedrock/commit/5fd1480) and [frontier ordering](https://github.com/Daedracore/golden-age-bedrock/commit/263c6f0) are already in the preview lineage. Removing temporary chunk leases made land unwritable mid-write in a controlled trial; faster dispatch alone can starve decoration. Compare actual usable terrain and decoration under continuous movement, not only chunks marked complete.
- **Arrival:** the [held-preview baseline](https://github.com/Daedracore/golden-age-bedrock/commit/1a45f3b) retains the prepared 5×5 ring through the covered handoff. The floor, roof and read checks measure server readiness only. Use a retail first-entry check before asserting that nothing flashes or appears late.
- **Deferred:** distant stars and slow lava/glowstone population remain open. Do not change the Overworld clock or netherrack textures. The [decoration priority experiment](https://github.com/Daedracore/golden-age-bedrock/commit/8a2e914) is separate and should not be mistaken for the baseline.
- **Overworld:** the [canopy and ore audit](https://github.com/Daedracore/golden-age-bedrock/pull/8) documents verified historic density and the need for larger openings, rather than thinning every forest.

[Branch cleanup manifest](branch-cleanup-2026-12-21.json): each exact head either matched a merged PR into main or is an ancestor of the retained Nether branch. Keep the exact head to recover an old name if necessary. Open PRs, unique work, existing release tags, and retained integration branches are not part of this pass.

The older unique experiment heads are indexed in the [recoverable experiment archive](https://github.com/Daedracore/golden-age-bedrock/blob/archive/goldenrock-experiments/docs/goldenrock-experiment-archive.md). Consult the archive before redoing a historical experiment.
