"use client";

import type { StorePage } from "../api";
import type { Layout, Tab } from "../data";
import { BuyersTab } from "./tabs/BuyersTab";
import { DisputesTab } from "./tabs/DisputesTab";
import { InfosTab } from "./tabs/InfosTab";
import { str, type Any } from "./tabs/parts";
import { PostsTab } from "./tabs/PostsTab";
import { ProductsTab } from "./tabs/ProductsTab";

/** The store's tabs after "Vitrine" (one file each under `tabs/`). */
export function StoreTabs({
  tab,
  page,
  q,
  owner = false,
  editing = false,
  layout = "vitrine",
  onClearQ = () => undefined,
  onSaved = () => undefined,
}: {
  tab: Exclude<Tab, "showcase">;
  page: StorePage;
  q: string;
  /** The store's owner, in her own view: "Ajouter un produit", "Écrire", her numbers, her tools. */
  owner?: boolean;
  /** "Modifier": her words edited in place (À propos, retours). */
  editing?: boolean;
  layout?: Layout;
  onClearQ?: () => void;
  /** The page changed (her words): read it again. */
  onSaved?: () => void;
}) {
  const p = page as unknown as Any;
  if (tab === "products")
    return <ProductsTab page={page} q={q} onClearQ={onClearQ} owner={owner} layout={layout} />;
  if (tab === "posts") return <PostsTab profileId={str(p.profile_id)} owner={owner} />;
  if (tab === "buyers") return <BuyersTab slug={str(p.slug)} />;
  if (tab === "disputes") return <DisputesTab page={page} owner={owner} />;
  return <InfosTab page={page} owner={owner} editing={editing} onSaved={onSaved} />;
}
