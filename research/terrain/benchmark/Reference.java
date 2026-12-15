import java.io.*;
class Reference{
 public static void main(String[] args)throws Exception{
 for(String s:args){
 long seed=Long.parseLong(s);
 fd w=new fd(new fm(new File("tmp"),s,false),s,seed);
 for(int x=-6;x<=5;x++)for(int z=-6;z<=5;z++)w.a(x*16,50,z*16);
 try(var out=new BufferedOutputStream(new FileOutputStream(s+".bin"))){
 for(int x=-64;x<64;x++)for(int z=-64;z<64;z++)for(int y=0;y<128;y++)out.write(w.a(x,y,z));
 }
 }
 }
}
