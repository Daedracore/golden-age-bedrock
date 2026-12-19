# Disposable Beta Nether portal persistence

The pure codec uses one versioned record per reciprocal link. Shapes, dimensions
and integer coordinates are checked before the table is used. Either both
ends are stored in the same value or neither is. A conflicting link is rejected;
unavailable block information does not discard a link. Corrupt data fails
closed and is not overwritten. The Bedrock wrapper needs only a synchronous
world property getter and setter; it does not own terrain, portal commands,
player state, or chunk tickets.

[CI run 50508446172](https://github.com/Daedracore/golden-age-bedrock/actions/runs/50508446172)
passed the three codec/store tests and three clean server boots on one
temporary world. The first boot lights both source frames with simulated
survival input, generates the two Nether destinations on seed 1024, and saves
their links. A different simulated player reuses the original pairs on the
second boot, without regenerating either destination. The fixture breaks
one loaded counterpart while its native area is held, removes both directions
of that stale link, and proves the other pair still works. A third boot
verifies that removal survived storage and the intact pair remains reciprocal.

From the repository root:

```sh
node --import ./tests/mocks/register.mjs --test research/beta-nether-portal-persistence/portal-links.test.ts
npm ci --ignore-scripts
npm run build:addon
python3 research/beta-nether-integration/run.py
```

This is a probe, not a production rollout. The single dynamic property is
capped at 30,000 ASCII bytes; a production implementation should design
capacity and migration deliberately. Simultaneous users, replacement frame
construction, transport from actual client movement, renderer behavior and
complete Nether gameplay are not tested here. The BDS runner modifies and
executes only a temporary pack copy.
