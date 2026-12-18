import { BlockPermutation, system, world } from "@minecraft/server";

const ID = "goldenrock:beta_test";
const DONE = "gpb:valley_01";
const RETURN = "gpb:return_01";
const AREA = "goldenrock_pilot_01";
const SPAWN = { x: 8.5, y: 77, z: 14.5 };

const wait = (ticks = 1) => new Promise((resolve) => system.runTimeout(resolve, ticks));
const say = (p, message) => { if (p?.isValid) p.sendMessage("§6Goldenrock §r" + message); };
const signal = (msg) => console.warn("[Goldenrock pilot] " + msg);
let building;

function addArea(dim, id, box) {
  dim.runCommand("tickingarea add " + box + " " + id + " true");
}
function removeArea(dim, id) {
  try { dim.runCommand("tickingarea remove " + id); } catch { /* Missing area is harmless. */ }
}
async function loaded(dim, locations) {
  for (let n = 0; n < 200; n++) {
    if (locations.every(p => {
      try { return typeof dim.getBlock(p)?.typeId === "string"; } catch { return false; }
    })) return;
    await wait(2);
  }
  throw new Error("Timed out waiting for test chunks to load");
}
function block(dim, x,y,z) { return dim.getBlock({x,y,z})?.typeId; }
function assertTerrain(dim) {
  const actual = [block(dim,8,76,14),block(dim,8,77,14),block(dim,1,0,1),block(dim,8,64,15),block(dim,15,70,8),block(dim,16,70,8)];
  const expected = ["minecraft:grass_block","minecraft:air","minecraft:bedrock","minecraft:stone","minecraft:stone","minecraft:gravel"];
  if(actual.some((x,i) => x!==expected[i])) throw new Error("Pilot terrain expected " + expected + " got " + actual);
}

async function useArea(dim, name, bounds, work) {
  removeArea(dim, name);
  addArea(dim, name, bounds);
  try { return await work(); }
  finally { removeArea(dim, name); }
}

async function createValley() {
  const target = world.getDimension(ID);
  if (world.getDynamicProperty(DONE) === true) return;
  const start = system.currentTick;
  await useArea(target, AREA, "-32 64 -32 47 64 47", async () => {
    const sample = [];
    for (let i = 0; i < 5; i++)
      for (let j = 0; j < 5; j++) sample.push({x: -24 + 16*i, y: 64, z: -24 + 16*j});
    await loaded(target, sample);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) {
      const key = "goldenrock_pilot:tile_" + i + "_" + j;
      const structure = world.structureManager.get(key);
      if (!structure) throw new Error("Missing bundled structure " + key);
      world.structureManager.place(structure, target, {x: -32+16*i,y:0,z:-32+16*j});
      await wait();
    }
    await wait(20);
    assertTerrain(target);
    world.setDynamicProperty(DONE, true);
    signal("READY 25 tiles; terrain and safe landing verified in " + (system.currentTick-start) + " ticks");
  });
}
function valley() {
  if (!building) building = createValley().finally(() => { building = undefined; });
  return building;
}
async function enter(player) {
  if (!player?.isValid || player.dimension.id === ID) return;
  const anchor = JSON.stringify({ dimension: player.dimension.id, ...player.location });
  say(player, "Preparing the gargamel valley. Stay here until it is ready.");
  await valley();
  if (!player.isValid || player.dimension.id === ID) return;
  const saved = JSON.parse(anchor);
  if (player.dimension.id !== saved.dimension) return say(player,"Run the enter command again from your new dimension.");
  const target = world.getDimension(ID);
  await useArea(target, AREA + "_landing", "0 64 0 15 64 15", async () => {
    await loaded(target, [SPAWN]);
    if (!player.isValid || player.dimension.id === ID) return;
    player.setDynamicProperty(RETURN, anchor);
    player.teleport(SPAWN,{dimension:target,rotation:{x:5,y:30}});
    await wait(3);
  });
  say(player,"Fixed gargamel survival pilot (80×80). Type /scriptevent gpb:exit to return.");
}
function exit(player) {
  if (!player?.isValid || player.dimension.id !== ID) return;
  const raw = player.getDynamicProperty(RETURN);
  if (typeof raw === "string") {
    const {dimension,x,y,z} = JSON.parse(raw);
    player.teleport({x,y,z},{dimension:world.getDimension(dimension)});
  } else {
    player.teleport(world.getDefaultSpawnLocation(),{dimension:world.getDimension("overworld")});
  }
  player.setDynamicProperty(RETURN, undefined);
  say(player,"Returned from the pilot.");
}
function mobProbe(dim) {
  // Same location as the validated landing, adjacent to where the tester stands.
  const entities = [];
  try {
    entities.push(dim.spawnEntity("minecraft:pig", { ...SPAWN, z: SPAWN.z + 0.25 }));
    entities.push(dim.spawnEntity("minecraft:zombie", { ...SPAWN, z: SPAWN.z - 0.25 }));
    if (entities.some(e => !e.isValid || e.dimension.id !== ID)) throw new Error("Mob dimension mismatch");
  } finally {
    for (const e of entities) if (e.isValid) e.remove();
  }
}
async function serverProbe() {
  await valley();
  const test = world.getDimension(ID);
  await useArea(test, AREA, "-32 64 -32 47 64 47", async () => {
    await loaded(test,[SPAWN]);
    assertTerrain(test);
    mobProbe(test);
    signal("PASS pig and zombie created in custom dimension (explicit spawn, not natural spawning)");
    const edit = test.getBlock({x:8,y:78,z:14});
    const saved = edit.typeId === "minecraft:gold_block";
    if (!saved) edit.setPermutation(BlockPermutation.resolve("minecraft:gold_block"));
    signal(saved ? "PASS player-edit proxy retained after reload" : "Placed persistence marker; rerun after restart");
  });
  const nether = world.getDimension("nether");
  await useArea(nether, "goldenrock_nether_probe", "0 64 0 15 64 15", async () => {
    await loaded(nether,[{x:8,y:64,z:8}]);
    let solid = false;
    for(let x=0;x<16 && !solid;x+=3) for(let z=0;z<16 && !solid;z+=3)
      for(let y=8;y<120;y+=3) if(block(nether,x,y,z) === "minecraft:netherrack"){solid=true;break;}
    if (!solid) throw new Error("No netherrack at Nether sample");
    signal("PASS native Nether contains netherrack");
  });
  signal("PROBE COMPLETE");
}

system.afterEvents.scriptEventReceive.subscribe((e) => {
  if (!e.id.startsWith("gpb:")) return;
  const player = e.sourceEntity?.typeId === "minecraft:player" ? e.sourceEntity : undefined;
  system.run(async () => {
    try {
      if (e.id === "gpb:enter") await enter(player);
      else if (e.id === "gpb:exit") exit(player);
      else if (e.id === "gpb:probe" && !e.sourceEntity) await serverProbe();
    } catch (err) { signal("ERROR " + err); say(player, "The pilot could not load: " + err); }
  });
});
system.runInterval(() => {
  for(const p of world.getAllPlayers()) {
    if (p.dimension.id !== ID || world.getDynamicProperty(DONE) !== true) continue;
    const {x,y,z}=p.location;
    if(x<-31 || x>=47 || z<-31 || z>=47 || y<-1) {
      try {p.teleport(SPAWN,{dimension:p.dimension});} catch { /* Player may be disconnecting. */ }
    }
  }
}, 5);
system.run(() => signal("LOADED; /scriptevent gpb:enter (players), gpb:probe (server console)"));
