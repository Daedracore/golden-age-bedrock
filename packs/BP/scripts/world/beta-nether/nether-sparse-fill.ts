import { type NetherMaterial, type NetherPosition, type NetherVolume } from "./nether-write-plan.js";

export interface NetherSparseFill {
  readonly material: NetherMaterial;
  readonly positions: NetherPosition[];
}

export type NetherWriteCommand = NetherVolume | NetherSparseFill;

const MAX_SPARSE_POINTS = 384;
const MAX_SMALL_BOX_VOXELS = 12;

/** Combine disjoint, rigid-only boxes. Large cuboids stay cheap native boxes. */
export function batchRigidFills(boxes: readonly NetherVolume[]): NetherWriteCommand[] {
  const commands: NetherWriteCommand[] = [];
  const groups = new Map<NetherMaterial, NetherPosition[]>();
  for (const { material, from, to } of boxes) {
    const size = (to.x - from.x + 1) * (to.y - from.y + 1) * (to.z - from.z + 1);
    if (size > MAX_SMALL_BOX_VOXELS) {
      commands.push({ material, from, to });
      continue;
    }
    let positions = groups.get(material);
    if (!positions) {
      positions = [];
      groups.set(material, positions);
    }
    for (let x = from.x; x <= to.x; x++) for (let y = from.y; y <= to.y; y++) for (let z = from.z; z <= to.z; z++) {
      positions.push({ x, y, z });
      if (positions.length === MAX_SPARSE_POINTS) {
        commands.push({ material, positions });
        positions = [];
        groups.set(material, positions);
      }
    }
  }
  for (const [material, positions] of groups) if (positions.length > 0) commands.push({ material, positions });
  return commands;
}
