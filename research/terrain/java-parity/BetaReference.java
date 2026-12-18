import java.io.*;
import java.nio.file.*;
import java.util.Comparator;

// Reference-only harness for the verified vanilla b1.7.3 client.
// Layout: X, then Z, then Y; 80 x 80 x 128 unsigned block IDs.
class BetaReference {
    public static void main(String[] args) throws Exception {
        if (args.length != 2) throw new IllegalArgumentException("seed output.bin");
        String input = args[0];
        long seed;
        try { seed = Long.parseLong(input); }
        catch (NumberFormatException e) { seed = input.hashCode(); }

        Path root = Files.createTempDirectory("goldenrock-reference-");
        try {
            fd world = new fd(new fm(root.toFile(), "reference", false), "reference", seed);
            br spawn = world.u();
            System.out.printf("%s: seed %d, Java spawn (%d, %d, %d)%n",
                input, seed, spawn.a, spawn.b, spawn.c);
            // Warm the same traversal order in every export; give population a margin.
            for (int cx = -4; cx <= 4; cx++)
                for (int cz = -4; cz <= 4; cz++) world.a(cx * 16, 50, cz * 16);
            try (OutputStream out = new BufferedOutputStream(Files.newOutputStream(
                    Path.of(args[1]), StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE))) {
                for (int x = -32; x < 48; x++)
                    for (int z = -32; z < 48; z++)
                        for (int y = 0; y < 128; y++) out.write(world.a(x, y, z));
            }
        } finally {
            try (var walk = Files.walk(root)) {
                for (Path path : walk.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }
}
