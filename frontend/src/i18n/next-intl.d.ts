import type { routing } from "./routing";
import type messages from "../../messages/fr.json";

/**
 * Typed next-intl: `useTranslations("header")` / `t("nav.scanner")` are checked against
 * messages/fr.json (the source catalog), and `Locale` is the union "fr" | "ar" | "en".
 */
declare module "next-intl" {
  interface AppConfig {
    Locale: (typeof routing.locales)[number];
    Messages: typeof messages;
  }
}
