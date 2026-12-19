import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.file.Files;
import java.nio.file.Path;
import java.io.File;

class Brightness {
    static float[] table(int dimension) throws Exception {
        Class<?> root = Class.forName("xa");
        Method provider = root.getDeclaredMethod("a", int.class);
        provider.setAccessible(true);
        Object value = provider.invoke(null, dimension);
        Path tmp = Files.createTempDirectory("goldenrock-b173-brightness-");
        Class<?> storageClass = Class.forName("fm");
        var sc = storageClass.getDeclaredConstructor(File.class, String.class, boolean.class);
        sc.setAccessible(true);
        Object storage = sc.newInstance(tmp.toFile(), "nether-test", false);
        Class<?> worldClass = Class.forName("fd");
        for (var constructor : worldClass.getDeclaredConstructors()) {
            Class<?>[] params = constructor.getParameterTypes();
            if (params.length != 4 || !params[0].isInstance(storage)
                || params[1] != String.class || params[2] != long.class || params[3] != root) continue;
            constructor.setAccessible(true);
            constructor.newInstance(storage, "nether-test", 1024L, value);
            break;
        }
        for (Field field : root.getDeclaredFields()) {
            if (field.getType() != float[].class) continue;
            field.setAccessible(true);
            float[] data = (float[]) field.get(value);
            if (data == null || data.length != 16) continue;
            if (data[15] > 0.99f) return data;
        }
        throw new IllegalStateException("No initialized light table");
    }
    public static void main(String[] args) throws Exception {
        float[] overworld = table(0);
        float[] nether = table(-1);
        System.out.println("BETA JAVA LEVEL-0 FLOOR overworld=" + overworld[0] + " nether=" + nether[0]);
        if (!(nether[0] > overworld[0])) throw new IllegalStateException("No elevated Nether floor");
    }
}
