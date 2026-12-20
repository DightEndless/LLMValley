package org.llmvalley.probe;
import android.app.Activity;
import android.os.Bundle;
import android.widget.TextView;
import android.webkit.*;
import java.io.*;
import java.nio.file.Files;
import java.util.zip.*;
import com.sun.jna.*;

public class Main extends Activity {
  static boolean started;
  TextView text;
  File status;
  public void onCreate(Bundle b){
    super.onCreate(b);
    text=new TextView(this);
    text.setGravity(17);
    text.setBackgroundColor(0xffffefd0);
    text.setTextColor(0xff55391e);
    text.setTextSize(22);
    text.setText("拉拉米山谷 · 正在准备测试小镇");
    setContentView(text);
    status=new File(getFilesDir(),"status");
    if(!started){
      started=true;
      status.delete();
      new File(getFilesDir(),"result.json").delete();
      new Thread(null,()->runEngine(),"Valley",8*1024*1024).start();
    }
    poll();
  }
  void runEngine(){
    try{
      File root=getFilesDir(), game=new File(root,"game");
      try(ZipInputStream z=new ZipInputStream(getAssets().open("game.zip"))){
        ZipEntry e;
        byte[] buf=new byte[65536];
        while((e=z.getNextEntry())!=null){
          File f=new File(game,e.getName());
          if(!f.getCanonicalPath().startsWith(game.getCanonicalPath()+"/"))throw new IOException();
          f.getParentFile().mkdirs();
          try(OutputStream out=new FileOutputStream(f)){
            int n;while((n=z.read(buf))>0)out.write(buf,0,n);
          }
        }
      }
      String dir=getApplicationInfo().nativeLibraryDir;
      System.loadLibrary("c++_shared"); System.loadLibrary("node"); Function dlopen=NativeLibrary.getInstance("dl").getFunction("dlopen");
      if(dlopen.invokePointer(new Object[]{dir+"/libnode.so",258})==null)throw new IOException("dlopen libnode");
      Function start=NativeLibrary.getInstance(dir+"/libnode.so").getFunction("_ZN4node5StartEiPPc");
      String[] args={"node",new File(game,"probe.mjs").getPath(),root.getPath(),dir};
      Memory strings=new Memory(8192), argv=new Memory((args.length+1)*Native.POINTER_SIZE);
      argv.clear();
      long off=0;
      for(int i=0;i<args.length;i++){
        strings.setString(off,args[i]);argv.setPointer(i*Native.POINTER_SIZE,strings.share(off));off+=args[i].getBytes().length+1;
      }
      int code=start.invokeInt(new Object[]{args.length,argv});
      android.util.Log.i("ValleyProbe","exit "+code+" "+strings.size());
    }catch(Throwable e){android.util.Log.e("ValleyProbe","startup",e);runOnUiThread(()->text.setText(e.toString()));}
  }
  void poll(){
    if(isDestroyed())return;
    try{
      if(status.exists()){
        String s=new String(Files.readAllBytes(status.toPath()));
        if(s.startsWith("READY http://127.0.0.1:")){
          WebView w=new WebView(this);
          w.getSettings().setJavaScriptEnabled(true);
          w.getSettings().setDomStorageEnabled(true);
          w.getSettings().setAllowFileAccess(false);
          w.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
          });
          setContentView(w);
          w.loadUrl(s.substring(6));return;
        }
        if(!s.startsWith("READY"))text.setText(s);
      }
    }catch(IOException ignored){}
    text.postDelayed(this::poll,500);
  }
}
