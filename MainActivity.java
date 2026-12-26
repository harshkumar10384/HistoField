package io.github.harshkumar10384.histofield.prototype;

import android.Manifest;
import android.app.Activity;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public final class MainActivity extends Activity {
    private static final String HOME="https://appassets.androidplatform.net/index.html";
    private static final int OPEN=1, TAKE=2, SAVE=3, CAMERA=4;
    private static final int GRANT=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private WebView web;
    private ValueCallback<Uri[]> picker;
    private PermissionRequest live;
    private Uri shot;
    private String export;
    private boolean multi;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        clearShots();
        FrameLayout frame=new FrameLayout(this);
        frame.setBackgroundColor(0xfff6f6f0);
        if(Build.VERSION.SDK_INT>=35) frame.setOnApplyWindowInsetsListener((view,insets)->{
            android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|
                WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
            return WindowInsets.CONSUMED;
        });
        web=new WebView(this);
        frame.addView(web);
        setContentView(frame);
        WebSettings settings=web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r) {
                if(r.isForMainFrame() && HOME.equals(r.getUrl().toString())) try {
                    return new WebResourceResponse("text/html","UTF-8",getAssets().open("index.html"));
                } catch(IOException ignored) {}
                return new WebResourceResponse("text/plain","UTF-8",403,"Offline",null,new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r) {
                if(r.hasGesture()&&r.isForMainFrame()&&"https".equals(r.getUrl().getScheme())
                  &&!"appassets.androidplatform.net".equals(r.getUrl().getHost())) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW,r.getUrl())); }
                    catch(ActivityNotFoundException e){ message("No browser available."); }
                }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onShowFileChooser(WebView w,ValueCallback<Uri[]> cb,FileChooserParams params) {
                if(picker!=null || live!=null) { cb.onReceiveValue(null);return true; }
                picker=cb;
                multi=params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE;
                if(params.isCaptureEnabled()) requestCamera();
                else {
                    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,multi)
                        .putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"image/jpeg","image/png","image/webp"});
                    try { startActivityForResult(i,OPEN); }
                    catch(RuntimeException e){ finishPick(null);message("No photo picker available."); }
                }
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest p) {
                String[] resources=p.getResources();
                Uri origin=p.getOrigin();
                if(live!=null||picker!=null||!"https".equals(origin.getScheme())
                    ||!"appassets.androidplatform.net".equals(origin.getAuthority())
                    ||resources.length!=1||!PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resources[0])) {
                    p.deny();return;
                }
                live=p;
                requestCamera();
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest p){ if(live==p) live=null; }
        });
        web.addJavascriptInterface(new Reports(),"HistoAndroid");
        if(Build.VERSION.SDK_INT>=33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::handleBack);
        web.loadUrl(HOME);
    }

    private void message(String text){ Toast.makeText(this,text,Toast.LENGTH_SHORT).show(); }
    private void clearShots(){
        File[] files=ShotProvider.folder(this).listFiles();
        if(files!=null) for(File file:files) file.delete();
    }
    private void finishPick(Uri[] uris){
        if(shot!=null) revokeUriPermission(shot,GRANT);
        shot=null;
        ValueCallback<Uri[]> cb=picker;
        picker=null;
        if(cb!=null) cb.onReceiveValue(uris);
    }
    private void requestCamera(){
        if(checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED) cameraReady(true);
        else requestPermissions(new String[]{Manifest.permission.CAMERA},CAMERA);
    }
    @Override public void onRequestPermissionsResult(int code,String[] permissions,int[] results) {
        if(code==CAMERA) cameraReady(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED);
    }
    private void cameraReady(boolean allowed){
        if(live!=null){
            if(allowed) live.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE});
            else live.deny();
            live=null;
        } else if(picker!=null){
            if(!allowed){ finishPick(null);message("Camera off. You can still open a photo.");return; }
            try {
                shot=ShotProvider.create(this);
                Intent i=new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT,shot).addFlags(GRANT);
                i.setClipData(ClipData.newRawUri("Photo",shot));
                startActivityForResult(i,TAKE);
            } catch(IOException|RuntimeException e){ finishPick(null);message("Use Open photos to choose an image."); }
        }
    }
    private boolean external(Uri uri){
        return uri!=null && "content".equals(uri.getScheme()) && uri.getAuthority()!=null
            && !(getPackageName()+".shots").equals(uri.getAuthority());
    }
    @Override public void onActivityResult(int code,int result,Intent data){
        super.onActivityResult(code,result,data);
        Uri uri=data==null?null:data.getData();
        if(code==SAVE){
            String body=export;
            export=null;
            if(result!=RESULT_OK||body==null||!external(uri)) return;
            new Thread(()->{
                try(OutputStream out=getContentResolver().openOutputStream(uri,"wt")){
                    if(out==null) throw new IOException();
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }catch(Exception e){ runOnUiThread(()->message("Save failed. Try another folder."));return; }
                runOnUiThread(()->message("Report saved."));
            }).start();
        } else if(code==TAKE){
            boolean ok=false;
            if(shot!=null) try {
                File file=ShotProvider.resolve(this,shot);
                ok=result==RESULT_OK&&file.length()>0;
                if(!ok) file.delete();
            } catch(SecurityException ignored) { message("Temporary image unavailable. Please retake."); }
            finishPick(ok?new Uri[]{shot}:null);
        } else if(code==OPEN){
            ArrayList<Uri> list=new ArrayList<>();
            if(result==RESULT_OK&&data!=null){
                ClipData clip=data.getClipData();
                if(multi&&clip!=null){
                    for(int k=0;k<clip.getItemCount();k++){
                        Uri u=clip.getItemAt(k).getUri();
                        if(external(u)) list.add(u);
                    }
                }else if(external(uri)) list.add(uri);
            }
            finishPick(list.isEmpty()?null:list.toArray(new Uri[0]));
        }
    }
    public final class Reports {
        @JavascriptInterface public int hostPssKiB(){ return (int)Debug.getPss(); }
        @JavascriptInterface public void saveJson(String kind,String body){
            if(!("scan".equals(kind)||"notebook".equals(kind)||"check".equals(kind))||body==null||!body.startsWith("{"))return;
            runOnUiThread(()->{
                if(export!=null||isFinishing()||isDestroyed())return;
                export=body;
                Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("application/json").putExtra(Intent.EXTRA_TITLE,"histofield-"+kind+".json");
                try { startActivityForResult(i,SAVE); }
                catch(RuntimeException e){ export=null;message("No document picker available."); }
            });
        }
    }
    private void handleBack(){
        web.evaluateJavascript("(()=>{const d=document.querySelector('dialog[open]');if(!d)return false;d.close();return true})()",
            closed->{if(!"true".equals(closed))moveTaskToBack(true);});
    }
    @Override public void onBackPressed(){ handleBack(); }
    @Override protected void onPause(){
        if(live!=null){super.onPause();return;}
        web.evaluateJavascript("if(typeof photoLab!=='undefined')photoLab.stopLive();if(typeof scanDesk!=='undefined')scanDesk.pause()",null);
        web.onPause();super.onPause();
    }
    @Override protected void onResume(){ super.onResume();web.onResume(); }
    @Override protected void onDestroy(){
        finishPick(null);
        if(live!=null) live.deny();
        ((ViewGroup)web.getParent()).removeView(web);
        web.destroy();clearShots();super.onDestroy();
    }
}
