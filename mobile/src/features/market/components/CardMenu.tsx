/**
 * The ⋯ of a Marché card (drawing home-desktop; the website's CardMenu): "En parler dans une
 * communauté", "Copier le lien", the phone's own "Partager", "Suivre <boutique>" and "Signaler ce
 * produit". Following and reporting need an account; the store's own product offers neither. One
 * sheet for the whole list: the Marché says which card it is for.
 */
import * as Clipboard from "expo-clipboard";
import { router, type Href } from "expo-router";
import { useState } from "react";
import { Share, View } from "react-native";

import { Divider, ListRow, Sheet } from "@/components/ui";
import { webOrigin } from "@/lib/config";
import { useTranslations } from "@/lib/i18n";

import type { Card } from "../api";
import { communityShareHref, productUrl } from "../logic";
import { ReportReasons } from "./Report";

export function CardMenuSheet({
  card,
  signedIn,
  follows,
  onFollow,
  onReported,
  onClose,
}: {
  /** The card whose ⋯ was tapped (null = closed). */
  card: Card | null;
  signedIn: boolean;
  /** Whether I follow its store, once known (cards carry no follow state: "Suivre" first). */
  follows: boolean;
  onFollow: (storeId: string, on: boolean) => void;
  onReported: (productId: string) => void;
  onClose: () => void;
}) {
  const t = useTranslations("market.menu");
  const app = useTranslations("app.market");
  const [view, setView] = useState<"menu" | "report">("menu");
  const [copied, setCopied] = useState(false);
  const [shownFor, setShownFor] = useState<string | null>(null);
  // a new card: back to the menu, nothing copied yet
  if ((card?.id ?? null) !== shownFor) {
    setShownFor(card?.id ?? null);
    setView("menu");
    setCopied(false);
  }

  const close = () => {
    onClose();
    setView("menu");
  };
  const own = card?.viewer.is_owner ?? false;
  const url = card ? productUrl(webOrigin(), card.id) : "";

  const rows = card
    ? [
        {
          key: "community",
          icon: "users" as const,
          title: t("community"),
          run: () => {
            close();
            router.push(communityShareHref(card.id) as Href);
          },
        },
        {
          key: "copy",
          icon: (copied ? "check" : "copy") as "check" | "copy",
          title: copied ? t("copied") : t("copy"),
          run: async () => {
            try {
              await Clipboard.setStringAsync(url);
              setCopied(true);
            } catch {
              // the clipboard refused: nothing copied, nothing said
            }
          },
        },
        {
          key: "share",
          icon: "share" as const,
          title: app("share"),
          run: () => void Share.share({ message: `${card.name}\n${url}`, url, title: card.name }),
        },
        ...(signedIn && !own
          ? [
              {
                key: "follow",
                icon: (follows ? "check" : "plus") as "check" | "plus",
                title: follows
                  ? t("unfollow", { store: card.store.name })
                  : t("follow", { store: card.store.name }),
                run: () => onFollow(card.store.profile_id, !follows),
              },
              {
                key: "report",
                icon: "flag" as const,
                title: t("report"),
                run: () => setView("report"),
              },
            ]
          : []),
      ]
    : [];

  return (
    <Sheet open={card !== null} onClose={close} title={card?.name} testID="card-menu-sheet">
      {card && view === "report" ? (
        <ReportReasons
          targetType="product"
          targetId={card.id}
          onCancel={() => setView("menu")}
          onDone={() => {
            onReported(card.id);
            close();
          }}
        />
      ) : (
        <View accessibilityLabel={t("aria")}>
          {rows.map((r, i) => (
            <View key={r.key}>
              {i > 0 ? <Divider inset={44} /> : null}
              <ListRow
                testID={r.key === "report" ? "report-product" : `card-menu-${r.key}`}
                icon={r.icon}
                title={r.title}
                chevron={false}
                onPress={() => void r.run()}
              />
            </View>
          ))}
        </View>
      )}
    </Sheet>
  );
}
