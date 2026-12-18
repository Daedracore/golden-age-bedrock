import java.io.*;
import java.nio.file.*;
import java.util.Comparator;
import java.util.Random;

// Black-box calls into an externally supplied, verified b1.7.3 client.
// No Java game code or binary is redistributed. The obfuscated names only bind
// this test harness to the exact version. One tuple: chunk X, Z, three stages.
class BetaStages {
    public static void main(String[] args) throws Exception {
        if (args.length != 2 && args.length != 3)
            throw new IllegalArgumentException("seed output.bin [reverse]");
        if (args.length == 3 && !args[2].equals("reverse"))
            throw new IllegalArgumentException("Expected reverse");
        boolean reverse = args.length == 3;
        long seed;
        try { seed = Long.parseLong(args[0]); }
        catch (NumberFormatException e) { seed = args[0].hashCode(); }
        Path root = Files.createTempDirectory("goldenrock-stages-");
        try {
            fd world = new fd(new fm(root.toFile(), "reference", false), "reference", seed);
            yf generator = new yf(world, seed);
            var randomField = yf.class.getDeclaredField("j");
            randomField.setAccessible(true);
            Random surfaceRandom = (Random)randomField.get(generator);
            try (var out = new DataOutputStream(new BufferedOutputStream(Files.newOutputStream(
                    Path.of(args[1]), StandardOpenOption.CREATE_NEW)))) {
                out.writeBytes("GRS1");
                out.writeLong(seed);
                out.writeInt(25);
                for (int i = 0; i < 25; i++) {
                    int i2 = reverse ? 24-i : i;
                    int x = i2/5-2, z = i2%5-2;
                    out.writeInt(x);
                    out.writeInt(z);
                    byte[] blocks = new byte[32768];
                    xv climate = world.a();
                    kd[] biomes = climate.a((kd[])null, x*16, z*16, 16, 16);
                    generator.a(x, z, blocks, biomes, climate.a);
                    out.write(blocks);
                    surfaceRandom.setSeed(341873128712L*x + 132897987541L*z);
                    generator.a(x, z, blocks, biomes);
                    out.write(blocks);
                    out.write(generator.b(x, z).b);
                }
            }
        } finally {
            try (var walk = Files.walk(root)) {
                for (Path path : walk.sorted(Comparator.reverseOrder()).toList())
                    Files.deleteIfExists(path);
            }
        }
    }
}
