/**
 * Test data of the set-up card: the store lists as `GET /reference/stores` gives them (the rows
 * of migration 0023, fictional stores only), a verified store, empty drafts, and a render inside
 * next-intl with the real catalogs. `renderCard()` keeps the drafts like the page does (every
 * patch is applied), so a test can type, pick and read the result; the spies record the calls.
 */
import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState, type ReactElement } from "react";
import { vi } from "vitest";

import ar from "../../../../../../messages/ar.json";
import en from "../../../../../../messages/en.json";
import fr from "../../../../../../messages/fr.json";
import { SetupCard } from "../SetupCard";
import type {
  DeliveryDraft,
  DetailsDraft,
  SetupCardProps,
  SetupStep,
  StepKey,
  StoreReference,
  StoreSetup,
} from "../types";

const CATALOGS = { fr, ar, en } as const;
export type TestLocale = keyof typeof CATALOGS;

const L = (fr: string, ar: string, en: string) => ({ fr, ar, en });

const GOVS: [string, string, "north" | "centre" | "south", number, number][] = [
  ["tunis", "Tunis", "north", 36.8, 10.18],
  ["ariana", "Ariana", "north", 37.0, 10.05],
  ["ben_arous", "Ben Arous", "north", 36.62, 10.32],
  ["manouba", "Manouba", "north", 36.8, 9.86],
  ["nabeul", "Nabeul", "north", 36.45, 10.73],
  ["bizerte", "Bizerte", "north", 37.27, 9.87],
  ["zaghouan", "Zaghouan", "north", 36.38, 10.1],
  ["beja", "Béja", "north", 36.73, 9.18],
  ["jendouba", "Jendouba", "north", 36.5, 8.78],
  ["kef", "Le Kef", "north", 36.17, 8.7],
  ["siliana", "Siliana", "north", 36.08, 9.37],
  ["sousse", "Sousse", "centre", 35.83, 10.6],
  ["monastir", "Monastir", "centre", 35.7, 10.88],
  ["mahdia", "Mahdia", "centre", 35.42, 10.98],
  ["kairouan", "Kairouan", "centre", 35.68, 10.1],
  ["kasserine", "Kasserine", "centre", 35.17, 8.83],
  ["sidi_bouzid", "Sidi Bouzid", "centre", 35.04, 9.48],
  ["sfax", "Sfax", "centre", 34.74, 10.72],
  ["gabes", "Gabès", "south", 33.88, 10.1],
  ["medenine", "Médenine", "south", 33.35, 10.5],
  ["tataouine", "Tataouine", "south", 32.6, 10.2],
  ["gafsa", "Gafsa", "south", 34.42, 8.78],
  ["tozeur", "Tozeur", "south", 33.92, 8.13],
  ["kebili", "Kébili", "south", 33.7, 8.97],
];

export const reference: StoreReference = {
  store_types: [
    {
      code: "make",
      name: L("Je fabrique", "أصنع بنفسي", "I make"),
      hint: L("atelier, fait main, petites séries", "ورشة", "workshop"),
    },
    {
      code: "resell",
      name: L("Je revends", "أعيد البيع", "I resell"),
      hint: L("des produits choisis chez d'autres", "منتجات", "products"),
    },
    {
      code: "brand",
      name: L("Une marque", "علامة تجارية", "A brand"),
      hint: L("votre marque, vos collections", "علامتك", "your brand"),
    },
    {
      code: "second",
      name: L("Seconde main", "مستعمل", "Second hand"),
      hint: L("déjà porté ou déjà servi, en bon état", "مستعمل", "used"),
    },
  ],
  categories: [
    { code: "fashion", name: L("Fashion", "الموضة", "Fashion"), parent: null },
    {
      code: "beauty",
      name: L("Beauté et soins", "الجمال والعناية", "Beauty and care"),
      parent: null,
    },
    {
      code: "home",
      name: L("Meubles et maison", "الأثاث والمنزل", "Furniture and home"),
      parent: null,
    },
    { code: "electronics", name: L("Électronique", "الإلكترونيات", "Electronics"), parent: null },
    {
      code: "food_craft",
      name: L("Alimentation et artisanat", "الأغذية", "Food and crafts"),
      parent: null,
    },
    { code: "other", name: L("Autre", "أخرى", "Other"), parent: null },
  ],
  governorates: GOVS.map(([code, name, region, lat, lng]) => ({
    code,
    name: L(name, name, name),
    region,
    lat,
    lng,
  })),
  return_policies: [
    {
      code: "exchange_7d",
      title: L("Échange à 7 jours", "استبدال", "Exchange within 7 days"),
      text: L("Échange sous 7 jours si l'article n'a pas servi.", "استبدال", "Exchange"),
    },
    {
      code: "refund_7d",
      title: L("Remboursé à 7 jours", "استرجاع", "Refund within 7 days"),
      text: L("Retour sous 7 jours : l'acheteur est remboursé.", "إرجاع", "Refund"),
    },
    {
      code: "final_sale",
      title: L("Ni repris ni échangé", "لا يُرجع", "No returns"),
      text: L("Produits qui ne se reprennent pas.", "منتجات", "Products"),
    },
  ],
  delivery_modes: [
    { code: "carrier", name: L("Un transporteur", "شركة توصيل", "A carrier") },
    { code: "own", name: L("Je livre moi-même", "أوصل بنفسي", "I deliver myself") },
    { code: "pickup", name: L("Retrait en boutique", "الاستلام من المحل", "Pickup at the shop") },
  ],
  fee_plans: [
    { code: "flat", name: L("Un prix partout", "سعر واحد", "One fee everywhere") },
    {
      code: "flat_south",
      name: L("Un prix, un autre au Sud", "سعر وآخر", "One fee, another for the South"),
    },
    {
      code: "per_governorate",
      name: L("Je règle par gouvernorat", "أحدد حسب الولاية", "Per governorate"),
    },
  ],
  tints: ["sable", "terracotta", "olive", "ocean", "prune", "ardoise"],
  layouts: ["vitrine", "journal", "catalogue"],
  limits: {
    hashtags_max: 5,
    tagline_min_length: 10,
    returns_text_min_length: 20,
    name_max_length: 60,
    faq_max: 10,
    default_flat_fee: 7,
    default_south_fee: 9,
  },
};

export function stepsOf(done: Partial<Record<StepKey, boolean | "skipped">> = {}): SetupStep[] {
  return (["identity", "delivery", "returns", "first_product"] as const).map((key) => ({
    key,
    done: Boolean(done[key]),
    skipped: done[key] === "skipped",
  }));
}

export function storeOf(kind: "page" | "here" = "page"): StoreSetup {
  return {
    kind,
    profile: {
      profile_id: "00000000-0000-4000-8000-000000000001",
      platform: kind === "here" ? "trustlinktn" : "instagram",
      handle: kind === "here" ? "dar-jasmin-demo" : "chic.store.demo",
      url:
        kind === "here"
          ? "https://trustlink.tn/stores/dar-jasmin-demo"
          : "https://instagram.com/chic.store.demo",
      name: kind === "here" ? "Dar Jasmin" : "Chic Store",
    },
    verification: {
      state: "verified",
      kind: kind === "here" ? "native" : "social",
      method: kind === "here" ? "email" : "bio_code",
      challenge_id: null,
      code: null,
      expires_at: null,
      attempts: 0,
    },
    locked_actions: [],
    available_actions: ["browse", "buy", "read", "contact_moderator"],
    steps: stepsOf(),
    ready_to_open: false,
    status: "in_preparation",
  };
}

export function detailsOf(patch: Partial<DetailsDraft> = {}): DetailsDraft {
  return {
    name: "Chic Store",
    tagline: "",
    description: "",
    store_type: null,
    categories: [],
    hashtags: [],
    has_shop: null,
    shop_address: "",
    shop_governorate: null,
    shop_hours: null,
    maps_url: "",
    logo: null,
    tint: "sable",
    return_policy: null,
    return_policy_text: "",
    ...patch,
  };
}

export function deliveryOf(patch: Partial<DeliveryDraft> = {}): DeliveryDraft {
  return {
    ships_from: null,
    modes: [],
    fee_plan: null,
    flat_fee: null,
    south_fee: null,
    default_delay_days: null,
    zones: [],
    parcel_supplements: {},
    ...patch,
  };
}

export function withIntl(ui: ReactElement, locale: TestLocale = "fr") {
  return (
    <NextIntlClientProvider
      locale={locale}
      messages={CATALOGS[locale] as typeof fr}
      timeZone="Africa/Tunis"
    >
      <div dir={locale === "ar" ? "rtl" : "ltr"}>{ui}</div>
    </NextIntlClientProvider>
  );
}

export interface RenderCardOptions extends Partial<SetupCardProps> {
  locale?: TestLocale;
}

/**
 * The card with the page's behaviour: drafts kept in state (a details patch is merged, a
 * delivery replaces the old one), the open step too. Spies: `onDetailsChange`,
 * `onDeliveryChange`, `onOpenStep`, `onImportLogo`, `onSkipProduct`.
 */
export function renderCard({ locale = "fr", ...overrides }: RenderCardOptions = {}) {
  const spies = {
    onDetailsChange: vi.fn<SetupCardProps["onDetailsChange"]>(),
    onDeliveryChange: vi.fn<SetupCardProps["onDeliveryChange"]>(),
    onOpenStep: vi.fn<SetupCardProps["onOpenStep"]>(),
    onImportLogo: overrides.onImportLogo
      ? vi.fn(overrides.onImportLogo)
      : vi.fn<SetupCardProps["onImportLogo"]>().mockResolvedValue(undefined),
    onSkipProduct: overrides.onSkipProduct
      ? vi.fn(overrides.onSkipProduct)
      : vi.fn<SetupCardProps["onSkipProduct"]>().mockResolvedValue(undefined),
  };

  function Harness() {
    const [details, setDetails] = useState(overrides.details ?? detailsOf());
    const [delivery, setDelivery] = useState(overrides.delivery ?? deliveryOf());
    const [openStep, setOpenStep] = useState<StepKey | null>(
      overrides.openStep === undefined ? "identity" : overrides.openStep,
    );
    const store = overrides.store ?? storeOf();
    return (
      <SetupCard
        store={store}
        reference={overrides.reference ?? reference}
        details={details}
        delivery={delivery}
        steps={overrides.steps ?? store.steps}
        openStep={openStep}
        onOpenStep={(step) => {
          spies.onOpenStep(step);
          setOpenStep(step);
        }}
        onDetailsChange={(patch) => {
          spies.onDetailsChange(patch);
          setDetails((now) => ({ ...now, ...patch }));
        }}
        onDeliveryChange={(next) => {
          spies.onDeliveryChange(next);
          setDelivery(next);
        }}
        onImportLogo={spies.onImportLogo}
        onSkipProduct={spies.onSkipProduct}
        saving={overrides.saving ?? "idle"}
        errors={overrides.errors ?? {}}
        prefill={overrides.prefill}
      />
    );
  }

  const utils = render(withIntl(<Harness />, locale));
  return { ...utils, spies };
}
