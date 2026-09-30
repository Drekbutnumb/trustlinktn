/**
 * The three rules under the new password (drawing npwRules): red with a cross until met, then
 * green with a check. The sign-up page's rule rows, at the sign-in drawing's size.
 */
import { useTranslations } from "next-intl";

import { Icon, VisuallyHidden } from "@/components/ui";
import { cn } from "@/lib/utils";

import { PASSWORD_MIN, type NewPasswordRule } from "./password";

export function PasswordRules({ id, rules }: { id: string; rules: NewPasswordRule[] }) {
  const t = useTranslations("signin.forgot.rules");
  return (
    <ul id={id} data-slot="password-rules" className="m-0 flex list-none flex-col gap-1.5 p-0">
      {rules.map((rule) => (
        <li
          key={rule.id}
          data-rule={rule.id}
          data-ok={rule.ok}
          className={cn(
            "flex items-center gap-2 text-[12.5px] font-semibold transition-colors duration-300 ease-[ease]",
            rule.ok ? "text-green" : "text-red-text",
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-full",
              "transition-[background-color,color] duration-300 ease-[ease]",
              rule.ok ? "bg-green text-black" : "bg-red/16 text-red-text",
            )}
          >
            {rule.ok ? (
              <Icon name="check" size={10} strokeWidth={3.8} className="tl-pop" />
            ) : (
              <Icon name="close" size={8} strokeWidth={4} />
            )}
          </span>
          <span>
            {rule.id === "length" ? t("length", { min: PASSWORD_MIN }) : t(rule.id)}
            <VisuallyHidden> ({rule.ok ? t("met") : t("unmet")})</VisuallyHidden>
          </span>
        </li>
      ))}
    </ul>
  );
}
