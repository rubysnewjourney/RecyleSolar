import { cn } from "@/lib/utils";

const styles: Record<string, string> = {
  A: "bg-accent text-accent-foreground",
  B: "bg-warning text-warning-foreground",
  C: "bg-muted text-foreground border border-border",
};

export function GradeBadge({ grade, className }: { grade: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 text-[10px] font-mono font-bold tracking-wider rounded",
        styles[grade] ?? styles.C,
        className,
      )}
    >
      GRADE {grade}
    </span>
  );
}

export function VerifiedBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-1 bg-white/90 backdrop-blur text-[10px] font-bold rounded shadow-sm uppercase tracking-wider",
        className,
      )}
    >
      <span className="size-1.5 bg-accent rounded-full animate-pulse" />
      Verified Seller
    </span>
  );
}
