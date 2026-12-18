import java.io.*;
import java.nio.file.*;
import java.util.Comparator;

// Compile against the pinned official Java Beta 1.7.3 client. No game code
// or save is redistributed. Warm population in fixed X-major order.
public class OreReference {
    public static void main(String[] args) throws Exception {
        if(args.length!=5) throw new IllegalArgumentException("seed centerCx centerCz radius output");
        long seed;
        try { seed=Long.parseLong(args[0]); } catch(NumberFormatException e) { seed=args[0].hashCode(); }
        int cx=Integer.parseInt(args[1]), cz=Integer.parseInt(args[2]), radius=Integer.parseInt(args[3]);
        if(radius<1||radius>14) throw new IllegalArgumentException("radius 1–14");
        Path root=Files.createTempDirectory("goldenrock-ore-audit-");
        try {
            fd world=new fd(new fm(root.toFile(),"audit",false),"audit",seed);
            for(int x=cx-radius-2;x<=cx+radius+2;x++)
                for(int z=cz-radius-2;z<=cz+radius+2;z++) world.a(x*16,50,z*16);
            try(var out=new DataOutputStream(new BufferedOutputStream(Files.newOutputStream(
                    Path.of(args[4]),StandardOpenOption.CREATE_NEW)))) {
                out.writeBytes("GRO1");
                out.writeLong(seed);
                out.writeInt(cx);
                out.writeInt(cz);
                out.writeInt(radius);
                for(int x=(cx-radius)*16;x<(cx+radius+1)*16;x++){
                    for(int z=(cz-radius)*16;z<(cz+radius+1)*16;z++){
                        for(int y=0;y<128;y++)out.write(world.a(x,y,z));
                    }
                }
            }
        } finally {
            try(var walk=Files.walk(root)) {
                for(Path p:walk.sorted(Comparator.reverseOrder()).toList())Files.deleteIfExists(p);
            }
        }
    }
}
