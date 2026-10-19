import { shortId } from "@/lib/ids";

export function Head({ children, end }: { children: React.ReactNode; end?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-2.5">
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--tint)" />
      <h3 className="m-0 font-mono text-[10.5px] font-medium tracking-[0.12em] whitespace-nowrap text-muted uppercase">
        {children}
      </h3>
      <span aria-hidden className="h-px flex-1 bg-line2" />
      {end}
    </div>
  );
}

export const shortClaim = (id: string) => shortId(id);
