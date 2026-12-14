import type { ReactNode } from "react";
import { AlertTriangle, RotateCw } from "lucide-react";
import { cn } from "@/lib/utils";
import { humanize } from "@/lib/format";

export function Panel({ title, eyebrow, action, children, className, bodyClassName, testId }: {
  title?: ReactNode; eyebrow?: string; action?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string; testId?: string;
}) {
  return (
    <section data-testid={testId} className={cn("rounded-xl border border-card-border bg-card fade-up", className)}>
      {(title || eyebrow || action) && (
        <header className="flex items-start justify-between gap-4 px-5 pt-4 pb-3 border-b border-border/70">
          <div className="min-w-0">
            {eyebrow && <div className="eyebrow mb-1">{eyebrow}</div>}
            {title && <h2 className="text-[14px] font-semibold text-foreground">{title}</h2>}
          </div>
          {action}
        </header>
      )}
      <div className={cn("p-5", bodyClassName)}>{children}</div>
    </section>
  );
}

export function PageHeader({ eyebrow, title, description, right }: { eyebrow?: string; title: string; description?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between mb-8 fade-up">
      <div>
        {eyebrow && <div className="eyebrow mb-2">{eyebrow}</div>}
        <h1 className="text-[28px] leading-[1.1] font-semibold text-foreground">{title}</h1>
        {description && <p className="mt-2 text-[14px] text-muted-foreground max-w-2xl">{description}</p>}
      </div>
      {right}
    </div>
  );
}

type Tone = "green" | "red" | "amber" | "neutral" | "ink";
const toneMap: Record<Tone, { dot: string; text: string; bg: string }> = {
  green: { dot: "bg-brand-green", text: "text-brand-green", bg: "bg-brand-green/8 border-brand-green/20" },
  red: { dot: "bg-brand-red", text: "text-brand-red", bg: "bg-brand-red/8 border-brand-red/20" },
  amber: { dot: "bg-brand-amber", text: "text-brand-amber", bg: "bg-brand-amber/8 border-brand-amber/25" },
  neutral: { dot: "bg-muted-foreground/50", text: "text-muted-foreground", bg: "bg-muted border-border" },
  ink: { dot: "bg-foreground", text: "text-foreground", bg: "bg-secondary border-border" },
};

export function toneFor(status: string): Tone {
  const s = status.toLowerCase();
  if (["healthy", "ok", "succeeded", "active", "connected", "published", "approved"].includes(s)) return "green";
  if (["error", "failed", "down", "unhealthy"].includes(s)) return "red";
  if (["warning", "partial", "degraded"].includes(s)) return "amber";
  if (["running", "scheduled"].includes(s)) return "ink";
  return "neutral";
}

export function StatusPill({ status, label, testId }: { status: string; label?: string; testId?: string }) {
  const t = toneMap[toneFor(status)];
  return (
    <span data-testid={testId} className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11.5px] font-medium whitespace-nowrap", t.bg, t.text)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", t.dot)} />
      {label ?? humanize(status)}
    </span>
  );
}

export function Dot({ status }: { status: string }) {
  return <span className={cn("inline-block h-2 w-2 rounded-full shrink-0", toneMap[toneFor(status)].dot)} />;
}

export function Bone({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-secondary", className)} />;
}

export function EmptyNote({ title, children, icon }: { title: string; children?: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-lg border border-dashed border-border bg-muted/50 px-4 py-5">
      {icon && <div className="text-muted-foreground">{icon}</div>}
      <div className="text-[13px] font-medium text-foreground">{title}</div>
      {children && <div className="text-[12.5px] leading-relaxed text-muted-foreground max-w-md">{children}</div>}
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div data-testid="status-error" className="flex items-start gap-3 rounded-lg border border-brand-red/25 bg-brand-red/5 px-4 py-3">
      <AlertTriangle className="h-4 w-4 text-brand-red mt-0.5 shrink-0" />
      <div className="flex-1 text-[13px] text-foreground">{message}</div>
      {onRetry && (
        <button data-testid="button-retry" onClick={onRetry} className="inline-flex items-center gap-1 text-[12px] font-medium text-foreground hover:text-brand-red">
          <RotateCw className="h-3 w-3" /> Retry
        </button>
      )}
    </div>
  );
}
