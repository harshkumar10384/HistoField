package io.github.harshkumar10384.histofield.prototype;

import android.content.*;
import android.database.*;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;
import java.util.UUID;

// Exposes only a single explicitly granted temporary JPEG to the camera activity.
public final class ShotProvider extends ContentProvider {
    static File folder(Context c) { return new File(c.getCacheDir(),"shots"); }

    static Uri create(Context c) throws IOException {
        File dir=folder(c);
        if(!dir.isDirectory()&&!dir.mkdir()) throw new IOException();
        String name=UUID.randomUUID().toString()+".jpg";
        if(!new File(dir,name).createNewFile()) throw new IOException();
        return new Uri.Builder().scheme("content").authority(c.getPackageName()+".shots").appendPath(name).build();
    }

    static File resolve(Context c,Uri uri) {
        String name=uri.getLastPathSegment();
        if(!(c.getPackageName()+".shots").equals(uri.getAuthority()) || uri.getPathSegments().size()!=1 ||
            name==null || !name.matches("[a-f0-9-]{36}\\.jpg")) throw new SecurityException();
        File file=new File(folder(c),name);
        if(!file.isFile()) throw new SecurityException();
        return file;
    }

    public boolean onCreate(){return true;}
    public String getType(Uri uri){return "image/jpeg";}
    public ParcelFileDescriptor openFile(Uri uri,String mode) throws FileNotFoundException {
        return ParcelFileDescriptor.open(resolve(getContext(),uri),ParcelFileDescriptor.parseMode(mode));
    }
    public Cursor query(Uri uri,String[] projection,String selection,String[] args,String order) {
        File file=resolve(getContext(),uri);
        if(projection==null) projection=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE};
        MatrixCursor result=new MatrixCursor(projection);
        MatrixCursor.RowBuilder row=result.newRow();
        for(String key:projection) {
            if(OpenableColumns.DISPLAY_NAME.equals(key)) row.add("capture.jpg");
            else if(OpenableColumns.SIZE.equals(key)) row.add(file.length());
            else row.add(null);
        }
        return result;
    }
    public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
    public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
    public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
}
