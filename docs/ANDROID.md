# CDCMS Android App Guide

The Android client (`android/`) is written in Java (minSdk 26, targetSdk 34, Gradle 8.14.3, JDK 17+).

## Dependencies & Permissions

- `androidx.core:core:1.13.1` (required by `zxing-android-embedded` for camera permissions).
- `com.journeyapps:zxing-android-embedded:4.3.0` (offline camera QR decoding, no Google Play Services needed).
- Permissions in `AndroidManifest.xml`: `INTERNET` and `CAMERA` (`android.hardware.camera` set to `required="false"`).
- `PortraitCaptureActivity` locked to portrait orientation.

## Source Files (`android/app/src/main/java/com/samplecollege/cdcms/`)

| Class | Responsibility |
|---|---|
| `MainActivity.java` | Login screen, server URL switcher, role switching, QR scanner launch (`IntentIntegrator`), `onActivityResult`, and routing scanned students to `StaffReviewView` or `AdminOverviewView`. |
| `PortraitCaptureActivity.java` | Portrait subclass of `com.journeyapps.barcodescanner.CaptureActivity`. |
| `ApiClient.java` | HTTP calls, `autoDetectServer` (Wi-Fi-bound UDP `41234` discovery + parallel TCP `:3000` `/24` subnet fallback), `/api/health` verification (`cdcms-api`), `VERIFY_CODE_PATTERN`, `extractVerifyCode`, and `verifyClearanceCode`. |
| `StudentWorkspaceView.java` | Student clearance list, filters, Print/PDF export, and QR Pass dialog. |
| `StaffReviewView.java` | Office staff and instructor queues, bulk approve, deficiency flags, **Scan Student QR Pass** button, and matched-student banner. |
| `AdminOverviewView.java` | Admin summary, **Scan Student QR Pass** button, and Student QR Lookup card. |
| `UiKit.java` | Shared colors and UI helpers. |

## Local Wi-Fi & USB Testing

- **Wi-Fi auto-detect (no cable):** Run the backend with `HOST=0.0.0.0` and `ALLOW_LAN=YES` in `backend/.env` (the one-click starters configure this when you answer `y`) while the phone and PC share the same Wi-Fi network or hotspot. On startup, the app verifies `/api/health` (`cdcms-api`) by checking saved/local targets, sending interface-bound UDP `41234` discovery probes over Wi-Fi, and falling back to a parallel TCP `:3000` scan of the phone's `/24` subnet if the router blocks UDP broadcasts.
- **Manual Wi-Fi fallback:** If auto-detect cannot reach the PC (for example, client isolation or a custom port), tap **Change server** on the login screen and enter the PC's LAN IP (such as `192.168.1.25`). QR decoding runs locally on the phone, and `/api/verify/:code` runs over Wi-Fi.
- **USB (no Wi-Fi):** Run `adb reverse tcp:3000 tcp:3000` (`./scripts/dev-up.sh` handles this automatically when a device is connected), tap **Change server**, and pick **Local / USB** (`http://localhost:3000`).
