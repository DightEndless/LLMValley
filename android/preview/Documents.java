package org.llmvalley.preview;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.webkit.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ExecutorService;


// Only the top-level local page receives the port. Neither filenames nor paths grant access.
final class Documents {
  static final int OPEN=75, CREATE=76, MAX=8*1024*1024;
  static final ExecutorService io=Executors.newSingleThreadExecutor();
  final Main host;
  WebMessagePort port;
  int request;
  String name;
  StringBuilder buffer;
  Documents(Main host){this.host=host;}
  void connect(WebView web,String origin){
    if(port!=null)port.close();
    WebMessagePort[] pair=web.createWebMessageChannel();
    port=pair[0];
    port.setWebMessageCallback(new WebMessagePort.WebMessageCallback(){
      public void onMessage(WebMessagePort sender,WebMessage msg){
        if(sender!=port||request!=0)return;
        String s=msg.getData();
        if(s==null)return;
        try{
          if(s.equals("scan")){
            host.startActivity(new Intent(host,Companion.class));
          }else if(s.equals("open")){
            request=OPEN;
            Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
            intent.putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"application/json","text/json","text/plain","application/octet-stream"});
            host.startActivityForResult(intent,OPEN);
          }else if(s.startsWith("save:")&&s.substring(5).matches("[a-zA-Z0-9_-]{1,100}")){
            name=s.substring(5)+".json";
            buffer=new StringBuilder();
          }else if(s.startsWith("+")&&buffer!=null){
            buffer.append(s,1,s.length());
            if(buffer.length()>MAX)finish("error:备份超过 8 MiB。");
          }else if(s.equals("end")&&buffer!=null){
            if(buffer.toString().getBytes(StandardCharsets.UTF_8).length>MAX){finish("error:备份超过 8 MiB。");return;}
            request=CREATE;
            host.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
              .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE,name),CREATE);
          }
        }catch(RuntimeException e){finish("error:无法打开系统文件选择器。");}
      }
    });
    web.postWebMessage(new WebMessage("valley-documents",new WebMessagePort[]{pair[1]}),Uri.parse(origin));
  }
  void finish(String result){
    request=0;buffer=null;
    if(!host.isDestroyed()&&port!=null)port.postMessage(new WebMessage(result));
  }
  void result(int code,int result,Intent data){
    if(code!=request)return;
    if(result!=Activity.RESULT_OK){finish("cancel");return;}
    Uri uri=data==null?null:data.getData();
    if(uri==null||!"content".equals(uri.getScheme())){finish("error:请选择系统文件中的 JSON 备份。");return;}
    final String text=buffer==null?null:buffer.toString();
    io.execute(()->{
      try{
        if(code==CREATE){
          try(OutputStream out=host.getContentResolver().openOutputStream(uri,"wt")){
            if(out==null)throw new IOException();
            out.write(text.getBytes(StandardCharsets.UTF_8));
          }
          host.runOnUiThread(()->finish("saved"));
        }else{
          ByteArrayOutputStream bytes=new ByteArrayOutputStream();
          try(InputStream in=host.getContentResolver().openInputStream(uri)){
            if(in==null)throw new IOException();
            byte[] block=new byte[32768];
            int n;
            while((n=in.read(block))!=-1){
              if(bytes.size()+n>MAX){host.runOnUiThread(()->finish("error:备份超过 8 MiB。"));return;}
              bytes.write(block,0,n);
            }
          }
          String content=StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(bytes.toByteArray())).toString();
          host.runOnUiThread(()->{
            if(host.isDestroyed())return;
            for(int i=0;i<content.length();){
              int end=Math.min(content.length(),i+32768);
              if(Character.isHighSurrogate(content.charAt(end-1)))end--;
              port.postMessage(new WebMessage("+"+content.substring(i,end)));
              i=end;
            }
            finish("opened");
          });
        }
      }catch(Exception e){
        host.runOnUiThread(()->finish(code==CREATE?"error:写入未完成，请检查空间或更换位置。":"error:无法读取，请选择 UTF-8 JSON 备份。"));
      }
    });
  }
}
