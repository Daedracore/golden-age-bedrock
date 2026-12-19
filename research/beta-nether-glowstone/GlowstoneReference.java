import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Comparator;

/** Reads the pinned game in disposable storage; no redistributed world or game code. */
public final class GlowstoneReference {
    private static final int NETHERRACK = 87, GLOWSTONE = 89;
    private static final int RADIUS = 2, CHUNK = 16, H = 128;

    private static int index(int x, int y, int z) {
        return ((x & 15) * CHUNK + (z & 15)) * H + y;
    }

    private static String capture(long seed, int center, boolean reverse) throws Exception {
        Path storage = Files.createTempDirectory("goldenrock-glowstone-reference-");
        try {
            fd world = new fd(new fm(storage.toFile(), "glowstone", false),
                    "glowstone", seed, xa.a(-1));
            qn undecorated = new qn(world, seed);
            int outer = RADIUS + 2;
            for (int i = -outer; i <= outer; ++i) {
                for (int j = -outer; j <= outer; ++j) {
                    int x = center + (reverse ? -i : i), z = reverse ? -j : j;
                    world.a(x * CHUNK, 50, z * CHUNK);
                }
            }
            int count = 0, anchors = 0, atEdge = 0, minY = H, maxY = -1;
            long hash = 0;
            for (int cx = center - RADIUS; cx <= center + RADIUS; ++cx) {
                for (int cz = -RADIUS; cz <= RADIUS; ++cz) {
                    byte[] raw = undecorated.b(cx, cz).b;
                    for (int lx = 0; lx < CHUNK; ++lx)
                        for (int lz = 0; lz < CHUNK; ++lz)
                            for (int y = 0; y < H; ++y) {
                                int x = cx * CHUNK + lx, z = cz * CHUNK + lz;
                                if (world.a(x, y, z) != GLOWSTONE) continue;
                                if (y == 0 || y == H - 1 || raw[index(x, y, z)] != 0) {
                                    throw new IllegalStateException("Glowstone displaced terrain or reached the cap");
                                }
                                count++;
                                hash = hash * 31 + (x * 9_073L + z * 13_049 + y);
                                minY = Math.min(minY, y);
                                maxY = Math.max(maxY, y);
                                if (world.a(x, y + 1, z) == NETHERRACK) anchors++;
                                if (lx == 0 || lx == 15 || lz == 0 || lz == 15) atEdge++;
                            }
                }
            }
            if (count == 0 || anchors == 0 || atEdge == 0) {
                throw new IllegalStateException("Sample did not cover hanging glowstone and boundaries");
            }
            return String.format("blocks=%d ceilingContacts=%d boundaryBlocks=%d height=%d..%d hash=%016x",
                    count, anchors, atEdge, minY, maxY, hash);
        } finally {
            try (var paths = Files.walk(storage)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }

    public static void main(String[] args) throws Exception {
        if (args.length != 0) throw new IllegalArgumentException("No arguments");
        for (long seed : Arrays.asList(1024L, "gargamel".hashCode() + 0L)) {
            int center = seed > 0 ? 4 : -5;
            String forward = capture(seed, center, false);
            if (!forward.equals(capture(seed, center, false))) {
                throw new IllegalStateException("Same request schedule was not reproducible");
            }
            String reverse = capture(seed, center, true);
            System.out.printf("GLOWSTONE_JAVA seed=%d center=%d forward %s; reverse %s; orderSensitive=%b%n",
                    seed, center, forward, reverse, !forward.equals(reverse));
        }
    }
}
