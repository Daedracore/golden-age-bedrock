// Calls the original lookup in the user-supplied pinned Java Beta 1.7.3 jar.
public class BetaBiomes {
    public static void main(String[] args) {
        kd.a();
        for(int t=0;t<=63;t++)for(int h=0;h<=63;h++){
            double a=Math.min(1,(t+0.5)/63),b=Math.min(1,(h+0.5)/63);
            System.out.println("GRBIOME "+a+" "+b+" "+kd.a(a,b).n.toLowerCase(java.util.Locale.ROOT));
        }
    }
}
