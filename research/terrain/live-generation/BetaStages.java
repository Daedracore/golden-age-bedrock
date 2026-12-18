import java.io.*;
import java.nio.file.*;
import java.util.Comparator;
import java.util.Random;

// Black-box calls into an externally supplied, verified b1.7.3 client.
// No Java game code or binary is redistributed. The obfuscated names only bind
// this test harness to the exact version. One tuple: chunk X, Z, three stages.
class BetaStages {
    public static void main(String[] args) throws Exception {
        if (args.length != 2 && args.length != 3 && args.length != 5)
            throw new IllegalArgumentException("seed output.bin [forward|reverse [centerX centerZ]]");
        boolean reverse = args.length >= 3 && args[2].equals("reverse");
        if (args.length >= 3 && !reverse && !args[2].equals("forward"))
            throw new IllegalArgumentException("Expected forward or reverse");
        int centerX = args.length == 5 ? Integer.parseInt(args[3]) : 0;
        int centerZ = args.length == 5 ? Integer.parseInt(args[4]) : 0;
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
                    int x = centerX+i2/5-2, z = centerZ+i2%5-2;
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
