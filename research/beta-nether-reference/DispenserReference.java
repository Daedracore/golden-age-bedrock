import java.nio.file.*;
import java.lang.reflect.*;
import java.util.*;
import java.util.stream.Stream;
public class DispenserReference {
    private static void probe(Path root, int dimension) throws Exception {
        fd world = new fd(new fm(root.toFile(),"dispenser-oracle",false), "dispenser-oracle", 1024L, xa.a(dimension));
        xq dispenser = (xq) uu.m[23];
        Method dispense = xq.class.getDeclaredMethod("c", fd.class, int.class, int.class, int.class, Random.class);
        dispense.setAccessible(true);
        for (int id : new int[] {325, 326, 327}) {
            int x = 6, y = 97, z = 6;
            for (int dx=-2; dx<=3; dx++) for (int dz=-2; dz<=2; dz++) {
                world.f(x+dx,y-1,z+dz,1);
                world.f(x+dx,y,z+dz,0);
                world.f(x+dx,y+1,z+dz,0);
            }
            world.f(x,y,z,23);
            world.d(x,y,z,5);
            if (world.a(x,y,z) != 23) throw new AssertionError("Dispenser placement " + world.a(x,y,z));
            if (!(world.b(x,y,z) instanceof az box)) throw new AssertionError("No dispenser inventory");
            box.a(0,new iz(id,1,0));
            int before = drops(world,id);
            dispense.invoke(dispenser,world,x,y,z,new Random(1024));
            int change = drops(world,id)-before;
            int front = world.a(x+1,y,z);
            if (front != 0 || change != 1 || box.f_(0) != null) throw new AssertionError("Unexpected bucket result: "+dimension+" "+id+" "+front+" "+change);
            System.out.println("BETA DISPENSER BUCKET dimension="+dimension+" item="+id+" front="+front+" droppedSame="+change);
        }
    }
    private static int drops(fd world,int id) throws Exception {
        Set<hl> items=Collections.newSetFromMap(new IdentityHashMap<>());
        for (Field f : fd.class.getDeclaredFields()) {
            if (!List.class.isAssignableFrom(f.getType())) continue;
            f.setAccessible(true);
            if (f.get(world) instanceof List<?> list)
                for (Object o:list) if (o instanceof hl i && i.a.c==id) items.add(i);
        }
        return items.size();
    }
    public static void main(String[] args) throws Exception {
        Path root=Files.createTempDirectory("gr-original-dispenser-");
        try {
            for (int d : new int[]{0,-1}) probe(Files.createDirectory(root.resolve(""+d)),d);
        } finally {
            try (Stream<Path> paths=Files.walk(root)) {
                for (Path p : paths.sorted(Comparator.reverseOrder()).toList()) Files.deleteIfExists(p);
            }
        }
    }
}
