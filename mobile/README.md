# Helt mobile

The native Helt app for iPhone and Android: daily scores, a strength logger with progression targets, and live cardio and recovery sessions with a Bluetooth heart rate sensor. It talks to your own Helt server.

Built with Expo SDK 58, React Native 0.88 and TypeScript. This folder has its own dependencies and tests, and the web app's typecheck, tests and build skip it.

## Try it in Expo Go (simulated heart rate)

You need Node 22+ and the Expo Go app from the App Store or Play Store. Expo Go on iPhone runs only the newest SDK, so update it if it refuses to open the project.

```bash
cd mobile
npm install
npm start
```

Scan the QR code with the phone camera (iPhone) or Expo Go (Android), then tap **Explore Demo Mode**. The phone and the computer must be on the same network; use `npm start -- --tunnel` if they are not.

Demo Mode uses synthetic data, turns on the heart rate simulator and sends nothing to a server. Expo Go has no Bluetooth module, so real sensors need an installed build. `npm run web` opens a browser preview, which is useful for layout work. A browser cannot call a real server from there, because the API does not allow other origins.

## Connect your server

1. Set `MOBILE_API_KEY` on the server (`openssl rand -hex 32`) and redeploy. Set `APP_PASSWORD` too: a mobile key locks the web dashboard, and the password is how you sign in to it. See `.env.example` in the repository root.
2. In the app, open **Settings**, enter the server URL and the token, and tap **Test connection and save**.

The token is kept in the iOS Keychain or Android Keystore and goes only to the server it was saved for. Plain `http://` is accepted only for private network addresses. Android release builds block it even there, so use `https://`.

## Install a real build (live Bluetooth heart rate)

Builds run on Expo's servers (EAS), so no Mac with Xcode is needed. You need a free [Expo account](https://expo.dev). For iPhone you also need a paid Apple Developer Program membership.

EAS uploads the whole Git repository, minus files in `.gitignore`. Check that no secrets are tracked first.

```bash
cd mobile
npx eas-cli@latest login
npx eas-cli@latest init        # once: creates the project and adds its id to app.json
```

The bundle identifier is `dev.helt.app`. If you publish your own copy, change it in `app.json` for both platforms.

**TestFlight**

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

Sign in with your Apple account when asked and let EAS create the certificates. When Apple has processed the build, add yourself as an internal tester in App Store Connect and install it through TestFlight.

**Development build** (installed app that loads code from your computer)

```bash
npx eas-cli@latest device:create                                   # once per iPhone
npx eas-cli@latest build --platform ios --profile development
npm run start:dev-client
```

On iPhone, turn on Settings > Privacy & Security > Developer Mode before opening it.

**Android**: `npx eas-cli@latest build --platform android --profile preview` gives an APK to install directly.

### Pair a sensor

Open **Settings > Heart rate sensor > Scan for sensors**. Any device that broadcasts the standard Bluetooth Heart Rate Service (`0x180D`) works, including most chest straps. Wrist devices, including Fitbit Air, usually have to be told to share heart rate first, in their own settings or companion app. The app reconnects by itself after a dropout.

Check before relying on it: pair the sensor, lock the phone for ten minutes during a session, and confirm the heart rate curve has no gap.

## How it behaves

- **Progression targets** use double progression. When every working set at the top weight reached the top of the rep range, the load goes up and reps restart at the bottom. Otherwise each set gets one more rep. Load steps are 2.5 kg for barbells and lower body, 2 kg for dumbbells, 4 kg for kettlebells and 1.25 kg for upper-body cable and machine isolation. Estimated 1RM (Epley) can drop on the day the load goes up, because reps restart lower.
- **Offline**: a finished workout is stored on the phone first, then sent. It is removed from the phone only after the server returns the stored copy. Retries reuse the same id, so the server keeps one copy. Each workout is bound to the server that was connected when you finished it. After a switch to another server it waits, and Settings lets you send it to the new one or delete it. Settings shows anything still waiting, with a manual sync.
- **Simulated heart rate** is marked `SIM` and is never sent to a server.
- **Strain** uses the same formula as the web app. Without heart rate it is estimated from time.
- **GPS** records distance, pace and 1 km splits. The route is not stored.
- **Rest timer** vibrates only while the app is open. The screen stays awake during a workout.
- Weights and distances are in kg and km.

## Development

```bash
npm run typecheck
npm test
npm run doctor
```

| Path | Contents |
| --- | --- |
| `app/` | Screens (Expo Router) |
| `src/lib/` | Logic without React Native UI: sensor parser, strain, targets, offline queue, API |
| `src/state/` | App state and persistence |
| `src/components/` | Shared UI |
| `plugins/` | Native config changes applied at build time |

`src/lib/__tests__/server-contract.test.ts` runs this app's payloads through the web app's own validation and strain code. It needs `npm install` in the repository root and is skipped otherwise.
