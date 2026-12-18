# Gargamel survival pilot

This is a standalone behavior pack for fresh disposable test worlds on Bedrock 26.70. It does not replace any vanilla dimension, change the main Goldenrock pack or require Terrain Beta. Use it on its own for the first test. It uses the stable server 2.11.0 Script API and does not request Beta APIs.

The 80×80 fixed gargamel fixture is a generated sample from the Java Beta 1.7.3 reference command in ../java-parity/README.md. It is not live seed generation. The pilot maps legacy block IDs onto native Bedrock blocks, omits small plants and original block metadata, and puts an invisible safety boundary around it. No game binaries, third-party add-on code, generated structures, or Minecraft templates are checked into this branch.

## Build

Generate gargamel.bin with BetaReference.java in the adjacent parity folder using the pinned Java client. Then run:

    python3 pack_fixture.py gargamel.bin pilot
    python3 package_pilot.py pilot Goldenrock-Gargamel-Pilot-0.1.0.mcpack

The exporter rejects mismatched reference bytes. The packager includes only the manifest, custom dimension, runtime script, and 25 required native structures.

## iPhone test

Open the .mcpack in Minecraft from Files. In a new Normal Survival world, activate Goldenrock Gargamel Survival Pilot under Behavior Packs and turn Cheats on. Run /scriptevent gpb:enter in chat. Walk the valley, watch for natural mobs after dark, place a block, then save and reopen. /scriptevent gpb:exit returns you to where you entered. Use a standard Nether portal from the normal Overworld to check native travel; the pilot does not implement portal travel from the custom dimension.

## Verified on Bedrock Dedicated Server 1.26.70.3

- Fresh world, experiments left off: loaded 25 tiles, checked the landing and both sides of a chunk boundary in 47 ticks.
- Created and removed a pig and zombie through Script API inside the test dimension; this does not establish natural spawning.
- A marker placed after terrain creation persisted after a server stop/start without reprinting the terrain.
- A native Nether sample contained netherrack. No native portal round trip, iPhone import, rendering, natural spawn rates, or phone frame pacing was measured.
- Console-only command scriptevent gpb:probe repeats the checks. It adds a persistence marker in the test dimension; never run this internal probe in a normal play world.

If the device passes, replace the fixture tile provider with a budgeted seeded generator. Preserve the isolated dimension, versioned generation state, and existing edits. Do not merge it into the release template until the two-seed and Survival checks pass.
