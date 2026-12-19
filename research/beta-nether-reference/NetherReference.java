import java.io.BufferedOutputStream;
import java.io.DataOutputStream;
import java.lang.reflect.Field;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Comparator;
import java.util.Random;
import java.util.function.Consumer;
import java.util.stream.Stream;

/** A black-box runner for the pinned original b1.7.3 client, not a port of it. */
public final class NetherReference {
    static final int W = 16, H = 128, VOLUME = W * W * H;
    static final int AIR = 0, BEDROCK = 7, NETHERRACK = 87, LAVA = 11;

    record Request(int x, int z) {}

    private final qn raw;
    private final qn complete;
    private final Random surfaceRandom;

    NetherReference(Path storage, long seed) throws Exception {
        fd world = new fd(new fm(storage.toFile(), "nether-oracle", false),
                "nether-oracle", seed, xa.a(-1));
        if (!(world.t.b() instanceof qn)) {
            throw new IllegalStateException("The original client selected a non-Nether provider");
        }
        raw = new qn(world, seed);
        complete = new qn(world, seed);
        // The client keeps the surface/bedrock random source private. Reset it
        // to the normal chunk-local entry seed to sample that individual stage.
        Field field = qn.class.getDeclaredField("h");
        if (field.getType() != Random.class) throw new IllegalStateException("Unexpected RNG field");
        field.setAccessible(true);
        surfaceRandom = (Random) field.get(raw);
    }

    byte[][] capture(Request chunk) {
        byte[] density = new byte[VOLUME];
        raw.a(chunk.x, chunk.z, density);
        byte[] surface = density.clone();
        surfaceRandom.setSeed(341873128712L * chunk.x + 132897987541L * chunk.z);
        raw.b(chunk.x, chunk.z, surface);
        byte[] ready = complete.b(chunk.x, chunk.z).b.clone();
        if (ready.length != VOLUME) throw new IllegalStateException("Unexpected raw chunk size");
        return new byte[][]{density, surface, ready};
    }

    private static void inWorld(long seed, Consumer<NetherReference> consumer) throws Exception {
        Path tmp = Files.createTempDirectory("goldenrock-nether-reference-");
        try {
            consumer.accept(new NetherReference(tmp, seed));
        } finally {
            try (Stream<Path> paths = Files.walk(tmp)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }

    private static void capture(long seed, Request chunk, Path dest) throws Exception {
        Path tmp = Files.createTempDirectory("goldenrock-nether-reference-");
        try {
            var ref = new NetherReference(tmp, seed);
            try (var out = new DataOutputStream(new BufferedOutputStream(Files.newOutputStream(
                    dest, java.nio.file.StandardOpenOption.CREATE_NEW)))) {
                out.writeBytes("GRN1");
                out.writeLong(seed);
                out.writeInt(chunk.x);
                out.writeInt(chunk.z);
                for (byte[] phase : ref.capture(chunk)) out.write(phase);
            }
        } finally {
            try (Stream<Path> paths = Files.walk(tmp)) {
                for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(path);
            }
        }
    }

    private static void verify() throws Exception {
        long[] seeds = {0, -1623774494, 918247736932172523L, -351748306235158001L};
        Request[] chunks = {new Request(0,0), new Request(1,0), new Request(0,1),
                new Request(-1,0), new Request(-3,2), new Request(17,-29), new Request(-101,96)};
        for (long seed : seeds) inWorld(seed, ref -> {
            long[] perBlock = new long[256];
            int lavaMax = -1, minimumRoofBedrock = H, maximumFloorBedrock = -1;
            long caves = 0, surfaceChanges = 0, lavaAt31 = 0;
            byte[][][] prior = new byte[chunks.length][][];
            for (int j=0; j<chunks.length; j++) {
                byte[][] passes = prior[j] = ref.capture(chunks[j]);
                for (int i=0; i<VOLUME; i++) {
                    int y=i % H, raw=passes[0][i]&255, surface=passes[1][i]&255, ready=passes[2][i]&255;
                    ++perBlock[ready];
                    if (raw!=AIR && raw!=LAVA && raw!=NETHERRACK)
                        throw new IllegalStateException("Unexpected base density block " + raw);
                    if ((y==0||y==127) && ready!=BEDROCK) throw new IllegalStateException("Open cap at y="+y);
                    if (raw==LAVA) {
                        lavaMax=Math.max(lavaMax,y);
                        if(y==31) lavaAt31++;
                        if(y>=32) throw new IllegalStateException("Base lava above y=31");
                    }
                    if (ready==BEDROCK) {
                        if(y<64) maximumFloorBedrock=Math.max(maximumFloorBedrock,y);
                        else minimumRoofBedrock=Math.min(minimumRoofBedrock,y);
                    }
                    if(raw!=surface) surfaceChanges++;
                    if(surface!=ready) caves++;
                }
            }
            for (int j=chunks.length-1;j>=0;j--) {
                byte[][] current=ref.capture(chunks[j]);
                for (int phase=0;phase<3;phase++)
                    if(!java.util.Arrays.equals(current[phase],prior[j][phase]))
                        throw new IllegalStateException("Order-dependent sample seed="+seed+" chunk="+chunks[j]+" phase="+phase);
            }
            System.out.printf("NETHER_REFERENCE seed=%d chunks=%d densityLavaMaxY=%d rawLavaAtY31=%d floorMaxY=%d roofMinY=%d surfaceChanges=%d caveChanges=%d materialCounts=%s%n",
                    seed, chunks.length, lavaMax, lavaAt31, maximumFloorBedrock,
                    minimumRoofBedrock, surfaceChanges, caves,
                    java.util.stream.IntStream.range(0, 256).filter(id -> perBlock[id]>0)
                            .mapToObj(id -> id+":"+perBlock[id]).toList());
        });
        System.out.println("NETHER REFERENCE PASS four seeds, seven coordinates, three phase exports, reverse order");
    }

    public static void main(String[] args) throws Exception {
        if(args.length==1 && args[0].equals("--verify")) { verify(); return; }
        if(args.length!=4) throw new IllegalArgumentException("--verify OR SEED CHUNK_X CHUNK_Z OUTPUT");
        long seed;
        try { seed = Long.parseLong(args[0]); } catch (NumberFormatException e) { seed = args[0].hashCode(); }
        capture(seed, new Request(Integer.parseInt(args[1]), Integer.parseInt(args[2])), Path.of(args[3]));
    }
}
