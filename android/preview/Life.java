package org.llmvalley.preview;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.os.*;
import android.widget.*;
import android.view.Gravity;
import java.io.File;
import java.nio.file.*;
import java.util.UUID;
import java.util.function.BiConsumer;
import org.json.*;

public class Life extends Service {
  static final String CHANNEL="town-life";
  static final int ID=74;
  static boolean active;
  static Main visible;
  final Handler handler=new Handler(Looper.getMainLooper());
  final Runnable tick=()->update("status");
  boolean saving,ended;
  String issue;
  JSONObject last;
  NotificationManager manager;

  static void command(Context ctx,String action,BiConsumer<JSONObject,String> callback){
    File dir=ctx.getFilesDir();
    Main.writer.execute(()->{
      JSONObject result=null;
      String message="小镇响应超时，请重试。";
      try{
        String id=UUID.randomUUID().toString();
        File ack=new File(dir,"ack-"+id),temp=new File(dir,"pending");
        Files.write(temp.toPath(),(id+":"+action).getBytes());
        Files.move(temp.toPath(),new File(dir,"checkpoint").toPath(),StandardCopyOption.REPLACE_EXISTING);
        for(int i=0;i<120;i++){
          Thread.sleep(100);
          if(ack.exists()){
            result=new JSONObject(new String(Files.readAllBytes(ack.toPath())));
            ack.delete();
            message=result.optString("error","");
            break;
          }
        }
      }catch(Exception e){message="无法读取小镇状态，请检查剩余空间。";}
      JSONObject data=result;
      String error=message;
      new Handler(Looper.getMainLooper()).post(()->callback.accept(data,error));
    });
  }
  static boolean available(Context c){
    NotificationManager m=c.getSystemService(NotificationManager.class);
    m.createNotificationChannel(new NotificationChannel(CHANNEL,"后台生活",NotificationManager.IMPORTANCE_LOW));
    return m.areNotificationsEnabled()&&m.getNotificationChannel(CHANNEL).getImportance()!=0;
  }
  public IBinder onBind(Intent i){return null;}
  public void onCreate(){
    super.onCreate();
    manager=getSystemService(NotificationManager.class);
  }
  public int onStartCommand(Intent intent,int flags,int id){
    String action=intent==null?"":intent.getAction();
    if("begin".equals(action)){
      try{
        startForeground(ID,notice());
        if(visible==null||!visible.moveTaskToBack(true))throw new IllegalStateException();
        active=true;
        update("status");
      }catch(RuntimeException e){
        active=false;
        stopSelf();
        Toast.makeText(this,"无法开始后台生活，请检查通知权限。",Toast.LENGTH_LONG).show();
      }
    }else if(!active||ended)stopSelf();
    else if(!saving){
      if("exit".equals(action)||"dismiss".equals(action))finishTown("exit".equals(action));
      else if("pause".equals(action)||"resume".equals(action))update(action);
    }
    return START_NOT_STICKY;
  }
  void finishTown(boolean quit){
    saving=true;
    handler.removeCallbacks(tick);
    issue="正在保存进度…";
    manager.notify(ID,notice());
    command(this,"save",(data,error)->{
      if(ended||!active)return;
      saving=false;
      if(error.isEmpty()){
        active=false;
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
        if(quit&&visible==null){
          for(ActivityManager.AppTask t:getSystemService(ActivityManager.class).getAppTasks())t.finishAndRemoveTask();
          android.os.Process.killProcess(android.os.Process.myPid());
        }
      }else{
        issue=error;
        manager.notify(ID,notice());
      }
    });
  }
  void update(String action){
    handler.removeCallbacks(tick);
    command(this,action,(state,error)->{
      if(ended||!active||saving)return;
      if(!available(this)||error.isEmpty()&&!state.optBoolean("started")){
        finishTown(false);return;
      }
      issue=error.isEmpty()?null:error;
      if(issue==null)last=state;
      manager.notify(ID,notice());
      handler.removeCallbacks(tick);
      handler.postDelayed(tick,12000);
    });
  }
  public void onDestroy(){
    ended=true;
    handler.removeCallbacks(tick);
    if(active){
      active=false;
      if(visible==null&&!saving)command(this,"save",(s,e)->{});
    }
    super.onDestroy();
  }
  PendingIntent control(String action){
    return PendingIntent.getService(this,0,new Intent(this,Life.class).setAction(action),PendingIntent.FLAG_IMMUTABLE);
  }
  // Tiny seasonal landscape drawn at native pixel scale, independent of WebGL.
  Bitmap scene(String season,String weather,boolean night){
    Bitmap b=Bitmap.createBitmap(32,32,Bitmap.Config.ARGB_8888);
    Canvas c=new Canvas(b);
    Paint p=new Paint();
    boolean wet=weather.equals("rain")||weather.equals("storm"),snow=weather.equals("snow");
    int leaf=season.equals("autumn")?0xffdf7836:season.equals("winter")?0xffcee6ed:season.equals("summer")?0xff388b65:0xff87b94e;
    c.drawColor(night?0xff26375a:wet?0xff7293a6:0xff89cde3);
    p.setColor(night?0xffffefcb:0xffffd369);
    c.drawCircle(23,8,4,p);
    p.setColor(0xff467966);
    for(int x=0;x<32;x++)c.drawRect(x,13+Math.abs(x%15-7),x+1,28,p);
    p.setColor(snow?0xfff4f8fa:leaf);c.drawRect(0,23,32,32,p);
    p.setColor(0xff68412d);c.drawRect(5,16,8,26,p);
    p.setColor(leaf);c.drawRect(2,10,11,20,p);c.drawRect(4,7,9,11,p);
    p.setColor(0xffffe1a1);c.drawRect(13,18,27,26,p);
    p.setColor(0xffb6492f);
    for(int i=0;i<8;i++)c.drawRect(19-i,11+i,21+i,12+i,p);
    p.setColor(0xff633e32);c.drawRect(16,21,19,26,p);c.drawRect(22,20,25,23,p);
    if(wet||snow){
      p.setColor(0xffeefaff);
      for(int i=0;i<17;i++)c.drawRect(i*13%32,i*7%24,i*13%32+1,i*7%24+(wet?3:1),p);
    }
    return Bitmap.createScaledBitmap(b,128,128,false);
  }
  // Some Android skins hide all notification actions in the compact view.
  public static class Controls extends Activity {
    int dp(int n){return Math.round(n*getResources().getDisplayMetrics().density);}
    LinearLayout box;
    TextView title;
    protected void onCreate(Bundle state){
      super.onCreate(state);
      if(!active){finish();return;}
      box=new LinearLayout(this);
      box.setOrientation(LinearLayout.VERTICAL);
      box.setPadding(dp(18),dp(18),dp(18),dp(18));
      box.setBackgroundColor(0xffffefd1);
      title=new TextView(this);
      title.setTextColor(0xff54371e);
      title.setGravity(Gravity.CENTER);
      title.setTextSize(18);
      title.setText("正在读取小镇状态…");
      box.addView(title,-1,-2);
      ScrollView scroll=new ScrollView(this);
      scroll.addView(box);
      setContentView(scroll);
      getWindow().setLayout(Math.min(dp(360),getResources().getDisplayMetrics().widthPixels-dp(30)),-2);
      command(this,"status",(s,error)->{
        if(!active||isFinishing()||isDestroyed()){finish();return;}
        if(!error.isEmpty())title.setText(error);
        else{
          title.setText(s.optString("town")+" · 第 "+s.optInt("day")+" 天  "+s.optString("clock"));
          TextView list=new TextView(this);
          list.setTextColor(0xff705032);
          list.setGravity(Gravity.CENTER);
          list.setPadding(0,dp(8),0,dp(6));
          JSONArray people=s.optJSONArray("residents");
          if(people!=null)for(int i=0;i<people.length();i++)list.append((i==0?"":"\n")+people.optString(i));
          box.addView(list,-1,-2);
          if(s.optBoolean("started")&&!s.optBoolean("review")&&!s.optBoolean("settling")){
            boolean running=s.optBoolean("running");
            button(running?"暂停小镇":"恢复小镇",running?"pause":"resume");
          }
        }
        button("回到山谷","home");
        button("保存并退出","exit");
      });
    }
    void button(String label,String action){
      Button b=new Button(this);
      b.setText(label);
      b.setTextSize(16);
      boolean primary="home".equals(action);
      b.setTextColor(primary?0xfffff7e5:0xff54371e);
      android.graphics.drawable.GradientDrawable bg=new android.graphics.drawable.GradientDrawable();
      bg.setCornerRadius(dp(8));bg.setStroke(dp(1),0xff805638);bg.setColor(primary?0xff346954:0xfffff8e9);
      b.setBackground(bg);
      LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(48));lp.topMargin=dp(8);
      box.addView(b,lp);
      b.setOnClickListener(v->{
        if(active){
          if(primary)startActivity(new Intent(this,Main.class));
          else startService(new Intent(this,Life.class).setAction(action));
        }
        finish();
      });
    }
  }
  Notification notice(){
    PendingIntent home=PendingIntent.getActivity(this,0,new Intent(this,Main.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE);
    PendingIntent controls=PendingIntent.getActivity(this,1,new Intent(this,Controls.class)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE);
    Notification.Builder b=new Notification.Builder(this,CHANNEL)
      .setSmallIcon(getResources().getIdentifier("sprout","drawable",getPackageName()))
      .setColor(0xff346954).setVisibility(Notification.VISIBILITY_PRIVATE)
      .setOngoing(true).setOnlyAlertOnce(true).setShowWhen(false)
      .setContentIntent(controls).setDeleteIntent(control("dismiss"));
    if(Build.VERSION.SDK_INT>=31)b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
    if(last==null)b.setContentTitle("拉拉米山谷").setContentText("正在读取小镇状态…");
    else{
      String season=last.optString("season"),clock=last.optString("clock"),weather=last.optString("weather");
      String date=season.equals("spring")?"春":season.equals("summer")?"夏":season.equals("autumn")?"秋":"冬";
      String sky=weather.equals("rain")?"雨":weather.equals("snow")?"雪":weather.equals("storm")?"雷雨":weather.equals("cloudy")?"多云":"晴";
      boolean running=last.optBoolean("running"),review=last.optBoolean("review"),settling=last.optBoolean("settling");
      String state=review?"待查看日结":settling?"正在结算":running?sky:"已暂停";
      b.setContentTitle(last.optString("town")+" · "+date+" "+last.optInt("day")+" 日  "+clock+" · "+state);
      b.setLargeIcon(scene(season,weather,clock.compareTo("06:00")<0||clock.compareTo("18:00")>=0));
      JSONArray people=last.optJSONArray("residents");
      StringBuilder lines=new StringBuilder();
      for(int i=0;i<people.length()&&i<5;i++){
        if(i>0)lines.append("\n");
        lines.append(people.optString(i));
      }
      b.setContentText(people.optString(0)).setStyle(new Notification.BigTextStyle().bigText(lines.toString()));
      if(!review&&!settling&&!saving)b.addAction(0,running?"暂停小镇":"恢复小镇",control(running?"pause":"resume"));
    }
    if(issue!=null)b.setContentText(issue).setStyle(new Notification.BigTextStyle().bigText(issue));
    b.addAction(0,"回到山谷",home);
    if(!saving)b.addAction(0,"保存退出",control("exit"));
    return b.build();
  }
}
