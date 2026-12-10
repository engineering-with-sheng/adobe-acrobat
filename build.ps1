param(
    [Parameter(Mandatory)] [string] $AndroidJar,
    [Parameter(Mandatory)] [string] $BuildTools,
    [Parameter(Mandatory)] [string] $Keystore
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
if (-not $env:PAPERLINE_KEY_PASSWORD) { throw 'Set PAPERLINE_KEY_PASSWORD before building.' }

$repo = $PSScriptRoot
$build = Join-Path $repo 'build'
$deps = Join-Path $build 'deps'
$aar = Join-Path $deps 'pdfbox.aar'
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
$unpacked = Join-Path $build 'pdfbox'
New-Item -ItemType Directory -Force $deps,$classes,$dex,$unpacked | Out-Null

function Get-Dependency($url, $path) {
    if (-not (Test-Path -LiteralPath $path)) {
        Invoke-WebRequest -Uri $url -OutFile "$path.download"
        Move-Item -LiteralPath "$path.download" -Destination $path -Force
    }
}
$maven = 'https://repo.maven.apache.org/maven2'
Get-Dependency "$maven/com/tom-roush/pdfbox-android/2.0.27.0/pdfbox-android-2.0.27.0.aar" $aar
tar.exe -xf $aar -C $unpacked
$pdfbox = Join-Path $unpacked 'classes.jar'
$crypto = foreach ($name in 'bcprov-jdk15to18','bcpkix-jdk15to18','bcutil-jdk15to18') {
    $path = Join-Path $deps "$name.jar"
    Get-Dependency "$maven/org/bouncycastle/$name/1.72/$name-1.72.jar" $path
    $path
}
$java = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin' } else { '' }
$javac = if ($java) { Join-Path $java 'javac.exe' } else { 'javac.exe' }
$jar = if ($java) { Join-Path $java 'jar.exe' } else { 'jar.exe' }
$resources = Join-Path $build 'resources.zip'
$unsigned = Join-Path $build 'unsigned.apk'
$generated = Join-Path $build 'generated'
$aapt2 = Join-Path $BuildTools 'aapt2.exe'
New-Item -ItemType Directory -Force $generated | Out-Null
& $aapt2 compile --dir (Join-Path $repo 'app/res') -o $resources
& $aapt2 link -I $AndroidJar --manifest (Join-Path $repo 'app/AndroidManifest.xml') --java $generated -o $unsigned $resources
$sources = @(Get-ChildItem -Path (Join-Path $repo 'app/src'),$generated -Filter '*.java' -Recurse).FullName
& $javac --release 11 -encoding UTF-8 -classpath "$AndroidJar;$pdfbox" -d $classes @sources
$appJar = Join-Path $build 'paperline-classes.jar'
& $jar --create --file $appJar -C $classes .
& (Join-Path $BuildTools 'd8.bat') --min-api 26 --lib $AndroidJar --output $dex $appJar $pdfbox @crypto

$aligned = Join-Path $build 'aligned.apk'
$apk = Join-Path $build 'paperline.apk'
$assets = Join-Path $unpacked 'assets'
Copy-Item -LiteralPath (Join-Path $repo 'app/licenses') -Destination $assets -Recurse -Force
Push-Location $repo
try {
    node desktop/prepare-assets.mjs (Join-Path $assets 'editor')
} finally { Pop-Location }
Push-Location $dex
try {
    $dexFiles = @(Get-ChildItem -Filter 'classes*.dex' | ForEach-Object Name)
    & $jar --update --file $unsigned @dexFiles -C $unpacked assets
} finally { Pop-Location }
& (Join-Path $BuildTools 'zipalign.exe') -f 4 $unsigned $aligned
& (Join-Path $BuildTools 'apksigner.bat') sign --ks $Keystore --ks-key-alias paperline --ks-pass env:PAPERLINE_KEY_PASSWORD --out $apk $aligned
& (Join-Path $BuildTools 'apksigner.bat') verify --verbose $apk
Get-FileHash -Algorithm SHA256 $apk
