import { View } from "react-native";

import { Icon, Kicker, Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { feeText, previewFee } from "../logic";
import type { StoreReference, StoreSetup } from "../web/api";
import { hoursPresetOf } from "../web/components/steps/rules";
import { labelOf } from "../web/data";
import type { DeliveryDraft, DetailsDraft, StepKey } from "../web/types";
import { Bar, StoreLogo, useTint } from "./parts";
import { BadgeTag } from "./window/screens";

export interface LivePreviewProps {
  store: StoreSetup;
  reference: StoreReference;
  details: DetailsDraft;
  delivery: DeliveryDraft;
  name: string;
  /** The step open in "Mise en route": its part of the page lights up. */
  openStep: StepKey | null;
}

/**
 * The live copy of the store's public page while the store gets ready (website LivePreview.tsx,
 * drawing start-desktop stage 2): built from what the owner types, empty parts as grey lines; the
 * part of the open step is lit. On the phone it sits under "Mise en route"; "Lever le rideau" is
 * the screen's sticky main action.
 */
export function LivePreview({
  store,
  reference,
  details,
  delivery,
  name,
  openStep,
}: LivePreviewProps) {
  const t = useTheme();
  const tint = useTint();
  const tr = useTranslations("setup.preview");
  const tHours = useTranslations("setup.steps.identity.hoursPresets");
  const locale = useLocale();
  const native = store.kind === "here";
  const stepDone = (key: StepKey) => store.steps.some((step) => step.key === key && step.done);

  const type = reference.store_types.find((x) => x.code === details.store_type);
  const tagline = details.tagline.trim();
  const place = details.has_shop ? details.shop_address.trim() : "";
  const hours = hoursPresetOf(details.shop_hours);
  const placeLine = hours ? `${place} · ${tHours(hours)}` : place;
  const shipsFrom = reference.governorates.find((g) => g.code === delivery.ships_from);
  const modes = delivery.modes
    .map((code) => labelOf(reference.delivery_modes.find((m) => m.code === code)?.name, locale))
    .filter(Boolean)
    .join(", ");
  const feeKind = previewFee(delivery);
  const fee = feeKind
    ? tr(feeKind.key, { fee: feeText(feeKind.fee, locale), south: feeText(feeKind.south, locale) })
    : "";
  const policy = reference.return_policies.find((p) => p.code === details.return_policy);
  const limits = reference.limits as Record<string, number | undefined>;

  const part = (key: StepKey) => ({
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: t.colors.lineHi,
    borderStyle: (openStep === key ? "solid" : "dashed") as "solid" | "dashed",
    ...(openStep === key
      ? { borderStartWidth: 3, borderStartColor: tint.stx, backgroundColor: t.colors.panel2 }
      : null),
  });

  return (
    <View style={{ gap: 10 }} testID="live-preview">
      <View
        style={{
          borderRadius: t.radii.xl,
          borderWidth: 1,
          borderColor: t.colors.lineHi,
          backgroundColor: t.colors.panel,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          <View style={{ flex: 1 }}>
            <Kicker color={tint.stx}>{tr("title")}</Kicker>
          </View>
          <Text size={11.5} tone="faint">
            {store.ready_to_open ? tr("ready") : tr("hidden")}
          </Text>
        </View>
        {/* the cover: the deep tint into the light one */}
        <View style={{ height: 62, flexDirection: "row" }}>
          <View style={{ flex: 1, backgroundColor: tint.st }} />
          <View style={{ flex: 1, backgroundColor: tint.st, opacity: 0.85 }} />
          <View style={{ flex: 1, backgroundColor: tint.light }} />
        </View>

        {/* 1 · l'enseigne */}
        <View style={part("identity")}>
          <View style={{ marginTop: -36 }}>
            <StoreLogo name={name} url={details.logo?.url} size={50} round />
          </View>
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 7,
              marginTop: 8,
            }}
          >
            <Text face="display" weight={700} size={18}>
              {name}
            </Text>
            <BadgeTag here={native} label={native ? tr("tagHere") : tr("tagPage")} />
          </View>
          {type ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                alignSelf: "flex-start",
                marginTop: 7,
                height: 24,
                paddingHorizontal: 8,
                borderRadius: 7,
                borderWidth: 1,
                borderColor: t.colors.line,
              }}
            >
              <Icon name="storefront" size={11} strokeWidth={2.2} />
              <Text size={11.5} weight={700}>
                {labelOf(type.name, locale)}
              </Text>
            </View>
          ) : null}
          {tagline ? (
            <Text size={12.5} tone="muted" lineHeight={18} style={{ marginTop: 7 }}>
              {tagline}
            </Text>
          ) : (
            <View style={{ gap: 6, marginTop: 9 }}>
              <Bar width="94%" />
              <Bar width="62%" />
            </View>
          )}
          {details.hashtags.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, marginTop: 8 }}>
              {details.hashtags.map((tag) => (
                <View
                  key={tag}
                  style={{
                    paddingHorizontal: 7,
                    paddingVertical: 2,
                    borderRadius: t.radii.tag,
                    backgroundColor: t.colors.panel2,
                  }}
                >
                  <Text face="mono" size={11} weight={600} tone="muted">
                    {tag.startsWith("#") ? tag : `#${tag}`}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {place ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7, marginTop: 9 }}>
              <Icon name="mapPin" size={12} tone="muted" strokeWidth={2.2} />
              <Text size={12} style={{ flex: 1 }} numberOfLines={1}>
                {placeLine}
              </Text>
              {details.maps_url.trim() ? (
                <View
                  style={{
                    height: 20,
                    paddingHorizontal: 6,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: t.colors.line,
                    justifyContent: "center",
                  }}
                >
                  <Text size={10.5} weight={700} tone="muted">
                    {tr("maps")}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        {/* 2 · la livraison */}
        <View style={part("delivery")}>
          {stepDone("delivery") ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
              <Icon name="van" size={15} tone="muted" strokeWidth={2.1} />
              <Text size={12.5} style={{ flex: 1 }} numberOfLines={2}>
                {tr("from", { place: labelOf(shipsFrom?.name, locale), modes })}
              </Text>
              {fee ? (
                <View
                  style={{
                    paddingHorizontal: 8,
                    paddingVertical: 3,
                    borderRadius: t.radii.xs,
                    backgroundColor: t.colors.panel2,
                  }}
                >
                  <Text face="mono" size={12} weight={700}>
                    {fee}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
              <Icon name="van" size={15} tone="faint" strokeWidth={2.1} />
              <Bar width="70%" />
            </View>
          )}
        </View>

        {/* 3 · les retours */}
        <View style={part("returns")}>
          {stepDone("returns") ? (
            <View
              style={{
                alignSelf: "flex-start",
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderWidth: 2,
                borderColor: t.colors.green,
                borderRadius: t.radii.sm,
                transform: [{ rotate: "5deg" }],
              }}
            >
              <Text caps weight={700} size={10} tone="green">
                {policy ? labelOf(policy.title, locale) : tr("ownRule")}
              </Text>
            </View>
          ) : (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
              <View
                style={{
                  width: 74,
                  height: 24,
                  borderRadius: 7,
                  borderWidth: 1.5,
                  borderStyle: "dashed",
                  borderColor: t.colors.lineHi,
                }}
              />
              <Bar width="46%" />
            </View>
          )}
        </View>

        {/* 4 · un premier produit */}
        <View style={part("first_product")}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 12,
              padding: 10,
              borderRadius: t.radii.strip,
              borderWidth: 1.5,
              borderStyle: "dashed",
              borderColor: t.colors.lineHi,
            }}
          >
            <View
              style={{
                width: 64,
                height: 54,
                borderRadius: t.radii.md,
                backgroundColor: t.colors.line2,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="plus" size={18} tone="faint" strokeWidth={2.4} />
            </View>
            <View style={{ flex: 1, gap: 7 }}>
              <Bar width="80%" />
              <Bar width="40%" />
            </View>
          </View>
        </View>
      </View>
      {native &&
      limits.native_open_orders_max !== undefined &&
      limits.native_finished_orders_to_unlock !== undefined ? (
        <Text size={12} tone="faint" align="center" lineHeight={18}>
          {tr("limit", {
            open: limits.native_open_orders_max,
            finished: limits.native_finished_orders_to_unlock,
          })}
        </Text>
      ) : null}
    </View>
  );
}
