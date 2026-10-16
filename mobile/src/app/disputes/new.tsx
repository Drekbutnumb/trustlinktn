import { ClaimFlow } from "@/features/claim";

/**
 * `/disputes/new`: the website's link to the claim window (`?about=`, `?direction=`, `?order=`,
 * `?draft=`, `?related=`).
 */
export default function NewClaimPage() {
  return <ClaimFlow />;
}
