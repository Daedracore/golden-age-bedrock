# Beta Nether mob ecology

## Verified reference
Run `BetaHellRoster.java` against the official Java Edition Beta 1.7.3 client (SHA-1 `43db9b498cb67058d2e12d394e6507722e71bb45`) using any Java 17 JDK. The client jar is not tracked. The probe reads the registry and the Hell biome’s spawn lists without starting a game or copying the original implementation.

```sh
javac -d /tmp/beta-hell-roster research/beta-nether-ecology/BetaHellRoster.java
java -cp "/tmp/beta-hell-roster:$BETA_JAR" BetaHellRoster
```

Observed: Ghast and PigZombie are the only entries; each has weight 10. The other creature lists are empty. Equal **selection weights** do not imply equal numbers of actual mobs. Clearance, per-species checks and spawn scheduling differ.

## Bedrock design
The pack already overrides the two vanilla entities, including the pig zombie’s revenge/anger behavior, and uses gunpowder and cooked porkchops as loot. The inherited native Nether rules use the generic `nether` tag; retain them unchanged for native Nether. For the custom Nether, use a distinct biome tag shared with the atmosphere branch. Avoid inheriting broad `nether` or Overworld biome tags just to make native spawning work. Add one narrowly scoped condition per allowed mob to the existing spawn rule files rather than replacing the whole spawn engine. Use the two role-specific herd and clearance policies; tune successful spawn rates from observed gameplay rather than expecting Bedrock’s weights to reproduce Java’s rates. Do not add a tick loop or global entity removal unless the native scoped rules actually fail.

[Microsoft’s custom-biome spawning documentation](https://learn.microsoft.com/en-us/minecraft/creator/documents/biomes/custombiometutorial?view=minecraft-bedrock-stable) shows biome tags as a supported spawn filter.

## Acceptance
- Actual natural spawns on finished generated land: ghasts in open space, pig zombies on dry ground, and no modern mobs. Directly summoned mobs cannot establish this.
- Separate AI fixture: a pair is neutral before provocation and a nearby pig zombie acquires the attacker after its neighbor is hit. Check regular loot and no unintended changes outside the custom Nether.
- Compare several timed Java and Bedrock runs (same difficulty, comparable stationary/short walking routes) for practical density. Check Peaceful and mob-spawning-disabled controls. Server tests do not validate visual/audio parity.
- This research branch contains the reference probe, two dormant tag-scoped conditions, and a static regression check. The generated integration baseline does not yet register this biome tag: actual spawns must be tested after composing with the atmosphere branch. No production changes.
