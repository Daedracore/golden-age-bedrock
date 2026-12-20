import {
  type Block,
  Direction,
  GameMode,
  ItemStack,
  LiquidType,
  type Vector3,
  system,
  world,
} from "@minecraft/server";

const BETA_NETHER = "goldenrock:beta_nether";
const WATER_BUCKET = "minecraft:water_bucket";
const BED = "minecraft:bed";
const FACES: Record<Direction, Vector3> = {
  [Direction.Down]: { x: 0, y: -1, z: 0 },
  [Direction.Up]: { x: 0, y: 1, z: 0 },
  [Direction.North]: { x: 0, y: 0, z: -1 },
  [Direction.South]: { x: 0, y: 0, z: 1 },
  [Direction.West]: { x: -1, y: 0, z: 0 },
  [Direction.East]: { x: 1, y: 0, z: 0 },
};
// Bedrock's legacy bed direction runs from foot to head: S, W, N, E.
const BED_DIRECTIONS = [FACES.South, FACES.West, FACES.North, FACES.East];

function offset(p: Vector3, d: Vector3, sign = 1): Vector3 {
  return { x: p.x + d.x * sign, y: p.y + d.y * sign, z: p.z + d.z * sign };
}

function getBedPair(block: Block): { head: Block; foot: Block } | undefined {
  if (block.typeId !== BED) return;
  const states = block.permutation;
  const facing = states.getState("direction");
  const isHead = states.getState("head_piece_bit");
  if (typeof facing !== "number" || typeof isHead !== "boolean") return;
  const towardHead = BED_DIRECTIONS[facing];
  if (!towardHead) return;
  const other = block.dimension.getBlock(offset(block.location, towardHead, isHead ? -1 : 1));
  if (other?.typeId !== BED
    || other.permutation.getState("head_piece_bit") !== !isHead
    || other.permutation.getState("direction") !== facing) return;
  return isHead ? { head: block, foot: other } : { head: other, foot: block };
}

function canWaterlog(block: Block): boolean {
  return !block.isWaterlogged && block.canContainLiquid(LiquidType.Water);
}

function waterBucketTarget(clicked: Block, face: Direction): Block | undefined {
  const adjacent = clicked.dimension.getBlock(offset(clicked.location, FACES[face]));
  if (adjacent && (adjacent.isAir || canWaterlog(adjacent))) return adjacent;
  return canWaterlog(clicked) ? clicked : undefined;
}

let installed = false;

/** Install the Beta Nether rules once; importing this module does not alter the world. */
export function installBetaNetherRules(): void {
  if (installed) return;
  world.beforeEvents.playerInteractWithBlock.subscribe((event) => {
    const { player, block, itemStack, blockFace, isFirstEvent } = event;
    const dimension = block.dimension;
    if (dimension.id !== BETA_NETHER || event.cancel) return;

    if (block.typeId === BED) {
      // Do not let even an invalid/orphaned bed perform a native spawn-setting interaction.
      event.cancel = true;
      if (!isFirstEvent) return;
      const at = block.location;
      system.run(() => {
        if (!player.isValid || player.dimension.id !== BETA_NETHER) return;
        const current = dimension.getBlock(at);
        const pair = current && getBedPair(current);
        if (!pair) return;
        const { head, foot } = pair;
        const center = {
          x: (head.x + foot.x) / 2 + 0.5,
          y: head.y + 0.5,
          z: (head.z + foot.z) / 2 + 0.5,
        };
        // Removing the pair first deduplicates simultaneous interactions.
        foot.setType("minecraft:air");
        if (head.typeId === BED) head.setType("minecraft:air");
        dimension.createExplosion(center, 5, { breaksBlocks: true, causesFire: true });
      });
      return;
    }

    if (itemStack?.typeId !== WATER_BUCKET) return;
    const destination = waterBucketTarget(block, blockFace);
    if (!destination) return;
    const target = destination.location;
    const targetType = destination.typeId;
    const clicked = block.location;
    event.cancel = true;
    if (!isFirstEvent) return;
    const slot = player.selectedSlotIndex;
    system.run(() => {
      if (!player.isValid || player.dimension.id !== BETA_NETHER
        || player.selectedSlotIndex !== slot) return;
      const current = dimension.getBlock(clicked);
      const live = current && waterBucketTarget(current, blockFace);
      if (!live || live.typeId !== targetType || live.x !== target.x || live.y !== target.y || live.z !== target.z) return;
      const inventory = player.getComponent("minecraft:inventory")?.container;
      const held = inventory?.getItem(slot);
      if (!inventory || held?.typeId !== WATER_BUCKET || held.amount !== 1) return;
      if (player.getGameMode() !== GameMode.Creative) {
        inventory.setItem(slot, new ItemStack("minecraft:bucket"));
      }
      const effect = { x: target.x + 0.5, y: target.y + 0.4, z: target.z + 0.5 };
      dimension.playSound("random.fizz", effect);
      dimension.spawnParticle("minecraft:basic_smoke_particle", effect);
    });
  });
  installed = true;
}
