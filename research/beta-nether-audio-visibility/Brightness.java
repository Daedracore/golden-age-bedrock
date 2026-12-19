import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.Arrays;

class Brightness {
    static float[] table(int dimension) throws Exception {
        Class<?> root = Class.forName("xa");
        Method provider = root.getDeclaredMethod("a", int.class);
        provider.setAccessible(true);
        Object value = provider.invoke(null, dimension);
        for (Field field : root.getDeclaredFields()) {
            if (field.getType() != float[].class) continue;
            field.setAccessible(true);
            float[] data = (float[]) field.get(value);
            if (data == null || data.length != 16) continue;
            if (data[15] < 0.99f) {
                // Some provider fields are populated only at world registration.
                Method init = Arrays.stream(value.getClass().getDeclaredMethods())
                    .filter(m -> m.getName().equals("a") && m.getParameterCount() == 0
                        && m.getReturnType() == void.class).findFirst().orElseThrow();
                init.setAccessible(true);
                init.invoke(value);
            }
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
