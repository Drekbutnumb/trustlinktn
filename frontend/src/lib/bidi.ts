/**
 * A name or a reference put inside a translated sentence (`t("…", { product })`), kept whole on a
 * right-to-left page. In an Arabic sentence a Latin product name, a store name or `ORD-…` pulls
 * the punctuation, the arrows and the numbers next to it into its own direction ("Mode Sfax غيّر
 * سعر «Robe lin beige»: 95 ← 82" comes out scrambled). The Unicode isolates FSI … PDI make the
 * value one piece whose direction comes from its own first letter, exactly what `<bdi>` does for an
 * element (`<Ltr>` in `@/components/ui`): use this one where only a string fits, a message value.
 *
 * Only on a right-to-left page: a French or English sentence needs nothing, and its text stays
 * byte for byte what the messages say.
 */
const FSI = "⁨";
const PDI = "⁩";

/** The value isolated on an Arabic page, untouched elsewhere (and never an empty pair). */
export function isolate(text: string, locale: string): string {
  if (locale !== "ar" || text === "") return text;
  return `${FSI}${text}${PDI}`;
}
