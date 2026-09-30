/**
 * A step still ahead: dashed strip, dashed number, the step's name, what it will ask and a
 * padlock (drawing: 54px, faint).
 */
import { Icon } from "@/components/ui";

export interface NextStripProps {
  number: number;
  name: string;
  hint: string;
}

export function NextStrip({ number, name, hint }: NextStripProps) {
  return (
    <div
      data-slot="next-strip"
      className="flex h-[54px] items-center gap-3 rounded-tile border border-dashed border-line ps-[31px] pe-4 text-faint"
    >
      <span
        aria-hidden="true"
        className="flex size-7 shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-line-hi font-mono text-[12px] font-semibold"
      >
        {number}
      </span>
      <span className="w-[110px] shrink-0 text-[14.5px] font-bold">{name}</span>
      <span className="min-w-0 grow truncate text-[13px]">{hint}</span>
      <Icon name="lock" size={15} strokeWidth={2.2} />
    </div>
  );
}
