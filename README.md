# Mobile Agent Lab

For the Linux-hosted agent with Java recompilation, Expo Fast Refresh and iOS builds, see [Cloud Wallet](cloud/README.md). To replay all three recorded runs offline, run `node cloud/replay.mjs` with Node 24 and open `build/cloud/Wallet.html`. This uses the bundled sample data and makes no network requests.

## Original Android demo

A local coding agent edits a small synthetic Wallet. Vercel Sandbox compiles and signs the edited Android app. DeviceRouter supplies an ADC phone, and agent-device verifies a visible label, freezes a sample card and restores it. Watch the timeline, inspect the patch, or scrub the captured screens. Only the build runs in Vercel Sandbox.

![Wallet after the Android test](preview.png)

## Replay without credentials

```sh
git clone https://github.com/callstackincubator/mobile-agent-lab.git
cd mobile-agent-lab
npm ci
npm start
```

Use Node 24. Visit http://127.0.0.1:4338. Replay, Code changes and Import replay are offline. Run `npm run export` to make build/Wallet-replay.html, a self-contained copy of the bundled run with live execution disabled. The in-app export button saves a JSON event list, including prompt, diff and screenshots. Review all of them before sharing.

### Recorded run · 29 December 2026

One complete run took **135.3 seconds**. Codex changed three lines in 45.4 seconds. The fresh Vercel Sandbox took 77.0 seconds including toolchain setup, compilation and signature verification (12.4 KB APK). Booking, installing, testing and disconnecting took 12.9 seconds. These timings describe one run.

The screenshots show Travel wallet in dark mode with its balance hidden. The runner checked a visible label, then asserted “Card frozen” and “Card active” on the cloud phone. The replay uses three real screenshots. It contains no continuous stream.

## Live execution

Use a trusted workstation. This is a local development server. Never expose it via port forwarding or deploy it as a public agent endpoint. A signed-in, quota-controlled service and a separate credentialed worker are prerequisites for hosting live runs.

1. Install the Codex CLI, sign in and confirm `codex login status`. The read-only editor requests a structured patch to the bundled Java fixture. Try a short headline, theme or balance edit. Arbitrary project imports and open-ended implementation tasks are outside the current demo.
2. With the Vercel CLI, link your project using `vercel link` and run `vercel env pull .env.local` for OIDC. Use a dedicated project. Refresh the token when expired. Do not commit environment files.
3. Configure an amd64 Vercel Sandbox snapshot with Java 17+, zip and Android SDK 35 (build-tools 35.0.0) at /opt/android-sdk via ANDROID_SNAPSHOT_ID. Alternatively, if you have accepted the [Android SDK terms](https://developer.android.com/studio/terms), set ANDROID_SDK_LICENSE_ACCEPTED=1 to download pinned tools on each fresh VM. The sandbox disables networking before receiving the edited source. It stops before the device booking.
4. Install agent-device, the @agent-device/adc plugin and Android platform-tools. Put adb on PATH. Set AGENT_DEVICE_CLOUD_API_KEY to a dedicated key for watch-only streaming, or run `agent-device auth login`, confirm the account, and set ALLOW_CLI_LOGIN=1 for step captures only. Only CLI login was tested live. A missing viewer URL falls back to screenshots. Browser framing restrictions may also prevent live video.
5. Restart `npm start` after changing local environment settings. Choose New run, review the request and approve costs. One run at a time. The device is capped at five minutes and $0.50. Sandbox lifetime is five minutes. Codex and Sandbox costs are outside the device cap. Stop aborts the request and asks the runner to clean up. After a crash, check the Vercel Sandbox and DeviceRouter dashboards for remaining resources.

The viewer link is sent only to the local viewer and excluded from replay events. Live results remain in the page until exported or replaced. Tool and source data leave this machine for the selected model, Vercel and the device provider. Use only synthetic inputs. The Android app is an offline Java sample, not the Expo Wallet fixture. See android/LICENSE for build-script attribution.

## Tests

`npm test` runs offline with mock cloud and device adapters. Running `bash android/build.sh` builds locally with the Android SDK and Java installed. The sample uses Geist and Geist Mono under their bundled OFL licenses.


Run `npx playwright install chromium` and `npm run test:ui` for the desktop and phone-width replay checks. CI has no cloud credentials. Only run `npm run test:ui -- --live` if you approve the costs above. That command submits the prompt through the UI and saves a fresh replay under build/live.json.
