import type { RefObject } from "react";
import type { TextInput } from "react-native";

import { str, type Any } from "../logic";
import type { Layout, Tab } from "../store/data";
import { BuyersTab } from "./tabs/BuyersTab";
import { DisputesTab } from "./tabs/DisputesTab";
import { InfosTab } from "./tabs/InfosTab";
import { PostsTab } from "./tabs/PostsTab";
import { ProductsTab } from "./tabs/ProductsTab";

/** The store's tabs after "Vitrine" (one file each under `tabs/`), each loading its own pages. */
export function StoreTabs({
  tab,
  page,
  q,
  onQ,
  searchRef,
  owner,
  editing,
  layout,
  refreshKey,
  onSaved,
}: {
  tab: Exclude<Tab, "showcase">;
  page: Any;
  q: string;
  onQ: (q: string) => void;
  searchRef: RefObject<TextInput | null>;
  /** The store's owner, in her own view: "Ajouter un produit", "Écrire", her numbers, her tools. */
  owner: boolean;
  /** "Modifier": her words edited in place (À propos, retours). */
  editing: boolean;
  layout: Layout;
  /** A pull to refresh: every list reads its first page again. */
  refreshKey: number;
  /** The page changed (her words): read it again. */
  onSaved: () => void;
}) {
  if (tab === "products")
    return (
      <ProductsTab
        page={page}
        q={q}
        onQ={onQ}
        searchRef={searchRef}
        owner={owner}
        layout={layout}
        refreshKey={refreshKey}
      />
    );
  if (tab === "posts")
    return <PostsTab profileId={str(page.profile_id)} owner={owner} refreshKey={refreshKey} />;
  if (tab === "buyers") return <BuyersTab slug={str(page.slug)} refreshKey={refreshKey} />;
  if (tab === "disputes") return <DisputesTab page={page} owner={owner} refreshKey={refreshKey} />;
  return <InfosTab page={page} owner={owner} editing={editing} onSaved={onSaved} />;
}
