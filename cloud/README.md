# Wallet in a Linux Sandbox

Give the worker a small issue in plain English. It runs in a fresh Vercel Sandbox. GPT-6 Luna sees the issue and relevant source lines via AI Gateway. It can replace one existing home screen label or decline. The worker validates the edit, runs the build or refresh, waits for the new label using agent-device, takes a screenshot and disconnects. It never gives the model a shell. The launcher can run from a laptop or CI and handles snapshot restore, network policy, log streaming, artifact collection and shutdown.

- **native** compiles the original Java app and recompiles, signs and verifies a new Android APK. Only the changed APK is installed on ADC.
- **expo** starts Metro, installs the prepared Expo debug APK on ADC, verifies the original screen and edits the React Native source. The second verification runs without restarting or reinstalling. The debug build uses localhost for Metro via the forwarded device port.
- **ios** edits the same Expo example and sends the changed source through DeviceRouter for a sponsored iOS simulator build. The worker downloads the app and runs it on a run.cloud simulator. Linux orchestrates the Apple build. No local Xcode is required.

## Prepare a disposable snapshot

Use Node 24, pnpm 11.29.1, a Vercel-linked project with Sandbox and AI Gateway, and an Android SDK with accepted licenses. Start in the repository root. Supply a checkout of expo-explore containing the commit in fixtures.sh. The fixture uses synthetic demo data. The iOS build keeps its npm lockfile. Android imports it into pnpm.

    bash cloud/fixtures.sh /path/to/expo-explore
    node --env-file=.env.local cloud/prepare.mjs --prepare

The second command is billable. It uses two sequential five-minute maximum Sandboxes with 8 vCPUs and 16 GB each. The first installs the SDK, CLI and dependencies. The second assembles the debug APK. Slow cold Gradle builds can time out. There is no automatic retry or extension. Keep the printed WALLET_SNAPSHOT_ID in the launcher environment. Snapshots expire after one day. The benchmark used a manually prepared warm Gradle cache. The combined preparation script has not been timed live.

## Run one issue

Provide VERCEL_OIDC_TOKEN, WALLET_SNAPSHOT_ID and a dedicated AGENT_DEVICE_CLOUD_API_KEY to the launcher. Keep secrets out of the issue. Use only trusted fixtures. The network proxy injects authorization on matching requests. The guest can make authorized requests, so use a dedicated account with appropriate spending limits. Never expose this launcher publicly.

    node --env-file=.env.local cloud/run.mjs --live native "Rename the balance heading to Travel balance."
    node --env-file=.env.local cloud/run.mjs --live expo "Change the home balance title to Trip balance."
    node --env-file=.env.local cloud/run.mjs --live ios "Rename the home balance label to Vacation balance."

Each command permits one model request, one Sandbox with a five-minute hard timeout and at most one device booking capped at five minutes and USD 0.50. The iOS job rejects unsponsored builds. Provider jobs have their own lifecycle. If interrupted, check the device and build state in DeviceRouter. The Sandbox deadline does not cancel external jobs. No funds are added.

Export completed event files to build/cloud/Wallet.html and remove the temporary snapshot when finished.

    node cloud/replay.mjs build/cloud/*/events.ndjson
    node --env-file=.env.local cloud/prepare.mjs --delete

The offline viewer contains actual prompts, source changes and screenshots. Review them before sharing. Timings start inside the worker. They exclude the snapshot restore and Sandbox teardown.
