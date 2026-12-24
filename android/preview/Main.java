package org.llmvalley.preview;

import android.app.*;
import android.os.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.file.*;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.zip.*;
import com.sun.jna.*;

public class Main extends Activity {
  static final String SESSION=UUID.randomUUID().toString();
  static final ExecutorService writer=Executors.newSingleThreadExecutor();
  static boolean started;
  static volatile String failure;
  WebView game,splash;
  final Documents documents=new Documents(this);
  protected void onActivityResult(int request,int result,android.content.Intent data){
    super.onActivityResult(request,result,data);
    if(request==Documents.CREATE||request==Documents.OPEN)documents.result(request,result,data);
  }
  FrameLayout root;
  boolean ready,closing,foreground;
  File status;
  long deadline;

  protected void onNewIntent(android.content.Intent intent){
    super.onNewIntent(intent);
    if(android.content.Intent.ACTION_MAIN.equals(intent.getAction()) && Companion.marker(this).isFile())
      startActivity(new android.content.Intent(this,Companion.class));
  }
  public void onCreate(Bundle b){
    super.onCreate(b);
    root=new FrameLayout(this);
    root.setBackgroundColor(0xfffff8dc);
    setContentView(root);
    if(b==null && !started && Companion.marker(this).isFile())
      startActivity(new android.content.Intent(this,Companion.class));
    if(Build.VERSION.SDK_INT>=30){
      WindowInsetsController bars=getWindow().getInsetsController();
      if(bars!=null){
        bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        bars.hide(WindowInsets.Type.statusBars());
      }
    }
    root.setOnApplyWindowInsetsListener((v,i)->{
      if(Build.VERSION.SDK_INT>=30){
        android.graphics.Insets a=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
        v.setPadding(a.left,a.top,a.right,a.bottom);
      }else v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
      return i;
    });
    splash=new WebView(this);
    splash.resumeTimers();
    splash.setBackgroundColor(0xfffff8dc);
    splash.getSettings().setJavaScriptEnabled(true);
    root.addView(splash);
    splash.loadUrl("file:///android_asset/start.html");
    status=new File(getFilesDir(),"status");
    if(!started){
      started=true;
      status.delete();
      new File(getFilesDir(),"checkpoint").delete();
      new Thread(null,()->runEngine(),"Valley",8*1024*1024).start();
    }
    deadline=SystemClock.elapsedRealtime()+90000;
    poll();
  }

  File install() throws Exception{
    long update=getPackageManager().getPackageInfo(getPackageName(),0).lastUpdateTime;
    File game=new File(getFilesDir(),"bundle-"+update);
    File marker=new File(game,".complete");
    if(marker.isFile())return game;
    try(ZipInputStream zip=new ZipInputStream(getAssets().open("game.zip"))){
      byte[] buf=new byte[65536];
      ZipEntry e;
      while((e=zip.getNextEntry())!=null){
        File f=new File(game,e.getName());
        if(!f.getCanonicalPath().startsWith(game.getCanonicalPath()+"/"))throw new IOException();
        f.getParentFile().mkdirs();
        try(OutputStream out=new FileOutputStream(f)){
          int n;while((n=zip.read(buf))>0)out.write(buf,0,n);
        }
      }
    }
    marker.createNewFile();
    for(File f:getFilesDir().listFiles()){
      if(!f.equals(game)&&f.getName().matches("bundle-[0-9]+"))discard(f);
    }
    return game;
  }
  void discard(File f){
    if(f.isDirectory()&&!Files.isSymbolicLink(f.toPath())){
      File[] files=f.listFiles();
      if(files!=null)for(File child:files)discard(child);
    }
    f.delete();
  }
  void runEngine(){
    try{
      File game=install();
      String dir=getApplicationInfo().nativeLibraryDir;
      System.loadLibrary("c++_shared");
      System.loadLibrary("node");
      Function start=NativeLibrary.getInstance(dir+"/libnode.so").getFunction("_ZN4node5StartEiPPc");
      String[] args={"node",new File(game,"engine.mjs").getPath(),getFilesDir().getPath(),dir,SESSION};
      Memory strings=new Memory(8192), argv=new Memory((args.length+1)*Native.POINTER_SIZE);
      argv.clear();
      long off=0;
      for(int i=0;i<args.length;i++){
        strings.setString(off,args[i]);argv.setPointer(i*Native.POINTER_SIZE,strings.share(off));off+=args[i].getBytes().length+1;
      }
      start.invokeInt(new Object[]{args.length,argv});
      failure="引擎已停止";
      strings.close();
    }catch(Throwable e){failure=e.getClass().getSimpleName();}
  }
  void poll(){
    if(isDestroyed()||isFinishing())return;
    if(SystemClock.elapsedRealtime()>deadline)failure="启动超时";
    try{
      if(status.exists()){
        String s=new String(Files.readAllBytes(status.toPath()));
        if(s.matches("READY [0-9]+")){
          open("http://127.0.0.1:"+s.substring(6)+"/");return;
        }
        if(s.startsWith("ERROR"))failure=s;
      }
    }catch(IOException ignored){}
    if(failure!=null){problem(failure);return;}
    root.postDelayed(this::poll,200);
  }
  void problem(String reason){
    if(!isDestroyed()&&!isFinishing())new AlertDialog.Builder(this).setTitle("山谷未能启动")
      .setMessage(reason+"。请检查存储空间后重新打开。").setCancelable(false)
      .setPositiveButton("退出",(d,i)->exit()).show();
  }
  void open(String origin){
    splash.evaluateJavascript("stage(1)",null);
    game=new WebView(this);
    WebSettings settings=game.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
    game.setWebViewClient(new WebViewClient(){
      public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){
        if(r.isForMainFrame()&&r.hasGesture()&&"https://github.com/DightEndless/LLMValley/releases/latest".equals(r.getUrl().toString())){
          try{startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,r.getUrl()));}
          catch(android.content.ActivityNotFoundException e){Toast.makeText(Main.this,"未找到浏览器",Toast.LENGTH_SHORT).show();}
          return true;
        }
        return !r.getUrl().toString().startsWith(origin);
      }
      public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
        String host=r.getUrl().getHost();
        if("127.0.0.1".equals(host)&&!r.getUrl().toString().startsWith(origin))
          return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
        return null;
      }
      public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
        if(r.isForMainFrame())problem("本机连接失败");
      }
      public void onPageFinished(WebView v,String url){
        if(!url.startsWith(origin))return;
        documents.connect(v,origin);
        if(!ready){splash.evaluateJavascript("stage(2)",null);reveal();}
      }
    });
    root.addView(game,0);
    CookieManager.getInstance().setCookie(origin,"valley="+SESSION+"; HttpOnly; SameSite=Strict; Path=/",ok->{
      if(ok)game.loadUrl(origin);else problem("无法建立本机会话");
    });
    root.postDelayed(this::checkStartup,15000);
  }
  void checkStartup(){
    if(ready||isDestroyed()||isFinishing())return;
    game.evaluateJavascript("!!localStorage.getItem('ai_town_api_base')",remote->{
      if(ready||isDestroyed())return;
      if(!"true".equals(remote)){
        root.postDelayed(()->{if(!ready)problem("载入超时");},45000);
        return;
      }
      new AlertDialog.Builder(this).setTitle("服务器尚未响应")
        .setMessage("可继续等待，或断开连接并清除本机记住的地址和令牌。服务器上的小镇不受影响。")
        .setCancelable(false)
        .setNegativeButton("继续等待",(d,i)->root.postDelayed(this::checkStartup,15000))
        .setPositiveButton("返回本机",(d,i)->game.evaluateJavascript(
          "localStorage.removeItem('ai_town_api_base');localStorage.removeItem('ai_town_api_token');location.reload()",null)).show();
    });
  }
  void reveal(){
    if(ready||isDestroyed())return;
    game.evaluateJavascript("document.documentElement.dataset.valleyReady==='true' ",v->{
      if(!"true".equals(v)){root.postDelayed(this::reveal,150);return;}
      ready=true;
      splash.animate().alpha(0).setDuration(300).withEndAction(()->{root.removeView(splash);splash.destroy();}).start();
      game.requestFocus();
      if(!foreground)checkpoint(false);
    });
  }
  public void onBackPressed(){
    if(closing)return;
    if(!ready){if(game==null)exit();else ask();return;}
    game.evaluateJavascript("window.valleyBack?.()",v->{if(!"true".equals(v))ask();});
  }
  int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
  android.graphics.drawable.GradientDrawable panel(int color){
    android.graphics.drawable.GradientDrawable bg=new android.graphics.drawable.GradientDrawable();
    bg.setColor(color);bg.setCornerRadius(dp(10));bg.setStroke(dp(2),0xff805638);return bg;
  }
  TextView label(String text,int size,int color){
    TextView v=new TextView(this);v.setText(text);v.setTextSize(size);v.setTextColor(color);v.setGravity(Gravity.CENTER);
    return v;
  }
  void ask(){
    if(!ready){options(false);return;}
    game.evaluateJavascript("!localStorage.getItem('ai_town_api_base')&&!document.body.classList.contains('title-active')",result->{
      if(!"true".equals(result)){options(false);return;}
      Life.command(this,"status",(state,error)->{
        if(foreground&&!closing)options(error.isEmpty()&&state.optBoolean("started"));
      });
    });
  }
  void beginLife(){
    if(!foreground||closing)return;
    if(Build.VERSION.SDK_INT>=33&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0){
      requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},74);return;
    }
    if(!Life.available(this)){
      Toast.makeText(this,"请先在系统设置中允许「后台生活」通知。",Toast.LENGTH_LONG).show();return;
    }
    try{startForegroundService(new android.content.Intent(this,Life.class).setAction("begin"));}
    catch(RuntimeException e){Toast.makeText(this,"系统未允许启动后台服务。",Toast.LENGTH_LONG).show();}
  }
  public void onRequestPermissionsResult(int request,String[] names,int[] grants){
    super.onRequestPermissionsResult(request,names,grants);
    if(request!=74)return;
    if(grants.length>0&&grants[0]==0)beginLife();
    else Toast.makeText(this,"未开启后台生活，离开应用时仍会暂停。",Toast.LENGTH_LONG).show();
  }
  void options(boolean local){
    Dialog d=new Dialog(this);
    d.requestWindowFeature(Window.FEATURE_NO_TITLE);
    LinearLayout box=new LinearLayout(this);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setGravity(Gravity.CENTER);
    box.setBackground(panel(0xfffff1d5));box.setPadding(dp(16),dp(12),dp(16),dp(12));
    ImageView icon=new ImageView(this);
    icon.setImageResource(getResources().getIdentifier("sprout","drawable",getPackageName()));
    box.addView(icon,dp(44),dp(44));
    TextView title=label(local?"离开小镇？":"退出拉拉米山谷？",19,0xff50351e);
    title.setTypeface(null,1);title.setPadding(0,dp(8),0,dp(6));box.addView(title);
    TextView info=label(local?"后台生活会保持当前运行或暂停状态。\n使用在线模型时仍可能产生费用。":"本机小镇会保存进度并停止运行。\n远程小镇不受影响。",14,0xff79563c);
    info.setPadding(0,0,0,dp(18));box.addView(info);
    if(local){
      Button life=new Button(this);
      life.setText("后台生活");life.setTextSize(16);life.setTextColor(0xfffff7e5);
      life.setBackground(panel(0xff346954));
      LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(48));
      lp.setMargins(dp(4),0,dp(4),dp(8));
      box.addView(life,lp);
      life.setOnClickListener(v->{d.dismiss();beginLife();});
    }
    LinearLayout row=new LinearLayout(this);
    for(int i=0;i<2;i++){
      Button button=new Button(this);
      button.setText(i==0?"取消":"保存并退出");
      button.setTextSize(15);button.setTextColor(i==0||local?0xff543922:0xfffff7e5);
      button.setBackground(panel(i==0?0xfffff9ea:local?0xfff3d29b:0xff346954));
      LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(48),1);
      lp.setMargins(dp(4),0,dp(4),0);
      row.addView(button,lp);
      final boolean quit=i==1;
      button.setOnClickListener(v->{d.dismiss();if(quit)checkpoint(true);});
    }
    box.addView(row,-1,-2);
    d.setContentView(box);
    d.getWindow().setBackgroundDrawableResource(android.R.color.transparent);
    d.show();
    d.getWindow().setLayout(Math.min(dp(380),root.getWidth()-dp(24)),-2);
  }
  void checkpoint(boolean quit){
    if(closing)return;
    if(quit){
      closing=true;
      getWindow().addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE);
    }
    Life.command(this,"save",(state,error)->{
      if(isDestroyed())return;
      if(quit&&error.isEmpty()){exit();return;}
      if(quit){closing=false;getWindow().clearFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE);}
      if(!error.isEmpty())new AlertDialog.Builder(this).setTitle("存档未完成").setMessage(error).setPositiveButton("返回",null).show();
    });
  }
  void exit(){
    closing=true;
    finishAndRemoveTask();
    android.os.Process.killProcess(android.os.Process.myPid());
  }
  protected void onStart(){
    super.onStart();foreground=true;Life.visible=this;
    if(Life.active){
      Life.active=false;
      stopService(new android.content.Intent(this,Life.class));
    }
    if(game!=null){game.resumeTimers();game.onResume();}
  }
  protected void onStop(){
    foreground=false;
    if(Life.visible==this)Life.visible=null;
    if(game!=null){
      game.onPause();
      if(ready)game.pauseTimers();
    }
    if(ready&&!closing&&!Life.active)checkpoint(false);
    super.onStop();
  }
  protected void onDestroy(){if(game!=null)game.destroy();super.onDestroy();}
}
