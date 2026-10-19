import { useLocalSearchParams } from "expo-router";

import { COMPANY_PARAM } from "../web/data";
import { companyParam } from "../web/rules";
import { CompanyList } from "./CompanyList";
import { CompanyView } from "./CompanyView";

export function DeliveryScreen() {
  const params = useLocalSearchParams<{ [COMPANY_PARAM]?: string | string[] }>();
  const raw = params[COMPANY_PARAM];
  const code = companyParam(Array.isArray(raw) ? raw[0] : raw);
  return code ? <CompanyView key={code} code={code} /> : <CompanyList />;
}
