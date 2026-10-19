import { Avatar as AvatarBox, Icon } from "@/components/ui";

import { initials } from "../nav";

export interface AvatarProps {
  name: string;
  size?: "sm" | "md";
  className?: string;
}

const ICON_SIZE = { sm: 17, md: 20 } as const;

export function Avatar({ name, size = "sm", className }: AvatarProps) {
  const letters = initials(name);
  return (
    <AvatarBox size={size} className={className}>
      {letters || <Icon name="user" size={ICON_SIZE[size]} strokeWidth={2.2} />}
    </AvatarBox>
  );
}
