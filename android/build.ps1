param([switch]$Preview,[switch]$Release,[switch]$Unsigned)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$true
if($Unsigned -and !$Release){throw 'Use -Unsigned with -Release.'}
if($Release -and $Preview){throw 'Select one Android package.'}
if($Release){
  if(!$Unsigned -and (!$env:VALLEY_KEYSTORE -or !$env:VALLEY_KEY_ALIAS -or !$env:VALLEY_STORE_PASSWORD)){
    throw 'Release signing requires VALLEY_KEYSTORE, VALLEY_KEY_ALIAS and VALLEY_STORE_PASSWORD. Use -Release -Unsigned for offline signing.'
  }
  $Preview=$true
}
$t='tmp/android'
$b=$env:VALLEY_BUILD_TOOLS
$a=$env:VALLEY_ANDROID_JAR
$j="$env:JAVA_HOME/bin"
$src='android'
$target='probe'
if($Preview){
  $src='android/preview'
  $target='valley-preview'
  New-Item -ItemType Directory -Force "$t/res/drawable-nodpi" | Out-Null
  node --input-type=module -e "import {buildIcon} from './desktop/windows/icon.mjs';buildIcon('tmp/android')"
  Copy-Item "$t/sprout.png" "$t/res/drawable-nodpi/sprout.png"
  & "$b/aapt2.exe" compile --dir "$t/res" -o "$t/icons.zip"
}
New-Item -ItemType Directory -Force "$t/$target-classes" | Out-Null
$sources=@("$src/Main.java")
$libs=@("$t/classes.jar")
if($Preview){
  $sources+=@("$src/Life.java","$src/Documents.java","$src/Companion.java")
  $qr="$t/zxing-3.5.3.jar"
  if(!(Test-Path $qr)){Invoke-WebRequest https://repo.maven.apache.org/maven2/com/google/zxing/core/3.5.3/core-3.5.3.jar -OutFile $qr}
  $libs+=$qr
}
& "$j/javac.exe" -encoding UTF-8 -source 8 -target 8 -classpath "$a;$($libs -join ';')" -d "$t/$target-classes" @sources
& "$j/jar.exe" cf "$t/main.jar" -C "$t/$target-classes" .
& "$b/d8.bat" --min-api 28 --lib "$a" --output "$t" "$t/main.jar" @libs
$manifest="$src/AndroidManifest.xml"
if($Release){
  $version=(Get-Content package.json -Raw | ConvertFrom-Json).version
  $releaseName="LLM-Valley-$version-Android-arm64"
  $xml=Get-Content $manifest -Raw -Encoding utf8
  $xml=$xml.Replace('package="org.llmvalley.preview"','package="org.llmvalley.app"').Replace('android:name=".','android:name="org.llmvalley.preview.')
  $manifest="$t/AndroidManifest.xml"
  ($xml -replace 'android:versionName="[^"]+"',('android:versionName="'+$version+'"')) | Set-Content $manifest -Encoding utf8NoBOM
}
$link=@('link','-I',$a,'--manifest',$manifest,'-o',"$t/base.apk")
if($Preview){$link+="$t/icons.zip"}
& "$b/aapt2.exe" @link
python android/pack.py $target
& "$b/zipalign.exe" -f -P 16 4 "$t/base.apk" "$t/aligned.apk"
if($Release){
  if($Unsigned){
    Copy-Item "$t/aligned.apk" "$t/$releaseName-unsigned.apk"
    return
  }
  $sign=@('sign','--ks',$env:VALLEY_KEYSTORE,'--ks-key-alias',$env:VALLEY_KEY_ALIAS,'--ks-pass','env:VALLEY_STORE_PASSWORD')
  if($env:VALLEY_KEY_PASSWORD){$sign+=@('--key-pass','env:VALLEY_KEY_PASSWORD')}
  & "$b/apksigner.bat" @sign --out "$t/$releaseName.apk" "$t/aligned.apk"
  & "$b/apksigner.bat" verify "$t/$releaseName.apk"
  return
}
if(!(Test-Path "$t/debug.jks")){
 & "$j/keytool.exe" -genkeypair -keystore "$t/debug.jks" -alias androiddebugkey -keyalg RSA -storepass android -keypass android -dname "CN=Android Debug" -validity 365
}
& "$b/apksigner.bat" sign --ks "$t/debug.jks" --ks-pass pass:android --out "$t/$target.apk" "$t/aligned.apk"
& "$b/apksigner.bat" verify "$t/$target.apk"
