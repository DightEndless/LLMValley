package org.llmvalley.preview;

import android.app.Activity;
import android.os.Bundle;
import android.hardware.Camera;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import android.net.Uri;
import com.google.zxing.*;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;

public final class Companion extends Activity implements SurfaceHolder.Callback {
  private static boolean initialized;
  private SurfaceView surface;
  private TextView note;
  private Camera camera;
  private WebView viewer;
  static java.io.File marker(Activity host){
    return new java.io.File(host.getNoBackupFilesDir(),"resume-companion");
  }
  private void forget(){
    marker(this).delete();
    getSharedPreferences("remote",0).edit().clear().apply();
  }
  private boolean active,ready;
  private final java.util.concurrent.ExecutorService decoder=java.util.concurrent.Executors.newSingleThreadExecutor();

  protected void onCreate(Bundle state){
    if(!initialized){WebView.setDataDirectorySuffix("companion");initialized=true;}
    super.onCreate(state);
    FrameLayout frame=new FrameLayout(this);
    frame.setBackgroundColor(0xff163933);
    getWindow().setStatusBarColor(0xff163933);
    getWindow().getDecorView().setSystemUiVisibility(0);
    surface=new SurfaceView(this);
    frame.addView(surface);
    note=new TextView(this);
    note.setText("请扫描自己电脑上的山谷配对码");
    note.setTextColor(0xffffffff);
    note.setBackgroundColor(0xcc163933);
    note.setTextSize(17);
    note.setGravity(Gravity.CENTER);
    note.setPadding(20,32,20,32);
    frame.addView(note,new FrameLayout.LayoutParams(-1,-2,Gravity.CENTER_HORIZONTAL|Gravity.BOTTOM));
    frame.setOnApplyWindowInsetsListener((v,i)->{v.setPadding(0,i.getSystemWindowInsetTop(),0,i.getSystemWindowInsetBottom());return i;});
    setContentView(frame);
    String last=getSharedPreferences("remote",0).getString("origin","");
    if(validOrigin(last) && paired(last)){
      open(last+(last.startsWith("https:")?"?phone=1&quick=1":"?phone=1"));
      return;
    }
    forget();
    scanner();
  }
  private void scanner(){
    surface.setVisibility(View.VISIBLE);
    note.setVisibility(View.VISIBLE);
    surface.getHolder().addCallback(this);
    ready=surface.getHolder().getSurface().isValid();
    start();
    if(!allowed())requestPermissions(new String[]{"android.permission.CAMERA"},1);
  }
  private boolean allowed(){return checkSelfPermission("android.permission.CAMERA")==0;}
  public void onRequestPermissionsResult(int code,String[] permissions,int[] grants){
    if(allowed())start();
    else note.setText("扫码需要相机权限，请授权后返回重试");
  }
  public void surfaceCreated(SurfaceHolder h){ready=true;start();}
  public void surfaceDestroyed(SurfaceHolder h){ready=false;release();}
  public void surfaceChanged(SurfaceHolder h,int f,int w,int height){release();start();}
  protected void onResume(){super.onResume();active=true;if(viewer!=null)viewer.onResume();else start();}
  protected void onPause(){active=false;release();if(viewer!=null)viewer.onPause();super.onPause();}
  protected void onDestroy(){
    decoder.shutdownNow();
    destroyViewer();
    super.onDestroy();
  }
  private void release(){
    if(camera!=null){camera.setOneShotPreviewCallback(null);camera.release();camera=null;}
  }
  private void start(){
    if(!active||!ready||!allowed()||camera!=null||viewer!=null)return;
    try{
      int id=0;
      Camera.CameraInfo info=new Camera.CameraInfo();
      for(;id<Camera.getNumberOfCameras();id++){
        Camera.getCameraInfo(id,info);
        if(info.facing==Camera.CameraInfo.CAMERA_FACING_BACK)break;
      }
      camera=Camera.open(id);
      camera.setDisplayOrientation((info.orientation+360-getWindowManager().getDefaultDisplay().getRotation()*90)%360);
      Camera.Parameters p=camera.getParameters();
      if(p.getSupportedFocusModes().contains("continuous-picture"))p.setFocusMode("continuous-picture");
      camera.setParameters(p);
      camera.setPreviewDisplay(surface.getHolder());
      camera.startPreview();
      scan(camera);
    }catch(Exception e){release();note.setText("无法打开后置相机，请返回后重试");}
  }
  private void scan(Camera source){
    if(source!=camera)return;
    source.setOneShotPreviewCallback((data,c)->{
      if(c!=camera)return;
      Camera.Size size=c.getParameters().getPreviewSize();
      decoder.execute(()->{
        String value=null;
        try{
          LuminanceSource y=new PlanarYUVLuminanceSource(data,size.width,size.height,0,0,size.width,size.height,false);
          value=new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(y))).getText();
        }catch(ReaderException|RuntimeException ignored){}
        final String url=value;
        runOnUiThread(()->{
          if(camera!=c)return;
          if(url!=null&&valid(url)){release();open(url);return;}
          if(url!=null)note.setText("这不是山谷配对码，请重新扫码");
          surface.postDelayed(()->scan(c),160);
        });
      });
    });
  }
  static boolean valid(String url){
    return url.matches(".+/join#[a-f0-9]{36}") && validOrigin(url.substring(0,url.lastIndexOf('/')+1));
  }
  private static boolean validOrigin(String origin){
    String url=origin;
    if(!url.matches("(https://[a-z0-9-]{1,63}\\.trycloudflare\\.com|http://(10\\.[0-9]+|192\\.168|172\\.(1[6-9]|2[0-9]|3[01]))\\.[0-9]+\\.[0-9]+:[1-9][0-9]{3,4})/"))return false;
    if(url.startsWith("https:"))return true;
    Uri u=Uri.parse(url);
    for(String octet:u.getHost().split("\\."))if(!octet.matches("0|[1-9][0-9]?|1[0-9]{2}|2[0-4][0-9]|25[0-5]"))return false;
    return u.getPort()>=1024&&u.getPort()<=65535;
  }
  private boolean paired(String origin){
    String cookies=CookieManager.getInstance().getCookie(origin);
    return cookies!=null && java.util.regex.Pattern.compile("(?:^|; *)valleyPhone=[a-f0-9]{48}(?:;|$)").matcher(cookies).find();
  }
  private void destroyViewer(){
    WebView old=viewer;
    viewer=null;
    if(old!=null){((ViewGroup)old.getParent()).removeView(old);old.destroy();}
  }
  private boolean alert;
  private void problem(WebView v,boolean expired){
    if(viewer!=v||alert||isFinishing())return;
    alert=true;
    if(expired)forget();
    android.app.AlertDialog.Builder dialog=new android.app.AlertDialog.Builder(this)
      .setMessage(expired?"配对已失效，请在电脑上生成新二维码。":"暂时连不上电脑，请检查网络后重试。")
      .setNegativeButton("返回本地游戏",(d,i)->finish())
      .setNeutralButton("重新扫码",(d,i)->{
        alert=false;forget();destroyViewer();recreate();
      }).setOnCancelListener(d->finish());
    if(!expired)dialog.setPositiveButton("重试",(d,i)->{alert=false;v.reload();});
    dialog.show();
  }
  public void onBackPressed(){
    if(viewer==null){finish();return;}
    new android.app.AlertDialog.Builder(this).setMessage("返回本地游戏？")
      .setPositiveButton("返回并保留连接",(d,i)->finish())
      .setNeutralButton("忘记连接",(d,i)->{
        forget();CookieManager.getInstance().removeAllCookies(null);finish();
      }).setNegativeButton("取消",null).show();
  }
  private void open(String url){
    String origin=url.substring(0,url.indexOf('/',8)+1);
    viewer=new WebView(this);
    WebSettings s=viewer.getSettings();
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    viewer.setWebViewClient(new WebViewClient(){
      public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return !r.getUrl().toString().startsWith(origin);}
      public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){
        return r.getUrl().toString().startsWith(origin)?null:new WebResourceResponse("text/plain","utf-8",null);
      }
      public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){
        if(r.isForMainFrame())problem(v,false);
      }
      public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse response){
        if(r.isForMainFrame())problem(v,response.getStatusCode()==403 && "expired".equals(response.getResponseHeaders().get("X-Valley-Pairing")));
      }
      public void onPageStarted(WebView v,String page,android.graphics.Bitmap icon){
        if(v!=viewer||alert||!page.startsWith(origin+"?phone=1")||!paired(origin))return;
        CookieManager.getInstance().flush();
        getSharedPreferences("remote",0).edit().putString("origin",origin).apply();
        try{marker(Companion.this).createNewFile();}catch(java.io.IOException ignored){}
      }
    });
    ((FrameLayout)surface.getParent()).addView(viewer);
    surface.setVisibility(View.GONE);
    note.setVisibility(View.GONE);
    viewer.loadUrl(url);
  }
}
