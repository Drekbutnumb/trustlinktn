# TrustLinkTN — the phone app

The website on a phone (Expo SDK 57, React Native, Expo Router). Same backend, same rules, same words and
colours (shared with `frontend/` by `pnpm sync`). Rules for building screens: `CLAUDE.md`.

## Run it

Install once: `pnpm install` (in `mobile/`).

**In the browser (quick look, what Claude uses to check screens)**

```bash
pnpm web
```

Opens http://localhost:8081 and talks to the e2e API on http://127.0.0.1:8001.

**On your Android phone with Expo Go** (same Wi-Fi as the PC, or the PC's Mobile Hotspot)

1. Install **Expo Go** from the Play Store.
2. Prepare the PC once: section **Phone on the network** below (addresses in `.env`, firewall, storage port).
3. Run `demo-start.cmd` at the repo root: services, API, worker, website and Expo, each in its own window.
   It ends with the **phone check**: one line per need, `[ok]` or `[fix]` with the command to run.
4. Scan the QR code of the Expo window with Expo Go.

By hand instead of `demo-start.cmd`: the API with `uv run fastapi run app/main.py --host 0.0.0.0 --port 8000`
(in `backend/`), the website with `pnpm build && pnpm start` (in `frontend/`), then `pnpm start` here.

Expo Go has no push notifications, no "share to TrustLinkTN" and no screenshot blocking: those need a
development build (below).

## Phone on the network

A phone is not the PC: everything the app opens must use the PC's address on the network, never
`127.0.0.1` (that is the phone itself).

| What | Port | Where the address comes from |
|---|---|---|
| API | 8000 | `EXPO_PUBLIC_API_ORIGIN` when set; else the PC in Expo's QR code |
| Website (shared links, "open on the website") | 3000 | `EXPO_PUBLIC_WEB_ORIGIN` when set; else the API's PC on port 3000 |
| Storage (uploads, proof, photos) | 8333 | the API signs these links with `S3_PUBLIC_ENDPOINT_URL` (repo `.env`) |
| Expo (Expo Go only) | 8081 | the QR code (`demo-start.cmd` puts the chosen address in it) |

`EXPO_PUBLIC_*` go in `mobile/.env.local` (optional for Expo Go) or in `eas.json` (the APK); the rule
is in `src/lib/config.ts`. Find the PC's address with `ipconfig` (IPv4 of the Wi-Fi adapter, e.g.
`192.168.1.20`). With the PC's **Mobile Hotspot** (Windows Settings > Network > Mobile hotspot) it is always
`192.168.137.1`, on any Wi-Fi: the best choice for the jury.

Once per PC (the commands use `192.168.137.1`; put your address instead if you use another one):

1. Repo `.env`: `S3_PUBLIC_ENDPOINT_URL=http://192.168.137.1:8333` and
   `PUBLIC_BASE_URL=http://192.168.137.1:3000` (links in messages, receipts, QR codes). Restart the API and
   the worker. The website on the PC then also loads files from that address: it works while the address
   exists (hotspot on) and step 3 is done; for work without a phone, empty the two values again.
2. Firewall, in an **administrator** terminal:

   ```bat
   netsh advfirewall firewall add rule name="TrustLinkTN API" dir=in action=allow protocol=TCP localport=8000
   netsh advfirewall firewall add rule name="TrustLinkTN website" dir=in action=allow protocol=TCP localport=3000
   netsh advfirewall firewall add rule name="TrustLinkTN app (Expo)" dir=in action=allow protocol=TCP localport=8081
   netsh advfirewall firewall add rule name="TrustLinkTN storage" dir=in action=allow protocol=TCP localport=8333
   ```

3. Storage runs in WSL, and WSL passes its ports to `127.0.0.1` only. Pass 8333 on from the network
   address (same administrator terminal; one rule per address, it stays after a restart):

   ```bat
   netsh interface portproxy add v4tov4 listenaddress=192.168.137.1 listenport=8333 connectaddress=127.0.0.1 connectport=8333
   ```

   If the rule exists but the phone check still says storage does not answer: `Restart-Service iphlpsvc`
   (administrator). Remove a rule: `netsh interface portproxy delete v4tov4 listenaddress=<address> listenport=8333`.

Check it any time: `powershell -NoProfile -ExecutionPolicy Bypass -File scripts\demo.ps1 phone-check`
(repo root). Then, on the phone: sign in, add a photo to a claim (upload), open a store page (photos)
and share a dispute (website link).

## A real app on the phone (APK)

- On this PC: run `scripts\android-setup.cmd` once (you accept Google's Android SDK licences; 5-7 GB),
  then `npx expo run:android` (emulator or a phone plugged in with USB debugging).
- Or in the cloud, the **jury APK**: `npx eas-cli@latest build --profile preview --platform android` (a free
  Expo account, you sign in yourself); the APK carries everything.
  - Its addresses are fixed when it is built: the `preview` profile of `eas.json` says
    `EXPO_PUBLIC_API_ORIGIN=http://192.168.137.1:8000` and `EXPO_PUBLIC_WEB_ORIGIN=http://192.168.137.1:3000`
    (the PC's Mobile Hotspot). The cloud build never sees `mobile/.env.local` (git ignores it). For another
    address, change the two values in `eas.json` before the build.
  - The demo PC speaks plain `http://`, which Android blocks in a release APK: the local plugin
    `plugins/with-cleartext-traffic.js` (in `app.json`) allows it (`android:usesCleartextTraffic`). Check
    without building: `npx expo config --type introspect` shows it under `android.manifest`. The
    `production` profile turns it off (`TRUSTLINK_CLEARTEXT=0`).
  - Website links open in the app: a link to `http://192.168.137.1:3000` (an order link in a WhatsApp
    message, a trust card, a receipt, a dispute, a store, a product, a post, an order, the e-mail confirmation)
    offers "Open with TrustLinkTN" (`android.intentFilters` in `app.json`; change the host there with
    `eas.json`'s). Expo Go cannot do this: it only opens `trustlinktn://` links.
  - On demo day: Mobile Hotspot on, the jury phone joins it, `demo-start.cmd`, every phone-check line
    `[ok]`, then sign in on the APK once (a demo persona from Profil) before the jury arrives.

## Commands

| | |
|---|---|
| `pnpm web` / `pnpm start` | browser preview / Expo for a phone |
| `pnpm sync` | bring the website's words, tokens, icons and helpers (never edit the copies) |
| `pnpm words` | merge each feature's own words (`src/features/*/messages.json`) |
| `pnpm gen:api` | API types from `docs/design/openapi.json` |
| `pnpm check` | sync + words checks, typecheck, lint, tests |
