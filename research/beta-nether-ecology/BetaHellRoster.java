import java.lang.reflect.*;
import java.util.*;

public final class BetaHellRoster {
    public static void main(String[] args) throws Exception {
        Class<?> biome = Class.forName("kd");
        for (Field value : Class.forName("jc").getDeclaredFields()) {
            if (!Modifier.isStatic(value.getModifiers()) || !Map.class.isAssignableFrom(value.getType())) continue;
            value.setAccessible(true);
            var map = (Map<?,?>) value.get(null);
            for (String name : List.of("Ghast", "PigZombie")) if (map.containsKey(name)) System.out.println(name+"="+map.get(name));
        }
        for (Field value : biome.getDeclaredFields()) {
            if (!Modifier.isStatic(value.getModifiers()) || value.getType() != biome) continue;
            value.setAccessible(true);
            Object instance = value.get(null);
            if (instance == null || !containsName(biome, instance, "Hell")) continue;
            for (Field list : biome.getDeclaredFields()) {
                if (!List.class.isAssignableFrom(list.getType())) continue;
                list.setAccessible(true);
                for (Object entry : (List<?>) list.get(instance)) {
                    var fields = new ArrayList<String>();
                    for (Field detail : entry.getClass().getDeclaredFields()) {
                        detail.setAccessible(true);
                        fields.add(detail.getName() + "=" + detail.get(entry));
                    }
                    System.out.println(list.getName() + " " + fields);
                }
            }
        }
    }

    private static boolean containsName(Class<?> type, Object instance, String name) throws Exception {
        for (Field field : type.getDeclaredFields()) {
            if (Modifier.isStatic(field.getModifiers()) || field.getType() != String.class) continue;
            field.setAccessible(true);
            if (name.equals(field.get(instance))) return true;
        }
        return false;
    }
}
