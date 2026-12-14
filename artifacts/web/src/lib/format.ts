export const IST = "Asia/Kolkata";

export function apiErrorMessage(err: unknown, fallback = "Something went wrong."): string {
  if (!err) return fallback;
  const e = err as { data?: { error?: string } | null; message?: string };
  return e.data?.error || e.message || fallback;
}

export function apiErrorStatus(err: unknown): number | undefined {
  return (err as { status?: number } | null)?.status;
}

export function formatLabel(f: string): string {
  return f === "single_image" ? "Single image" : f === "reel" ? "Reel" : f === "carousel" ? "Carousel" : f;
}

export function humanize(s: string): string {
  return s.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

export function fmtIst(iso?: string | null, opts: Intl.DateTimeFormatOptions = { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, ...opts }).format(d);
}

export function fmtDateLong(dateStr: string): string {
  const d = new Date(dateStr.length <= 10 ? `${dateStr}T12:00:00+05:30` : dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return new Intl.DateTimeFormat("en-IN", { timeZone: IST, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(d);
}

export function duration(start?: string | null, end?: string | null): string {
  if (!start || !end) return "—";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (!isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  return `${Math.floor(s / 60)}m ${Math.round(s % 60)}s`;
}

export const pad2 = (n: number) => String(n).padStart(2, "0");
