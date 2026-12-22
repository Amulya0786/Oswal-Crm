# Oswal Field store release

App name: **Oswal Field**  
Bundle ID: `com.oswalpumps.field`  
Live field desk: `https://oswal-service-ovg93.ondigitalocean.app/field`

The native projects live in `mobile/android` and `mobile/ios`. The phone opens the live `/field` desk. Assigned visits, photos, and closures stay usable offline and sync when the network returns.

This app does not include a live tracking map, attendance punch-in or punch-out, leave, or expenses.

## Before you start

- Node 22
- JDK 21 for the Android build in this repo
- Android Studio with the Android SDK, for a signed Play upload
- A Mac with Xcode, an Apple Developer account, and App Store Connect, for the iOS archive
- Google Play Console access for `com.oswalpumps.field`

## Sync the native projects

```bash
cd mobile
npm install
npx cap sync
```

`CAP_SERVER_URL` can override the live `/field` address for a local desk.

## Android debug APK

```bash
cd mobile/android
./gradlew assembleDebug
```

The debug APK is `mobile/android/app/build/outputs/apk/debug/app-debug.apk`.

## Google Play Console (AAB)

1. Create the app in Play Console with package name `com.oswalpumps.field`.
2. Create an upload keystore and keep the passwords outside git.
3. In Android Studio open `mobile/android`, then **Build → Generate Signed Bundle / APK → Android App Bundle**.
4. Upload the `.aab` to the internal testing track first.
5. Confirm the listing says Oswal Field and the privacy text covers camera, foreground location, and notifications for service visits.

Command-line release bundle, after the signing config is added in Android Studio:

```bash
cd mobile/android
./gradlew bundleRelease
```

The unsigned or signed bundle is under `mobile/android/app/build/outputs/bundle/`.

## Apple Developer / App Store Connect (IPA)

iOS signing needs a Mac. This Linux environment can generate and sync `mobile/ios`, and it cannot produce a signed `.ipa`.

On a Mac:

```bash
cd mobile
npm install
npx cap sync ios
npx cap open ios
```

In Xcode:

1. Select the **Oswal Field** target and set the team for `com.oswalpumps.field`.
2. Confirm Info.plist usage text for camera, location while using the app, microphone, and photo library.
3. **Product → Archive**.
4. Distribute the archive to App Store Connect / TestFlight.
5. Submit the build for review after the privacy answers match the usage descriptions.

## Permissions

Android asks for Internet, Camera, foreground fine and coarse location, and notifications. It does not request background location.

iOS explains camera, location while the app is open, microphone for site video, and photo library for visit proof.
