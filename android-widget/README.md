# CP Pulse — Android Home-Screen Widget Companion

## What this fixes

The original React/Vite PWA only displayed raw JSON in Profile. Chrome-installed PWAs cannot register Android `AppWidgetProvider` widgets. This is an independent **native Android app** with an actual AppWidgetProvider (4×2-style widget), plus a deliberately small bridge through Android's standard Share sheet.

It shows the current **daily streak, weekly goal and next saved contest**. Tapping the widget opens CP Pulse in the regular browser, where Google Sign-In works. No embedded WebView authentication is used.

**Updates require the user to share again.** There is **no automatic background sync**, no push bridge, and no need to pass/store Google or Firebase tokens in the companion. It supports Android 8+ (API 26+). This release does not include an iPhone widget.

## Build & install on Android

1. Install a recent **Android Studio** on your computer and its Android SDK 35 / JDK 17.
2. Open **the `android-widget` folder** as a project. Allow Gradle Sync (Android Gradle Plugin 8.7.3 / Gradle 8.9; Android Studio downloads necessary dependencies). If Android Studio asks for a Gradle distribution, select Gradle 8.9 or generate a standard Gradle wrapper locally.
3. Select **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
4. The debug APK will be at `app/build/outputs/apk/debug/app-debug.apk`. Install this APK on your own Android device. For public distribution, produce and sign a release APK using your own signing key; do not redistribute a debug build as a public release.
5. On your phone, long-press the Android Home Screen → **Widgets** → **CP Pulse Widget** → drag onto Home Screen.
6. From Chrome Android: log in to your normal deployed CP Pulse → **Profile → Android Home-Screen Widget → Prepare Widget Data → Share to Android widget**. In Android Share choose **CP Pulse Widget**. The widget updates.
7. If Chrome has no Share option, tap **Copy data instead**, open the CP Pulse Widget app, paste, and tap **Sync pasted data**.

The web Profile button requires a **Vercel redeploy** of the modified source. The Android native APK requires building/installing separately. **Installing the PWA alone is not sufficient.**

## Security design

- Does not request INTERNET permission or use a WebView; Google authentication remains in Chrome.
- No account ID, email, handle, Firebase ID token, API key, or session cookie is included in the shared text.
- App processes only bounded `CP_PULSE_WIDGET_V1` prefixed snapshots; user expressly shares the snapshot via Android Share or local copy/paste.
- Saved only in app-private `SharedPreferences`; app backup disabled. Widget is readable on the unlocked home screen, so treat contest titles/streaks as locally visible information.
- Manual snapshot may become stale. Widget displays **Last synced** and never falsely claims live background updates.
- Do not accept pasted payloads from strangers as authoritative; they are not cryptographically signed. The companion cannot modify CP Pulse cloud data.

## Limitations & next phase

Automatically refreshing an authenticated Android widget requires a secure native login / pairing protocol, expiration and revocation, lifecycle/background scheduling, and separate engineering and device testing. This implementation intentionally does not store tokens or disguise a static widget as live. No .apk is included because Android SDK/Gradle are not installed in the review environment; Android Studio compilation/device testing are still required.
