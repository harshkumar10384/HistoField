"""Build a locally signed test APK using Android SDK 36 on Linux or macOS."""
from pathlib import Path
import os, shutil, subprocess, tempfile, zipfile

root = Path(__file__).resolve().parent
sdk = Path(os.environ['ANDROID_HOME'])
tools = sdk / 'build-tools/36.0.0'
jar = sdk / 'platforms/android-36/android.jar'
key = Path(os.environ.get('HISTOFIELD_KEY', Path.home() / '.android/histofield-auto.p12')).expanduser().resolve()
name = 'HistoField-0.8.0'
apk = root / (name+'.apk')

RESOURCES = {
    "drawable/app_icon.xml": """<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/green"/>
    <foreground android:drawable="@drawable/lens"/>
</adaptive-icon>""",
    "drawable/green.xml": """<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <solid android:color="#07594C"/>
</shape>""",
    "drawable/lens.xml": """<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">
    <path android:pathData="M54,31 A23,23 0,1 1,54,77 A23,23 0,1 1,54,31 Z M54,24 V37 M54,71 V84 M24,54 H37 M71,54 H84" android:strokeColor="#CEF4D9" android:strokeLineCap="round" android:strokeWidth="3.6"/>
    <path android:fillColor="#CEF4D9" android:pathData="M47,40 A7,7 0,1 1,47,54 A7,7 0,1 1,47,40 Z"/>
    <path android:fillColor="#FFAFBD" android:pathData="M62,52 A6,6 0,1 1,62,64 A6,6 0,1 1,62,52 Z"/>
</vector>""",
    "values/styles.xml": """<resources>
    <style name="HistoTheme" parent="@android:style/Theme.Material.Light.NoActionBar">
        <item name="android:windowBackground">#F6F6F0</item>
        <item name="android:colorAccent">#096456</item>
        <item name="android:statusBarColor">#F6F6F0</item>
        <item name="android:navigationBarColor">#F6F6F0</item>
        <item name="android:windowLightStatusBar">true</item>
        <item name="android:windowLightNavigationBar">true</item>
    </style>
</resources>""",
}

def run(*args):
    subprocess.run(list(map(str,args)), check=True, cwd=root)

def build(temp):
    assets, classes, dex = (temp / d for d in ['assets','classes','dex'])
    for d in [assets,classes,dex]:
        d.mkdir()
    run('node','build.mjs','--bundle')
    page = root / (name+'.html')
    shutil.copyfile(page,assets/'index.html')
    res, base, aligned = (temp / f for f in ['res.zip','base.apk','aligned.apk'])
    for filename, xml in RESOURCES.items():
        target = temp/'res'/filename
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(xml, encoding='utf-8')
    run(tools/'aapt2','compile','--dir',temp/'res','-o',res)
    run(tools/'aapt2','link','-I',jar,'--manifest',root/'AndroidManifest.xml','-A',assets,'-o',base,res)
    run('java','-m','jdk.compiler/com.sun.tools.javac.Main','-encoding','UTF-8','-source','8','-target','8',
        '-classpath',jar,'-d',classes,root/'MainActivity.java',root/'ShotProvider.java')
    run(tools/'d8','--min-api','28','--lib',jar,'--output',dex,*sorted(classes.rglob('*.class')))
    with zipfile.ZipFile(base,'a') as out:
        out.write(dex/'classes.dex','classes.dex',compress_type=zipfile.ZIP_DEFLATED)
    run(tools/'zipalign','-f','4',base,aligned)
    # Development signature only. Do not use this key for a production release.
    if not key.exists():
        key.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        run('keytool','-genkeypair','-keystore',key,'-storepass','android','-keypass','android',
            '-storetype','PKCS12','-alias','histofield','-dname','CN=HistoField Prototype',
            '-keyalg','RSA','-keysize','2048','-validity','10000')
        key.chmod(0o600)
    run(tools/'apksigner','sign','--ks',key,'--ks-pass','pass:android','--key-pass','pass:android',
        '--v4-signing-enabled','false','--out',apk,aligned)
    run(tools/'apksigner','verify','--verbose',apk)
    run(tools/'zipalign','-c','4',apk)
    with zipfile.ZipFile(apk) as f:
        if f.read('assets/index.html')!=page.read_bytes():
            raise ValueError('Embedded app differs from the portable build')
    print(apk)

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as directory:
        build(Path(directory))
