# mobile/ — the TrustLinkTN phone app (Expo SDK 57, React Native 0.86, Expo Router)

Read `AGENTS.md` here too (Expo changes every SDK: read the versioned docs, never trust memory;
SDK 56+ Expo Router has its own navigation, never import `@react-navigation/*`).

## What it is
The website (`frontend/`) on a phone: the **same backend, the same rules (root CLAUDE.md "Hard rules"
apply in full), the same words, colours and behaviour**, adapted to touch with its own phone touch.
Every screen mirrors a website feature: read `frontend/src/features/<f>/` (components, data.ts,
api.ts, hooks) and its drawing (`docs/design/*.dc.html`) before building, and keep its behaviour,
states, rules and wording. Moderator pages stay on the website.

## Shared with the website (never edited here)
`pnpm sync` (scripts/sync-shared.mjs) copies from the website: the words (`src/shared/messages`: only
the namespaces the app reads with `useTranslations("<ns>")`; reading a new one means running `pnpm sync` again),
the design tokens (`src/shared/tokens.ts`), the icon table (`src/components/ui/icons.ts`) and the pure
helpers to the same paths (`src/lib/api/{auth,errors,hooks,lookup,reference,resource,frame,uploads,dev}.ts`,
`src/lib/auth/{session,store}.ts`, `src/lib/{ids,money,governorates,masked-text,routes,tiers}.ts`).
The files listed in `scripts/sync-shared.mjs` (`FILES`, and each feature's `shared.json`) are read-only here. A feature may share more pure files of its
website feature: list them in `src/features/<f>/shared.json` (paths inside `frontend/src/features/<f>/`),
run `pnpm sync`, import them from `src/features/<f>/web/...`. `pnpm gen:api` regenerates the API types
from `docs/design/openapi.json`.

## Where things go
- `src/app/` routes only (thin: render the feature's screen). Paths are the website's URLs
  (`/disputes/[id]`, `/stores/[slug]`, `/orders/[id]`, `/market`, `/products/[id]`...), the tabs live in
  `src/app/(tabs)/` (home, check, claim, communities, profile), so a shared link opens the same page.
- `src/features/<f>/` one folder per feature: `components/`, `data.ts` (lists = data arrays),
  `api.ts`, `index.ts` (public entry), `messages.json` (app-only words), `__tests__/`.
  Features never import each other's internals (only `@/components/ui`, `@/lib/*`, `@/theme`, and a
  feature's `index.ts`).
- Kit: `@/components/ui` (Text/Title/Label, Kicker, SectionLabel, Icon, IconButton, Button, Card,
  Chip, OutlineChip, Badge, Avatar, ListRow, Divider, DashedLine, Skeleton, EmptyState, Input,
  SearchField, Segmented, SwitchRow, Pill, OptionRow, StepBar, Sheet, DateSheet, Toast, TierChip,
  Window / Presence, FadeIn / useReveal, ProgressFill (the motion: "Motion" below),
  Screen with `back`, Header, BackButton, goBack, the auth fields PhoneRow / CodeBoxes /
  PasswordField / ErrorLine / ErrorBadge / OkBadge, the haptics tick / tap / buzz).
  Brand: `@/components/brand` (ProductPhoto + tintOf / categoryIcon / mediaUrl, PriceTag,
  SharedProduct, Seal, TunisiaFlag, LogoMark, Wordmark, Crescent). Use them before drawing your own.
- Data: `@/lib/api` (the typed client `api` + `unwrap`, the website's hooks `useMe`, `useCounters`,
  `useReference`, `createResource`, `ApiError` / `toApiError`); files from the phone:
  `pickFiles()` (photos, videos, the camera) or `pickDocuments({ types })` (PDFs and other files,
  the types from the website's accept lists) + `toUploadSource()` then the website's
  `uploadEvidence` / `uploadMedia`. A screen whose data could not load because the API did not answer
  (`isTransient(error)` from `@/lib/load`: network, 5xx, 429) shows `LoadFailure` (the website's words, a
  "Réessayer" that loads again), never a false empty list; `e2e-web/crawl-failures.spec.ts` checks every screen.
- Offline copy: `withOffline(OFFLINE_KEYS.<x>, load)` from `@/lib/offline` returns `{ value, offlineAt }`
  (the saved copy only on a dropped network); show `<OfflineBand at={offlineAt} />`
  (`@/lib/offline/OfflineBand`) and turn the screen's actions off while `offlineAt` is set. Only the user's
  own lists and public store facts: never a store's view of a buyer, a phone lookup, evidence or staff data.
  The copy is wiped at sign-out and on an account switch (`bindOfflineToAuth` in the auth provider).
  With no saved copy, a dropped network still ends in `LoadFailure` (withOffline throws the error).
- Private screens: `useNoScreenCapture()` from `@/lib/no-capture` (`useNoScreenCaptureFirst` for a
  sheet) on any screen that shows evidence originals, a buyer's phone / address / record inside an
  order, or a watermarked buyer report; never elsewhere.
- The guide "Premiers pas" (`@/features/guide`, `GuideHost` over the navigator in `src/app/_layout.tsx`;
  docs/contracts/guide.md section 3): the part a step lights up carries `useGuideAnchor("<anchor>")`'s
  props (`<View {...useGuideAnchor("orders")}>`; the anchors are the website's data.ts `anchor`s, one
  per anchor per screen). A part that may sit low in a long list passes `{ reveal }` (its list scrolls
  to it). Moving, renaming or removing an anchored part keeps its anchor (or moves it with the part).
- Shares into the app (`@/lib/share`, `ShareReceiver` in the shell): a shared link opens Vérifier, shared
  files join the next claim's proofs. Push: `@/lib/push` (`PushBridge` in the shell). Both need a
  development build or the APK (README "What needs a real build").
- Words: the website's namespaces first (`useTranslations("home")`, `("dispute")`...: identical
  wording). Only words the website does not have go in `src/features/<f>/messages.json`
  (`{ "fr": {...}, "ar": {...}, "en": {...} }`, real Arabic), read as `useTranslations("app.<key>")`;
  then `pnpm words`. Never edit `src/messages/*.json` or `src/shared/*` by hand.
- `@/lib/i18n`: `useTranslations`, `useFormatter`, `useLocale`, `useAppLocale()` (`rtl`). The time zone
  is Africa/Tunis, as on the website.

## Look and feel
- Only theme tokens: `useTheme()` / `makeStyles((t) => ...)` (`t.colors.*`, `t.radii.*`,
  `t.durations.*`, `t.shadows.*`); never a raw colour or radius. Dark by default, light must work too.
- Fonts through `<Text face="display|sans|mono" weight size tone>`; Arabic switches faces by itself.
- RTL: use `start`/`end`, `marginStart`/`paddingEnd`, `flexDirection: "row"` (flips in Arabic); no
  `left`/`right`.
- Phone touch: the website's windows and dialogs become `Sheet`s; the main action of a screen sits in
  `Screen`'s `footer`; lists are `FlatList` with pull to refresh; tap targets >= 44 px; `Button`
  gives a light haptic; share with React Native's `Share`, copy with `expo-clipboard`, open the
  website with `Linking` + `webOrigin()`; photos with `pickFiles({ camera })`; images with `expo-image`
  (prefix relative URLs with `apiOrigin()`); motion respects `t.reducedMotion`.
- Facts only, never labels; tiers describe the evidence state; originals never on public screens.

## Motion (one language, the website's too: calm, precise, quick; never a bounce)
- The numbers live in `src/components/ui/motion.ts` only (`SPRINGS` critically damped, `EXITS`,
  `FADES`, `TRAVEL`; the timed ones are the website's window tokens, synced: `durations.win`,
  `drawerOut`, `easings.emph` / `exit`...); only transforms and opacity move, on the UI thread
  (Reanimated worklets, or Animated with the native driver); never `width` / `height` / `top` on the
  JS thread (a bar's fill is `ProgressFill`). Reduced motion (`t.reducedMotion`: the phone's
  setting, Android's "Supprimer les animations", Paramètres): nothing moves, at most a fade.
- Screens: set once in the layouts (`useStackMotion`, `useTabMotion`, `ScreenEnter` in `screenLayout`):
  a push slides in from the end side (Android `ios_from_right` / `ios_from_left` in Arabic, iOS its own
  push and swipe back), tabs fade through, a route that is a window (a close cross) is listed in
  `MODAL_ROUTES` of `src/app/_layout.tsx` and rises. Never set `animation` on a screen yourself.
- Windows: every window is the kit's `Window` (under `Sheet`; `kind="screen"` for a full-screen one,
  `"photo"` for a picture; `dismissible={false}` for a decision): never a `Modal` of your own. A
  window drawn only while open (`open ? <Body/> : null`) goes in `<Presence open={open}>` so it closes
  with its motion; a window keeps what it showed while it closes. Toasts: `useToast()` (from the top).
- Small things: pressables come from the kit (`Button`, `Card`, `ListRow`, `Chip`, `ScalePressable`,
  `usePressScale`: the press spring); a list's first rows that replace skeletons fade in once:
  `const fresh = useReveal(!loading)` and `<FadeIn active={fresh}>` around each row (no cascades).
- Tests: Reanimated and the gesture handler run in Jest through their official mocks (jest.setup.js,
  package.json `setupFiles`); animations end on timers (`jest.advanceTimersByTime` under fake timers).

## Rules for helpers
- Touch only your feature folder, your route files, your `shared.json` / `messages.json`. Never edit
  `src/components/ui`, `src/lib`, `src/theme`, `src/shared`, `src/app/_layout.tsx`,
  `src/app/(tabs)/_layout.tsx`, `src/app/(tabs)/profile.tsx`, `src/features/shell`, `scripts/`,
  `package.json`. Need a kit piece or a package? Build it inside your feature and report it.
- No new packages (downloads need the user's OK).
- Questions: never stop to ask; take the website's choice (or the sensible one) and report it.
- Checks at the end only: `npx tsc --noEmit -p .`, `npx eslint <your files>`, `npx jest <your tests>`;
  one look in the browser preview (http://localhost:8081, 375 x 812, dev persona switch in Profil),
  write files whole (a syntax error anywhere breaks everyone's preview).

## Commands
`pnpm web` (browser preview on :8081, API http://127.0.0.1:8001 = the e2e copy), `pnpm start` (Expo for
a phone: set `EXPO_PUBLIC_API_ORIGIN=http://<PC IP>:8000` in `.env.local`), `pnpm sync`, `pnpm words`,
`pnpm gen:api`, `pnpm check` (sync + words checks, typecheck, lint, tests).
