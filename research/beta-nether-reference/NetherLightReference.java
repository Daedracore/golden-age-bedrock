import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Comparator;
import java.util.Locale;
import java.util.stream.Stream;

/** Reads rendered brightness values from the pinned launcher client; writes no game data. */
public final class NetherLightReference {
    private static float[] curve(Path dir, int id) throws Exception {
        fd world = new fd(new fm(dir.toFile(), "light-oracle", false), "light-oracle", 1024L, xa.a(id));
        xa provider = world.t;
        for (Field field : xa.class.getDeclaredFields()) {
            if (field.getType() != float[].class) continue;
            field.setAccessible(true);
            if (!(field.get(provider) instanceof float[] table) || table.length != 16) continue;
            boolean monotonic = true;
            for (int i = 1; i < table.length; i++) monotonic &= table[i] > table[i - 1];
            if (monotonic && Math.abs(table[15] - 1f) < 1e-6f) return table.clone();
        }
        throw new IllegalStateException("No usable provider light curve for " + id);
    }

    public static void main(String[] args) throws Exception {
        Path tmp = Files.createTempDirectory("goldenrock-light-oracle");
        try {
            float[] overworld = curve(Files.createDirectory(tmp.resolve("overworld")), 0);
            float[] nether = curve(Files.createDirectory(tmp.resolve("nether")), -1);
            System.out.println("BETA_1_7_3_OVERWORLD_BRIGHTNESS " + Arrays.toString(overworld));
            System.out.println("BETA_1_7_3_NETHER_BRIGHTNESS " + Arrays.toString(nether));
            if (!(nether[0] > overworld[0] && nether[0] > 0))
                throw new IllegalStateException("Nether renderer has no higher floor");
            for (int i = 0; i < 16; i++) {
                float darkness = 1f - i / 15f;
                float normalized = (1f - darkness) / (1f + 3f * darkness);
                float wanted = nether[0] + (1f - nether[0]) * normalized;
                if (Math.abs(nether[i] - wanted) > 1e-6f)
                    throw new IllegalStateException("Unexpected Nether render curve at " + i);
            }
            System.out.printf(Locale.ROOT, "BETA_NETHER_RENDER_FLOOR_PASS Nether %.5f Overworld %.5f%n",
                    nether[0], overworld[0]);
        } finally {
            try (Stream<Path> paths = Files.walk(tmp)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }
}
