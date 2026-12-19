# Streaming ownership proof

A source anchor starts at coordinate 8..23 (relative to its origin chunk)
and horizontal growth never moves more than seven blocks from that anchor.
That bounds write positions at 1..30 and the guarded face checks at 0..31.
The only source chunks that can affect a target are itself, west, north,
and northwest. Their complete guard area is exactly 3×3 raw chunks.

Each source starts from immutable raw terrain and grows on its own overlay.
The target owner takes the coordinate union of only its own cells, keeping
the first duplicate in fixed source order. Different sources can touch or
overlap, but neither erases the other's anchor or growth. A source's growth
chain is retained by the union of all owning targets. If the other target
has not been started, a cross-border chain may be incomplete until it is.

For each first-time owner, the cost is four source jobs. Even if every
one of the maximum 84 attempts finds an anchor, there are at most 126,084
growth-position rolls, with bounded neighbor probes. Nearby owners can
reuse an immutable source proposal as an optimization, keyed by seed,
generation version and origin; this proof does not maintain a cache.

The four-source plan is insensitive to target order and independently
checks raw air and bounds; it does not read gameplay blocks or write to
Bedrock. Promotion still needs fresh-owner persistence, a native air
recheck just before writing, and crash-safe behavior. In particular this
is not permission to backfill an existing player-edited chunk. BDS writer
cost, retail brightness, and comparable original-client density are not
established here.
