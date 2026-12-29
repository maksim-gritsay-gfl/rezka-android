# Rezka: HDRezka app for Android, Android TV and Google TV

**An unofficial HDRezka client that lets you watch the films and series from the HDRezka website in a Netflix-style experience, like a premium streaming platform.** It tracks the films and episodes you have watched, so you can continue exactly where you left off. It works on any Android device: phones, tablets, Android TV, Google TV, Chromecast with Google TV, Fire TV and TV boxes.

The layout adapts to each device. Phones and tablets get touch controls, and TVs get a remote friendly interface.

<p align="center">
  <img src="screenshots/tv-home.jpg" width="49%" alt="Rezka home screen on Android TV">
  <img src="screenshots/tv-details.jpg" width="49%" alt="Film details on Google TV">
  <img src="screenshots/tv-search.jpg" width="49%" alt="Search with on-screen keyboard on Android TV">
  <img src="screenshots/tv-categories.jpg" width="49%" alt="Browse categories on Android TV">
</p>
<p align="center">
  <img src="screenshots/tablet-home.jpg" width="58%" alt="Rezka on an Android tablet">
  <img src="screenshots/phone-home.jpg" width="19%" alt="Rezka on an Android phone">
  <img src="screenshots/phone-details.jpg" width="19%" alt="Film details on an Android phone">
</p>

Looking for iPhone? See [rezka-ios](https://github.com/lastrowcritic/rezka-ios). Want your history on every device? Host your own [rezka-sync-server](https://github.com/lastrowcritic/rezka-sync-server).

## Disclaimer

This project is only a client. It does not host, upload, store or distribute any films, series or other media. Everything you see in the app is loaded directly from the third party HDRezka website. We are not affiliated with that website and are not responsible for its content, its availability or how it is used. You are responsible for following the laws of your country when using it.

## What it does

- **Browse** the live catalogue: new releases, popular titles, genres, categories and collections.
- **Search** with Latin and Cyrillic keyboards, including an on-screen keyboard for the TV remote.
- **Title pages** with poster, rating, description, cast and crew, comments, franchises and related titles.
- **Choose** the voice-over (translation), season, episode and video quality.
- **Watch** in a native video player with seeking, quality switching, subtitles and media remote buttons.
- **Continue watching** from exactly where you stopped. Each episode remembers its own position.
- **Autoplay** the next episode after a short countdown, even across seasons. You can turn it off.
- **Download** films and episodes to watch offline.
- **Hide countries** you are not interested in, across the whole app.
- **Watchlist**, viewing history and your own video links.
- **Sync** your history across devices with your own server (optional).
- **Updates itself.** The app tells you when a new version is published here and installs it in one step.

All of your data stays on your device. The app has no analytics and no server of its own.

## Rezka account (optional)

Select a trusted HTTPS mirror in **Settings → Mirror domain**, then open **Rezka account** and sign in with your email or username and password. Check the displayed address before signing in. If website verification appears, complete it and submit the form again.

Android uses the site's cookies for matching requests, including catalogue pages, search, stream requests and downloads. Persistent cookies survive restarts until they expire. The app does not save the password or resend it when switching mirrors. Sign in separately on another mirror if needed. **Sign out** clears the selected mirror's local account session. History sync has its own sign-in.

In live mode, **Continue watching** and **Library → History** read the signed-in mirror’s `/continue/` page when the app opens, returns to the foreground or exits video playback. Both views share a local cache of up to 500 website titles for the current mirror. After confirming sign-in, the app shows cached results while it refreshes in the background. Library also includes completed titles saved by the app. Clearing app history leaves your Rezka account unchanged. Local playback positions take priority. Website-only entries show the site's progress label and open title details. They do not supply an exact resume position. Imported rows stay out of history sync. During live playback, the app sends the first valid progress checkpoint to the signed-in mirror, then saves roughly every 30 seconds and on pause, completion or exit. Periodic progress saves do not reload history. It skips personal videos, offline files and preview content. Failed uploads do not interrupt local saves.

The local Vite development server keeps separate in-memory cookie jars for each browser and mirror. Restarting the server ends those sessions.

## Sync across devices (optional)

Your history and the position in each episode can follow you between your phone, tablet, TV and iPhone. Sync uses a small server that you host yourself: [rezka-sync-server](https://github.com/lastrowcritic/rezka-sync-server). It is a few PHP files that run on almost any web hosting plan, and its README explains the setup step by step.

Then open **Settings → Sync across devices** in the app, enter your server address and sign in. Sync is off until you do this.

## Install

Download the latest `.apk` file from [Releases](https://github.com/lastrowcritic/rezka-android/releases/latest).

- **Phone or tablet:** open the downloaded file and allow installing apps from that source when asked.
- **Android TV / Google TV:** install a file manager or the "Downloader" app on the TV and open the `.apk` from there. You can also install from a computer with `adb install Rezka-<version>.apk`.

The app requires Android 7.0 or newer.

## How it works

The interface is a React web app running inside a native Android shell ([Capacitor](https://capacitorjs.com)). Everything that needs the device, such as networking, the video player, downloads and website checks, is handled by native Android code.

1. **Finding a working website address.** HDRezka is available on many mirror domains, and some are blocked in some countries. When the app starts, it downloads the list in [`mirrors.json`](mirrors.json) from this repository and picks the first mirror that responds. You can also choose a mirror yourself in Settings.
2. **Reading pages.** The app downloads the website's HTML pages and reads the titles, posters and details from them.
3. **Getting the video.** When you press play, the app asks the website for the video links, in the same way the website's own player does. The website hides those links in an encoded form. The app decodes them and plays the video with Android's Media3 player.
4. **Website checks.** Sometimes the website shows a "checking your browser" page. The app opens it in a normal browser window, waits for it to finish and then continues. If the page needs you, for example to tick a box, it is shown to you.

Your progress is saved every few seconds while you watch, and when you pause or leave the player.

### Website client

The app uses [rezka.js](https://www.npmjs.com/package/rezka.js) for catalogue browsing, search, title and person details, comments and stream decoding. Its Node HTTP client cannot run in a WebView. The adapter in [rezkaTransport.ts](src/core/rezkaTransport.ts) sends requests through the Android session or the Vite preview proxy. Local parsing covers collections, episode lists, extra metadata and incomplete mirror layouts.

The integration pins version 1.0.4 because it imports internal parser modules. Before upgrading, review the Vite transforms for browser compatibility and safe parsing of player arguments, then run `npm test` and `npm run build`.

### Episode thumbnails (optional)

Episode cards show the main catalogue image by default. To load episode stills in the live catalogue, paste your TMDB **API Read Access Token** or **API Key** into **Settings → Episode thumbnails** and select **Apply**. The app saves the credential on this device. Leave the field empty and select **Apply** to return to the main image. [TMDB API account settings](https://www.themoviedb.org/settings/api)

For a personal build, set `VITE_TMDB_READ_ACCESS_TOKEN` or `TMDB_API_KEY` in the git-ignored `.env.local` file before starting Vite or building the app. If both are set, the read access token is the default. Settings can override the default. Vite embeds the selected credential in the app, so use the Settings field for builds you distribute.

Episode cards use TMDB stills when available, then fall back to the TMDB series backdrop or the catalogue artwork. This product uses the TMDB API but is not endorsed or certified by TMDB.

## Build it yourself

You need:

- Node.js 24
- JDK 21
- The Android SDK with Platform 36 and Build Tools 35 (installed with [Android Studio](https://developer.android.com/studio))

Run these commands from the project root. Set `ANDROID_HOME` to your SDK folder if it is outside the standard location. On macOS, select JDK 21 in the current terminal to avoid Gradle compatibility errors with newer Java versions.

```sh
export JAVA_HOME=$(/usr/libexec/java_home -v 21)
```

Install dependencies once after cloning and again when the lockfile changes.

```sh
npm ci
```

### Sync and run in Android Studio

```sh
npm run android:sync
npx cap open android
```

`android:sync` builds the web app and copies its assets and Capacitor configuration into the Android project. In Android Studio, select a device or emulator and press **Run ▶**. After editing React, TypeScript or CSS, run `npm run android:sync` again before pressing **Run**. You can leave Android Studio open.

### Build and install a debug APK

```sh
npm run android:build
```

This command includes `android:sync` and runs Gradle. With `REZKA_KEYSTORE` unset, it creates `Rezka-<version>-debug.apk` in the project root.

Start an emulator or connect a device with USB debugging enabled. With Android SDK Platform Tools on your `PATH`, run the following commands to install the debug APK and launch Rezka. The `-r` flag preserves existing app data.

```sh
adb devices
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
adb shell am start -n app.rezka.tv/.MainActivity
```

If multiple devices are listed, add `-s <serial>` immediately after `adb` in both the install and launch commands.

### Build a signed release APK

To build a signed release APK instead, create a keystore once and set these variables before building:

```sh
keytool -genkeypair -v -keystore rezka.jks -alias rezka -keyalg RSA -keysize 4096 -validity 10000
export REZKA_KEYSTORE="$PWD/rezka.jks" REZKA_KEY_ALIAS=rezka
export REZKA_KEYSTORE_PASSWORD='...' REZKA_KEY_PASSWORD='...'
npm run android:build
```

Keep the keystore safe and out of the repository. Android only installs an update when it is signed with the same key as the installed app.

### Try the interface on a computer

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:5173/?preview=1 for sample titles, or open http://127.0.0.1:5173/ and select **Live catalogue** in Settings. Arrow keys move, Enter selects, and Escape goes back.

When `rezka.ag` asks for verification in the local web app, install the companion in Chrome. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select this repository's `web-extension` folder. Reload the local app, select `rezka.ag` under **Mirror domain**, and click **Continue verification** when prompted. Complete the check in the mirror tab, then return to the app and select **Try again**. Keep the mirror tab open while browsing. The companion uses that tab's browser session for catalogue and other title lookups. It supports `rezka.ag` and the local development app on port 5173. The website account and history sync still use the existing proxy.

### Run it in the Android TV emulator

```sh
npm run tv
```

This starts an Android TV emulator, then builds, installs and opens the app. It needs the Android TV system image in your Android SDK.

## Tests

```sh
npm test
```

These tests check page parsing, video link decoding, mirror switching, remote control navigation and saved progress against sample data, so no internet connection is needed. `npm run test:live` runs the same checks against the real website.

## Project layout

| Folder | What is inside |
| --- | --- |
| `src` | The interface: screens, navigation and styles |
| `src/core` | Website access: mirrors, page parsing, video link decoding, saved history |
| `src/components` | Shared interface parts such as cards and the browser preview player |
| `android/app/src/main/java` | Native Android code: video player, downloads, networking and website checks |
| `tests` | Automated tests |
| `scripts` | Build and emulator helpers |

## Updating the mirror list

Edit [`mirrors.json`](mirrors.json) and push to the `main` branch. Installed apps download the new list the next time they start.

## Keywords

HDRezka app, HDRezka client, HDRezka Android, HDRezka Android TV, HDRezka Google TV, Rezka APK, HDRezka APK, watch films and series on Android TV, unofficial HDRezka player. Приложение HDRezka для Android и Android TV, клиент HDRezka (Rezka, Резка), смотреть фильмы и сериалы на телевизоре, продолжить просмотр с того же места.

## Known limits

The website can change its layout or its video encoding at any time, which can break parts of the app until it is updated.
