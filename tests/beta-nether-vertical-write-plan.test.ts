import assert from "node:assert/strict";
import test from "node:test";
import { BetaNetherGenerator } from "../packs/BP/scripts/world/beta-nether/nether-generator.ts";
import { netherBlockIndex, NETHER_BLOCK, NETHER_CHUNK_VOLUME } from "../packs/BP/scripts/world/beta-nether/nether-chunk.ts";
import { NETHER_WRITE_PHASES, planNetherChunk } from "../packs/BP/scripts/world/beta-nether/nether-write-plan.ts";
import { coalesce } from "../packs/BP/scripts/world/terrain/volumes.js";

test("vertical rigid geometry reconstructs each native voxel and retains gravel and lava order", () => {
    let controlRigid = 0, improvedRigid = 0;
    for (const seed of [1024n, -774131146n, 8675309n]) {
        const generator = new BetaNetherGenerator(seed);
        for (const [cx, cz] of [[0, 0], [64, -48], [-93, 72], [-124, 120]]) {
            const chunk = generator.generate(cx, cz);
            const plan = planNetherChunk(chunk);
            const rebuilt = new Uint8Array(NETHER_CHUNK_VOLUME), legacyOrder = rebuilt.slice();
            for (let x = 0; x < 16; x++) for (let y = 0; y < 128; y++) for (let z = 0; z < 16; z++) {
                legacyOrder[(x * 128 + y) * 16 + z] = chunk.blocks[netherBlockIndex(x, y, z)];
            }
            const baseline = [...coalesce(legacyOrder)];
            const physical = (material: number) => baseline.filter(({ id }) => id === material).map(({ x, y, z, x1, y1, z1 }) => ({
                material, from: { x: cx * 16 + x, y, z: cz * 16 + z }, to: { x: cx * 16 + x1, y: y1, z: cz * 16 + z1 },
            }));
            assert.deepEqual(plan.phases.gravel, physical(NETHER_BLOCK.GRAVEL));
            assert.deepEqual(plan.phases.lava, physical(NETHER_BLOCK.STILL_LAVA));
            controlRigid += baseline.length - plan.phases.gravel.length - plan.phases.lava.length;
            improvedRigid += plan.phases.rigid.length;
            for (const phase of NETHER_WRITE_PHASES) for (const { from, to, material } of plan.phases[phase]) {
                assert(from.x >= cx * 16 && to.x < (cx + 1) * 16 && from.z >= cz * 16 && to.z < (cz + 1) * 16);
                assert(from.y >= 0 && to.y < 128);
                for (let x = from.x; x <= to.x; x++) for (let y = from.y; y <= to.y; y++) for (let z = from.z; z <= to.z; z++) {
                    const i = netherBlockIndex(x - cx * 16, y, z - cz * 16);
                    assert.equal(rebuilt[i], 0);
                    rebuilt[i] = material;
                }
            }
            assert.deepEqual(rebuilt, chunk.blocks);
        }
    }
    assert(improvedRigid < controlRigid, `${improvedRigid} >= ${controlRigid}`);
});
