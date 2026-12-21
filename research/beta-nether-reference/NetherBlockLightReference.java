import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Comparator;
import java.util.stream.Stream;

/** A physical-light comparison using the original engine, independent of its render curve. */
public final class NetherBlockLightReference {
    private static final int NETHERRACK = 87;
    private static final int[] EXPECTED = {14, 13, 12, 11, 10, 9, 8, 7, 6, 5};

    private record Chamber(fd world, int baseX, int baseZ) {
        void place(int x, int y, int z, int id) {
            world.f(baseX + x, 84 + y, baseZ + z, id);
            if (world.a(baseX + x, 84 + y, baseZ + z) != id)
                throw new IllegalStateException("Did not place fixture block " + id + " at " + x + "," + y + "," + z);
        }

        void fill(int x1, int y1, int z1, int x2, int y2, int z2, int id) {
            for (int x = x1; x <= x2; x++) for (int y = y1; y <= y2; y++) for (int z = z1; z <= z2; z++)
                place(x, y, z, id);
        }

        void settle() {
            world.a(eb.b, baseX, 84, baseZ, baseX + 15, 91, baseZ + 15);
            for (int i = 0; world.j(); i++) {
                if (i >= 2048) throw new IllegalStateException("Engine light updates did not settle");
            }
        }

        int[] open(eb channel) {
            int[] levels = new int[10];
            for (int i = 0; i < levels.length; i++) {
                int x = baseX + 2 + i;
                if (world.a(x, 87, baseZ + 4) != 0) throw new IllegalStateException("Optical lane is not air");
                levels[i] = world.a(channel, x, 87, baseZ + 4);
            }
            return levels;
        }

        void probe(long seed, String label, int source) {
            fill(1, 1, 1, 14, 6, 7, NETHERRACK);
            fill(2, 2, 2, 13, 5, 6, 0);
            if (source == 11) {
                place(3, 2, 4, NETHERRACK);
                place(2, 2, 3, NETHERRACK);
                place(2, 2, 5, NETHERRACK);
            }
            settle();
            int[] off = open(eb.b);
            float dark = world.c(baseX + 9, 87, baseZ + 4);
            place(2, 2, 4, source);
            settle();
            int[] light = open(eb.b);
            int[] sky = open(eb.a);
            fill(7, 2, 2, 7, 5, 6, NETHERRACK);
            settle();
            int blocked = world.a(eb.b, baseX + 9, 87, baseZ + 4);
            System.out.println("BETA NETHER CHAMBER " + seed + " " + label + " off=" + Arrays.toString(off) +
                    " open=" + Arrays.toString(light) + " sky=" + Arrays.toString(sky) + " blocked=" + blocked +
                    " darkRender=" + dark + " sameAsBedrockProbe=" + Arrays.equals(light, EXPECTED));
            if (Arrays.stream(off).anyMatch(v -> v != 0) || Arrays.stream(sky).anyMatch(v -> v != 0) ||
                    blocked != 0 || light[0] <= 0 || world.a(baseX + 2, 86, baseZ + 4) != source)
                throw new IllegalStateException("Unexpected reference fixture reading for " + label);
        }
    }

    public static void main(String[] args) throws Exception {
        Path tmp = Files.createTempDirectory("goldenrock-beta-physical-light");
        try {
            for (long seed : new long[] {1024, -774131146}) {
                Path path = Files.createDirectory(tmp.resolve(Long.toString(seed)));
                fd world = new fd(new fm(path.toFile(), "block-light", false), "block-light", seed, xa.a(-1));
                int cx = -37;
                for (int i = 0; i < 3; i++) {
                    int cz = 39 + i * 2;
                    for (int x = cx - 2; x <= cx + 2; x++) for (int z = cz - 2; z <= cz + 2; z++)
                        world.c(x, z);
                    new Chamber(world, cx * 16, cz * 16).probe(seed,
                            new String[] {"glowstone", "fire", "lava"}[i], new int[] {89, 51, 11}[i]);
                }
            }
            System.out.println("BETA NETHER PHYSICAL LIGHT PASS");
        } finally {
            try (Stream<Path> paths = Files.walk(tmp)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }
}
