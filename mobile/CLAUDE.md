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
`pnpm sync` (scripts/sync-shared.mjs) copies from the website: the words (`src/shared/messages`),
the design tokens (`src/shared/tokens.ts`), the icon table (`src/components/ui/icons.ts`) and the pure
helpers to the same paths (`src/lib/api/{auth,errors,hooks,lookup,reference,resource,frame,uploads,dev}.ts`,
`src/lib/auth/{session,store}.ts`, `src/lib/{ids,money,governorates,masked-text,routes,tiers}.ts`).
Files with the `SYNCED FROM` header are read-only here. A feature may share more pure files of its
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
  Screen with `back`, Header, BackButton, goBack, the auth fields PhoneRow / CodeBoxes /
  PasswordField / ErrorLine / ErrorBadge / OkBadge, the haptics tick / tap / buzz).
  Brand: `@/components/brand` (ProductPhoto + tintOf / categoryIcon / mediaUrl, PriceTag,
  SharedProduct, Seal, TunisiaFlag, LogoMark, Wordmark, Crescent). Use them before drawing your own.
- Data: `@/lib/api` (the typed client `api` + `unwrap`, the website's hooks `useMe`, `useCounters`,
  `useReference`, `createResource`, `ApiError` / `toApiError`); files from the phone:
  `pickFiles()` (photos, videos, the camera) or `pickDocuments({ types })` (PDFs and other files,
  the types from the website's accept lists) + `toUploadSource()` then the website's
  `uploadEvidence` / `uploadMedia`.
- Private screens: `useNoScreenCapture()` from `@/lib/no-capture` (`useNoScreenCaptureFirst` for a
  sheet) on any screen that shows evidence originals, a buyer's phone / address / record inside an
  order, or a watermarked buyer report; never elsewhere.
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
