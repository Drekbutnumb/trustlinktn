import { Avatar as AvatarBox, Icon } from "@/components/ui";

import { initials } from "../nav";

export interface AvatarProps {
  /** Display name, or the masked phone when the account has none. */
  name: string;
  /** `sm` 30px (header trigger), `md` 36px (menu sheet). */
  size?: "sm" | "md";
  className?: string;
}

/** The person icon is 55 % of the box. */
const ICON_SIZE = { sm: 17, md: 20 } as const;

/**
 * The account avatar: the shared `Avatar` box of `@/components/ui` (the dark gradient the
 * drawing uses for the store avatar, same look in both themes) filled with the initials of
 * the name, or the person icon when the name is a masked number. Decorative: the name is
 * rendered next to it.
 */
export function Avatar({ name, size = "sm", className }: AvatarProps) {
  const letters = initials(name);
  return (
    <AvatarBox size={size} className={className}>
      {letters || <Icon name="user" size={ICON_SIZE[size]} strokeWidth={2.2} />}
    </AvatarBox>
  );
}
