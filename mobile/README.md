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

**On your Android phone with Expo Go** (same Wi-Fi as the PC, or the PC's hotspot)

1. Install **Expo Go** from the Play Store.
2. Find the PC's address on the network: `ipconfig` (IPv4 of the Wi-Fi adapter, e.g. `192.168.1.20`).
3. Create `mobile/.env.local` with `EXPO_PUBLIC_API_ORIGIN=http://192.168.1.20:8000`.
4. Start the API so the phone can reach it: `uv run fastapi run app/main.py --host 0.0.0.0 --port 8000` (in `backend/`).
5. Allow the two ports through the Windows firewall once (an **administrator** terminal):

   ```bat
   netsh advfirewall firewall add rule name="TrustLinkTN API" dir=in action=allow protocol=TCP localport=8000
   netsh advfirewall firewall add rule name="TrustLinkTN app (Expo)" dir=in action=allow protocol=TCP localport=8081
   ```

6. `pnpm start`, then scan the QR code with Expo Go.

Expo Go has no push notifications, no "share to TrustLinkTN" and no screenshot blocking: those need a
development build (below).

**A real app on the phone (APK)**

- On this PC: run `scripts\android-setup.cmd` once (you accept Google's Android SDK licences; 5-7 GB),
  then `npx expo run:android` (emulator or a phone plugged in with USB debugging).
- Or in the cloud: `npx eas-cli@latest build --profile preview --platform android` (a free Expo account,
  you sign in yourself); the APK carries everything, for the jury phone. Set `EXPO_PUBLIC_API_ORIGIN` to the
  PC's address before the build.

## Commands

| | |
|---|---|
| `pnpm web` / `pnpm start` | browser preview / Expo for a phone |
| `pnpm sync` | bring the website's words, tokens, icons and helpers (never edit the copies) |
| `pnpm words` | merge each feature's own words (`src/features/*/messages.json`) |
| `pnpm gen:api` | API types from `docs/design/openapi.json` |
| `pnpm check` | sync + words checks, typecheck, lint, tests |
