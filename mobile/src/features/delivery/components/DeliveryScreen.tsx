import { useLocalSearchParams } from "expo-router";

import { COMPANY_PARAM } from "../web/data";
import { companyParam } from "../web/rules";
import { CompanyList } from "./CompanyList";
import { CompanyView } from "./CompanyView";

/**
 * "Livraison" (website `/delivery`, api map 3.2): the delivery companies and their published
 * facts, for everyone, no sign-in. `?company=<code>` opens one company (a card of the list, a
 * search of Vérifier, the assistant). Companies only: individual delivery agents are never public.
 */
export function DeliveryScreen() {
  const params = useLocalSearchParams<{ [COMPANY_PARAM]?: string | string[] }>();
  const raw = params[COMPANY_PARAM];
  const code = companyParam(Array.isArray(raw) ? raw[0] : raw);
  return code ? <CompanyView key={code} code={code} /> : <CompanyList />;
}
