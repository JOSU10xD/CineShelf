#!/usr/bin/env bash
set -euo pipefail

root="${RUNNER_TEMP:?}"
logs="$root/cineshelf-logs"
artifact="$root/cineshelf-artifact"
derived="$root/cineshelf-derived"
staging="$root/cineshelf-package"
mkdir -p "$logs" "$artifact" "$staging/Payload"

workspace=$(find ios -maxdepth 1 -name '*.xcworkspace' -type d)
test -d "$workspace"
scheme=$(python3 - <<'PY'
from pathlib import Path
import xml.etree.ElementTree as ET
schemes = [
    p.stem for p in Path("ios").glob("*.xcodeproj/xcshareddata/xcschemes/*.xcscheme")
    if ET.parse(p).find(".//BuildAction//BuildableReference[@BuildableName='CineShelf.app']") is not None
]
assert len(schemes) == 1, "Expected a single shared CineShelf application scheme"
print(schemes[0])
PY
)
for pod in ExpoSQLite ExpoGlassEffect ExpoBackgroundTask EXTaskManager RNReanimated RNWorklets hermes-engine; do
  grep -Fq -- "- $pod (" ios/Podfile.lock || { echo "Missing expected pod $pod"; exit 1; }
done

xcodebuild -workspace "$workspace" -scheme "$scheme" -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath "$derived" \
  ARCHS=arm64 ONLY_ACTIVE_ARCH=NO CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO \
  FORCE_BUNDLING=1 COMPILER_INDEX_STORE_ENABLE=NO build 2>&1 | tee "$logs/xcodebuild.log"

app="$derived/Build/Products/Release-iphoneos/CineShelf.app"
test -d "$app"
plist="$app/Info.plist"
read_plist() { /usr/libexec/PlistBuddy -c "Print :$1" "$plist"; }
executable="$app/$(read_plist CFBundleExecutable)"
test "$(xcrun lipo -archs "$executable")" = arm64
xcrun vtool -show-build "$executable" | grep -E 'platform[[:space:]]+IOS([[:space:]]|$)'
if codesign -dv "$app" >/dev/null 2>&1; then
  echo 'Expected an unsigned application'; exit 1
fi

python3 - "$app" <<'PY'
import json, os, plistlib, re, sys
from pathlib import Path
app = Path(sys.argv[1])
with (app / "Info.plist").open("rb") as stream:
    info = plistlib.load(stream)
config = json.loads(Path("app.json").read_text())["expo"]
assert info["CFBundleIdentifier"] == config["ios"]["bundleIdentifier"] == "com.cineshelf"
assert info["CFBundleShortVersionString"] == config["version"]
assert info["CFBundleVersion"] == config["ios"]["buildNumber"]
assert info["CFBundleSupportedPlatforms"] == ["iPhoneOS"]
assert "processing" in info["UIBackgroundModes"]
assert "com.expo.modules.backgroundtask.processing" in info["BGTaskSchedulerPermittedIdentifiers"]
schemes = {scheme for url_type in info["CFBundleURLTypes"] for scheme in url_type["CFBundleURLSchemes"]}
google = os.environ["EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID"].split(".")[0]
assert {"cineshelf", "com.googleusercontent.apps." + google} <= schemes
bundle = (app / "main.jsbundle").read_bytes()
assert bundle[:8].hex() == "c61fbc03c103191f", "Expected embedded Hermes bytecode"
assert os.environ["EXPO_PUBLIC_API_BASE_URL"].rstrip("/").encode() in bundle, "Bundled production API URL is missing"
assert os.environ["EXPO_PUBLIC_FIREBASE_API_KEY"].encode() in bundle, "Bundled Firebase client configuration is missing"
assert (app / "Assets.car").is_file()
assert any(app.rglob("*.ttf")), "No bundled fonts found"
assert any(app.rglob("PrivacyInfo.xcprivacy")), "No privacy manifest found"
assert (app / "Frameworks" / "hermes.framework" / "hermes").is_file(), "Hermes framework missing"
for path in app.rglob("*"):
    name = path.name.lower()
    assert not (name == ".env" or name.startswith(".env.") or name.endswith((".p8", ".p12", ".mobileprovision"))
                or name in {"render.env", "google-services.json", "googleservice-info.plist"}
                or re.search(r"(service[-_]?account|firebase[-_]?adminsdk).*\.json$", name)), "Prohibited configuration file in application"
assert not re.search(rb"sk-or-v1-[a-f0-9]{32,}|-----BEGIN (?:RSA )?PRIVATE KEY-----", bundle)
PY

ipa="CineShelf-$(read_plist CFBundleShortVersionString)-$(read_plist CFBundleVersion)-unsigned-arm64.ipa"
ditto "$app" "$staging/Payload/CineShelf.app"
ditto -c -k --keepParent "$staging/Payload" "$artifact/$ipa"

python3 - "$artifact/$ipa" "$(read_plist CFBundleExecutable)" <<'PY'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as archive:
    assert archive.testzip() is None
    files = set(archive.namelist())
    assert all(name.startswith("Payload/CineShelf.app/") or name in {"Payload/", "Payload/CineShelf.app"} for name in files)
    assert {"Payload/CineShelf.app/" + name for name in ("Info.plist", "main.jsbundle", sys.argv[2])} <= files
PY
(cd "$artifact" && shasum -a 256 "$ipa" > "$ipa.sha256")
printf 'Product: %s\nBundle: %s\nVersion: %s (%s)\nMinimum iOS: %s\nArchitecture: arm64 iPhoneOS\nSigning: unsigned\nBytes: %s\nVerified: Hermes, assets, fonts, privacy manifest, URL schemes, background-task registration and ZIP integrity\n' \
  "$ipa" "$(read_plist CFBundleIdentifier)" "$(read_plist CFBundleShortVersionString)" "$(read_plist CFBundleVersion)" \
  "$(read_plist MinimumOSVersion)" "$(stat -f %z "$artifact/$ipa")" | tee "$artifact/verification.txt"
cat "$artifact/verification.txt" >> "$GITHUB_STEP_SUMMARY"
