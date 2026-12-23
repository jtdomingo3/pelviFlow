<#
.SYNOPSIS
  Builds, zipaligns, signs (v1/v2/v3), and verifies a standalone release APK for PelviFlow.

.USAGE
  powershell -ExecutionPolicy Bypass -File scripts/build-release-apk.ps1
  powershell -ExecutionPolicy Bypass -File scripts/build-release-apk.ps1 -SkipPrebuild
#>
param(
  [switch]$SkipPrebuild
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

# Locate JDK 17+ (required by Gradle 8 / AGP 8 / Expo SDK 53)
$JdkCandidates = @(
  'C:\Program Files\Microsoft\jdk-17.0.18.8-hotspot',
  'C:\Program Files\Eclipse Adoptium\jdk-17.0.17.10-hotspot',
  $env:JAVA_HOME
)
$JdkHome = $JdkCandidates | Where-Object { $_ -and (Test-Path (Join-Path $_ 'bin\java.exe')) -and ($_ -notmatch 'jdk-11') } | Select-Object -First 1
if (-not $JdkHome) {
  throw 'JDK 17+ not found. Please install JDK 17 and set JAVA_HOME.'
}
$env:JAVA_HOME = $JdkHome
$env:PATH = "$JdkHome\bin;$env:PATH"

# Locate Android SDK
$SdkCandidates = @(
  $env:ANDROID_HOME,
  $env:ANDROID_SDK_ROOT,
  (Join-Path $env:LOCALAPPDATA 'Android\Sdk')
)
$SdkRoot = $SdkCandidates | Where-Object { $_ -and (Test-Path (Join-Path $_ 'build-tools')) } | Select-Object -First 1
if (-not $SdkRoot) {
  throw 'Android SDK not found. Set ANDROID_HOME or install Android Studio.'
}
$env:ANDROID_HOME = $SdkRoot
$env:ANDROID_SDK_ROOT = $SdkRoot

# Pick latest installed build-tools >= 35
$BuildToolsDir = Get-ChildItem (Join-Path $SdkRoot 'build-tools') -Directory |
  Sort-Object Name -Descending |
  Select-Object -First 1
if (-not $BuildToolsDir) {
  throw 'Android SDK build-tools not found.'
}
$ZipAlign = Join-Path $BuildToolsDir.FullName 'zipalign.exe'
$ApkSigner = Join-Path $BuildToolsDir.FullName 'apksigner.bat'
$Aapt2 = Join-Path $BuildToolsDir.FullName 'aapt2.exe'

# Load release keystore properties (never committed to git)
$KsDir = Join-Path $Root 'keystore'
$PropsPath = Join-Path $KsDir 'keystore.properties'
if (-not (Test-Path $PropsPath)) {
  throw "Missing $PropsPath. Create a release keystore first (see README.md)."
}
$Props = @{}
Get-Content $PropsPath | ForEach-Object {
  if ($_ -match '^\s*([^#=]+?)\s*=\s*(.+?)\s*$') {
    $Props[$matches[1]] = $matches[2]
  }
}
$KeystorePath = Join-Path $KsDir $Props['storeFile']
if (-not (Test-Path $KeystorePath)) {
  throw "Keystore file not found at $KeystorePath"
}

Write-Host "Using JAVA_HOME   : $env:JAVA_HOME"
Write-Host "Using ANDROID_HOME: $env:ANDROID_HOME"
Write-Host "Using Build Tools : $($BuildToolsDir.Name)"

# Step 1: Expo Continuous Native Generation (CNG)
if (-not $SkipPrebuild) {
  Write-Host "`n[1/4] Generating native Android project via expo prebuild..."
  npx expo prebuild --platform android --no-install
  if ($LASTEXITCODE -ne 0) { throw "expo prebuild failed ($LASTEXITCODE)" }
} else {
  Write-Host "`n[1/4] Skipping expo prebuild (-SkipPrebuild)."
}

# Step 2: Build release APK (single-arch arm64-v8a + armeabi-v7a for real Android devices)
Write-Host "`n[2/4] Running Gradle assembleRelease..."
$AndroidDir = Join-Path $Root 'android'
Push-Location $AndroidDir
try {
  .\gradlew.bat assembleRelease --no-daemon "-PreactNativeArchitectures=armeabi-v7a,arm64-v8a"
  if ($LASTEXITCODE -ne 0) { throw "Gradle assembleRelease failed ($LASTEXITCODE)" }
} finally {
  Pop-Location
}

$BuiltApk = Join-Path $AndroidDir 'app\build\outputs\apk\release\app-release.apk'
if (-not (Test-Path $BuiltApk)) {
  throw "Expected APK not found at $BuiltApk"
}

# Step 3: Zipalign & sign with dedicated release keystore (v1 + v2 + v3)
$AppJson = Get-Content (Join-Path $Root 'app.json') -Raw | ConvertFrom-Json
$Version = $AppJson.expo.version
$OutDir = Join-Path $Root 'dist-apk'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$AlignedApk = Join-Path $OutDir 'pelviflow-aligned-tmp.apk'
$FinalApk = Join-Path $OutDir "PelviFlow-v$Version-release-signed.apk"

Write-Host "`n[3/4] Zipaligning and signing APK (v1 + v2 + v3)..."
if (Test-Path $AlignedApk) { Remove-Item $AlignedApk -Force }
if (Test-Path $FinalApk) { Remove-Item $FinalApk -Force }

& $ZipAlign -p -f 4 $BuiltApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed ($LASTEXITCODE)" }

& $ApkSigner sign `
  --ks $KeystorePath `
  --ks-key-alias $Props['keyAlias'] `
  --ks-pass "pass:$($Props['storePassword'])" `
  --key-pass "pass:$($Props['keyPassword'])" `
  --v1-signing-enabled true `
  --v2-signing-enabled true `
  --v3-signing-enabled true `
  --out $FinalApk `
  $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed ($LASTEXITCODE)" }

Remove-Item $AlignedApk -Force

# Step 4: Verify signature, permissions & SHA-256 checksum
Write-Host "`n[4/4] Verifying APK signature and permissions..."
& $ApkSigner verify --verbose --print-certs $FinalApk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed ($LASTEXITCODE)" }

if (Test-Path $Aapt2) {
  Write-Host "`nAPK permissions:"
  & $Aapt2 dump permissions $FinalApk
}

$SizeMB = [Math]::Round((Get-Item $FinalApk).Length / 1MB, 2)
$Hash = (Get-FileHash -Algorithm SHA256 $FinalApk).Hash

Write-Host "`n========================================="
Write-Host "SIGNED RELEASE APK READY"
Write-Host "Path   : $FinalApk"
Write-Host "Size   : $SizeMB MB"
Write-Host "SHA256 : $Hash"
Write-Host "========================================="
