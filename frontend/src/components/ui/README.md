# `src/components/ui` — the primitives

Hand-written shadcn-style building blocks (`cva` + `cn()`, no shadcn CLI, no Radix) in the
language of the approved drawing (`docs/design/landing-desktop.dc.html`): glass panels
(`--panel`, 1px `--line` / `--line-hi` borders, top highlight hairline, `--shadow-md/lg`,
14px blur), Space Grotesk titles, IBM Plex Sans text, JetBrains Mono data, the flag red as
the only accent. Every colour, radius, shadow and timing is a token from
`src/styles/tokens.css` (`bg-panel`, `text-muted`, `border-line-hi`, `var(--shadow-lg)`…);
red tints are `color-mix(in srgb, var(--red) N%, transparent)`. No component contains a
user-facing string: every label (`closeLabel`, `label`, `title`…) comes from the caller,
who reads it from `messages/*.json`.

Import from the barrel: `import { Button, Dialog, useToast } from "@/components/ui"`.

Conventions shared by every piece: a real element with a red `focus-visible` ring
(`focusRing` / `focusRingInset` from `@/lib/utils`), `data-slot="…"` on the parts (for
tests and CSS hooks, never class names), `asChild` where a `Link` should be the element,
motion off under `prefers-reduced-motion`, both themes readable.

## Basics (see each file's doc comment)

| Piece                                                           | File                   | What                                                                                                                                                             |
| --------------------------------------------------------------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Button`                                                        | `button.tsx`           | primary (red, glow hover) · outline · secondary · subtle · ghost · whatsapp · link · marker; sizes sm 32 / md 40 / lg 46 / xl 60 / icon 44; `loading`, `asChild` |
| `Chip`                                                          | `chip.tsx`             | neutral · strong · red · accent · green · warn · faint; sm / md; `dot`                                                                                           |
| `Card` + `CardEyebrow` `CardTitle` `CardDescription` `CardIcon` | `card.tsx`             | the glass panel; `hover` lift, `gradientBorder`, `spotlight`                                                                                                     |
| `Input`                                                         | `input.tsx`            | default 44px / scanner 60px mono; `leading` / `trailing` slots; `invalid`                                                                                        |
| `Kbd`                                                           | `kbd.tsx`              | key hint                                                                                                                                                         |
| `Mono`                                                          | `mono.tsx`             | handles, numbers, permalinks, ids, dates: JetBrains Mono in a `dir="ltr"` isolate that keeps its parent's alignment (never scrambled or left-aligned on /ar)     |
| `Ltr`                                                           | `ltr.tsx`              | a left-to-right isolate (`<bdi dir="ltr">`) in the surrounding font: numbers, @nicknames, #hashtags, prices, references, Latin names inside Arabic text          |
| `Avatar`                                                        | `avatar.tsx`           | square box with initials or an icon; tone dark (gradient) · plain (panel2); sm 30 / md 36 / lg 42 (the drawing's store avatar)                                   |
| `SegmentedSwitch`                                               | `segmented-switch.tsx` | radiogroup pill with the sliding highlight                                                                                                                       |
| `Tabs` `TabList` `Tab` `TabPanel`                               | `tabs.tsx`             | underline tabs (Faits / Réponses / Historique)                                                                                                                   |
| `Tooltip`                                                       | `tooltip.tsx`          | CSS tooltip on hover / focus                                                                                                                                     |
| `Skeleton`, `Spinner`, `VisuallyHidden`, `Slot`                 |                        |                                                                                                                                                                  |

## Icons — `icon.tsx` + `icons.ts`

`icons.ts` is the one table of the drawing's stroke icons (`ICONS`, 24 × 24 box): an entry is
the path data, or a shape `{ d, circles?, rects? }` when the drawing uses `<circle>` /
`<rect rx>`. `<Icon name="lock" size={20} strokeWidth={2.4} className="text-red-text" />`
draws one in `currentColor` (15px, stroke 2 by default; `aria-hidden`, `data-icon="<name>"`),
inside the `DrawIcon` frame of `@/components/motion`.

Rules: a screen never writes an inline icon `<svg>` and never copies a path; a data array
holds `icon: IconName`; a new icon is one entry in `ICONS`, copied from the drawing. The
self-drawing icons (`AnimatedCheck`, `AnimatedShieldCheck`) read the same table. Icons the
drawing does not define (close X of a dialog, toast status, thumbs, send) come from
`lucide-react`. `__tests__/icon.test.tsx` fails when a table path is spelled a second time
or a feature holds an inline 24 × 24 `<svg>`.

## Overlays

### `overlay.tsx` — the shared core

Headless pieces used by `Dialog` and `Sheet` (and any later popover):

- `ModalRoot` (open state, controlled `open` + `onOpenChange` or `defaultOpen`), `ModalTrigger`
  (`aria-haspopup="dialog"`, `aria-expanded`, `aria-controls`; remembers itself for focus
  return), `ModalClose`, `useModalContext()`.
- `ModalLayer`: `Portal` to `<body>` + fading backdrop (`bg-bg/70`, 6px blur) + a frame + the
  animated panel (`role="dialog"` or `alertdialog`, `aria-modal`, `aria-labelledby` →
  the title id, `aria-describedby` → the description id, `tabIndex={-1}`,
  `data-lenis-prevent`). `motion` = `dialog` (default) | `drawer-start` | `drawer-end` | `sheet` |
  `popover`: the window classes of `globals.css` "Windows" (opens from `@starting-style`, closes
  through `usePresence` of `@/components/motion`: stays mounted, inert, while its exit plays);
  instant under reduced motion. `WindowBackdrop`: the same fading backdrop for a feature's own window.
- `useFocusTrap(ref, active, layerId)`: focus moves in (`[data-autofocus]`, else the first
  tabbable, else the panel), Tab / Shift+Tab cycle, focus leaving the panel is pulled back,
  focus returns to the trigger on close. `useEscape` (top-most layer only), `useScrollLock`
  (reference-counted, scrollbar width compensated, stops Lenis while any layer is open so
  wheel input cannot scroll the page behind), `getTabbable`.
- `useIsClient`, `useMediaQuery(query)`, `useIsPhone()` (`PHONE_QUERY` = `max-width: 639px`,
  Tailwind's `sm`), `useDirection()` (`dir` of `<html>`).

Layers stack: only the top one reacts to Escape and guards focus.

### `Dialog` — `dialog.tsx`

Centred modal: glass panel, 18px radius, `--line-hi` border, `--shadow-lg`, top hairline;
`size` sm 420 / md 520 (the console's width) / lg 720; full width with 16px gutters on a
phone; the panel scrolls (`DialogBody`), header and footer stay.

```tsx
<Dialog>
  <DialogTrigger asChild>
    <Button>Déposer une réclamation</Button>
  </DialogTrigger>
  <DialogContent closeLabel={t("common.actions.close")} size="md">
    <DialogHeader>
      <DialogTitle>{t("claim.title")}</DialogTitle>
      <DialogDescription>{t("claim.text")}</DialogDescription>
    </DialogHeader>
    <DialogBody>…</DialogBody>
    <DialogFooter>
      <DialogClose asChild>
        <Button variant="outline">{t("common.actions.cancel")}</Button>
      </DialogClose>
      <Button>{t("common.actions.confirm")}</Button>
    </DialogFooter>
  </DialogContent>
</Dialog>
```

`DialogContent` props: `closeLabel` (the X button's name; required unless `hideClose`),
`hideClose`, `dismissible` (Escape + backdrop; `false` with `role="alertdialog"` for a
decision the user must take), `role`, `focus` (initial focus), `lockScroll`,
`onEscapeKeyDown`, `aria-label` (instead of a `DialogTitle`). Always give a title.

### `Sheet` — `sheet.tsx`

Same API, anchored to an edge: `side="start" | "end" | "bottom" | "auto"` (default `auto`
= end on desktop, **bottom sheet on a phone**: rounded top, drag-handle bar, 85dvh max,
safe-area padding in `SheetFooter`). `start` / `end` are logical: they flip in Arabic and the
slide direction follows. Parts: `SheetTrigger`, `SheetContent` (`closeLabel`, `hideClose`,
`handle`), `SheetHeader`, `SheetTitle`, `SheetDescription`, `SheetBody`, `SheetFooter`,
`SheetClose`.

## Toast — `toast.tsx`

A module-level store (no provider needed) + one `<Toaster>` in the layout:

```tsx
// layout (once, inside the providers):
<Toaster closeLabel={t("common.actions.close")} label={t("header.notifications")} />

// anywhere (components, hooks, the API layer):
toast.success(t("copied"));
toast.error(t("errors.codes.rate_limited"), { description: t("tryLater") });
const id = toast({ title, description, variant: "info", duration: 0, action: { label, onClick } });
toast.update(id, { title }); toast.dismiss(id); toast.dismiss();
await toast.promise(uploadEvidence(file, …), { loading: {…}, success: (ev) => ({…}), error: (e) => ({…}) });

// in a component: const { toasts, toast, dismiss } = useToast();
```

Variants `neutral | success | error | warn | info | loading` (icon colour: green tick,
red-text alert, warn triangle, muted info, spinner). Auto-dismiss 5 s (`TOAST_DURATION`),
8 s for errors, `duration: 0` = sticky; timers pause while the pointer or focus is on the
stack; `max` visible (default 4); positions `bottom-end` (default) / `bottom-center` /
`top-end` / `top-center`. The list is a polite live region that exists before any toast;
error toasts are `role="alert"`, the rest `role="status"`. Tests: `createToastStore()` +
`<ToastStoreProvider store>`.

## `EmptyState` — `empty-state.tsx`

The drawing's empty scan result: `--panel2` box, 12px radius, optional `icon` (44px box),
optional `chip` (e.g. `<Chip variant="faint" size="md">Aucun signalement pour l'instant</Chip>`),
bold 14.5px `title`, muted 13.5px `text`, `action` row. Variants `align` start / center,
`bordered`, `size` sm / md / lg, `as` heading level. Wording: facts only, never a label.

## Pagination — `pagination.tsx` (api map 2.3)

The API pages with `{items, next_cursor}`; `next_cursor` goes back as `?cursor=` with the
same filters, `null` = end, `422 invalid_cursor` = reload from the first page.

```tsx
const list = useCursorPagination(
  (cursor, signal) => listNotifications({ limit: 20, cursor, signal }),
  { key: tab },              // new key = new list from the first page (a cursor is bound to its filters)
);
list.items · list.status ("idle" | "loading" | "ready" | "error") · list.loading · list.loadingMore
list.error (ApiError | null) · list.hasMore · list.loadMore() · list.reload() · list.setItems(fn)

<LoadMore pagination={list} label={t("common.actions.seeAll")} loadingLabel={t("common.status.loading")}
          endLabel={…} errorLabel={…} retryLabel={t("common.actions.retry")} auto />
```

`useCursorPagination(fetchPage, { key, enabled, getKey, reloadOnInvalidCursor })` keeps its
state in a small external store (`createPager`, like `src/lib/api/resource.ts`): a stale
response never lands after a newer list, duplicates (by `id`) are dropped, `invalid_cursor`
while loading more restarts from the top by itself. Keyset lists (`before` + `limit`: orders,
audit) use the same hook: the adapter returns `next_cursor: last.created_at`. `LoadMore` is the
outline 46px button (spinner + loading text while fetching, retry after an error, optional end
line); `auto` loads the next page when it scrolls into view. There are no page numbers.

## `ErrorBoundary` + `ErrorFallback` — `error-boundary.tsx`

`<ErrorBoundary fallback={({ error, reset }) => …} onError resetKeys={[id]}>` catches a
render error in an island (a console widget, a feed) instead of the whole page. Route-level
errors are `src/app/[locale]/error.tsx` (and `src/app/global-error.tsx` for the root layout),
which render `ErrorFallback`: an `EmptyState` with the warning icon, the `errors.generic`
copy, a primary retry button (`retryLabel` + `onRetry`), extra `actions`, and the error text
in mono in development builds only.

## `PageHeader` — `page-header.tsx`

Top of every inner screen: `eyebrow` (uppercase muted, optional red `dot`), `title`
(Space Grotesk 30px / 26px phone, -0.03em), `description`, `leading` (back link, avatar),
`actions` (end side, wraps under on a phone), `children` (tabs, filters). `as` h1/h2/h3,
`size` md / sm.

## Fact lists — `key-value.tsx`

- `KeyValueList` (`<dl>`, `layout` row / stacked / grid, `density` normal / compact) +
  `KeyValue` (`label`, `value`, `mono` for dates / ids / counts, `hint`, `placeholder` "—"
  when the value is missing): hairline-separated label / value rows.
- `DataRow` (`icon` in the 28px `CardIcon` box, `title`, `text`, `trailing`, `arrow`,
  `asChild` for a `Link`): the console's check rows (`variant="list"`) and the 46px
  `--panel2` action rows with the hover lift and the sliding arrow (`variant="action"`).

Labels name what is counted ("réponses de la boutique", "changement de nom"), never who
someone is.

## Tests

`__tests__/`: button, icon (every table entry + the no-copy scan), segmented-switch, tabs, dialog (open / ARIA / focus trap / Escape /
backdrop / alertdialog / controlled / sheet sides), toast (live region, roles, auto-dismiss,
pause, promise, max), pagination (pager, hook, `LoadMore`), and one render test per remaining
primitive: card, chip, input, key-value (`KeyValueList` / `KeyValue` / `DataRow`), sheet (parts
and sides), tooltip, empty-state, page-header, error-boundary, basics (`Kbd`, `Skeleton`,
`Spinner`, `VisuallyHidden`). `src/components/__tests__/server-safe.test.ts` reads every file
of ui / brand / motion / theme: one that uses a client-only React API (`createContext`,
`useState`…) must start with `"use client"`, because server components evaluate the barrel.
Assert on roles, `data-slot` and token classes, not on radius or timing classes (they move to
tokens without changing the design). Motion is stubbed to reduced
motion in tests (`matchMedia`) so the DOM is deterministic; the toast test keeps one fake
clock for the whole file because motion schedules its frames on the clock that is current
when the first animation starts.

## Adding a primitive

`src/components/ui/<name>.tsx`: `cva` variants, `cn()` for merging, tokens only, real
elements with the focus ring, `data-slot` on the parts, labels as props (never text), a
Vitest render test in `__tests__/`, an export line in `index.ts`, a section here.
