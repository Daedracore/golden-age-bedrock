# Disposable Beta Nether portal proof

This branch installs a stub custom Nether, a non-solid portal block, and test-only scripts in a private copy of the already-built pack. Nothing in the proof ships, and the two mocked rooms have no real population. Run `npm run build:addon` and `python3 research/beta-nether-portal-proof/run.py` with the project's pinned Bedrock Dedicated Server.

The test asks a survival simulated player to ignite a classic 2×3 interior, first as an untouched vanilla ignition control and then in Goldenrock's custom Overworld. A before-event must actually cancel the latter action and create non-native portal blocks. Test setup places the player in those blocks; the route itself requires dwelling and performs the actual dimension travel. Check target X/Z 8:1 including a negative coordinate, exact linked return, safe landing, no bounce, and no visit to the real Nether. This is not evidence about manual frame building, retail presentation, relinking after reload, alternate ignition methods, or multiple players. Temporary force-loaded areas hold the safe platforms during this proof.

## Separate gates before any player release

- Real generation: 0–127, paired bedrock floor and ceiling, netherrack caverns, lava ocean near Y32, soul sand, gravel and glowstone; validate materials/terrain and ghast/pigman spawning against the original Beta 1.7.3. No modern quartz, fortresses or mobs.
- Atmosphere on iPhone and Windows: dark red haze, no daylight or clouds and no blue Overworld sky or blue flash on entry, including visible air above normal terrain. A sky/fog declaration alone is not a screenshot or a perception test.
- Survival water: placing a water bucket in Beta Nether consumes its water exactly once, leaves the empty bucket, sizzles/steams and leaves no water source. Water behaves normally outside the custom Nether.
- Survival beds: either half triggers one explosion, never sets the respawn point, and handles another player or repeated input without double-triggering. Beds remain normal outside this dimension.
- Portal acceptance: real survival build and ignition, validated target before transfer, negative/far coordinates, safe linked return after save/reopen, relinking a broken frame, normal co-op and native Nether unaffected outside Goldenrock's route.
