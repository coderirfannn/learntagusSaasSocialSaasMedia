import { useEffect, useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { useTheme } from "next-themes";
import { useQueryClient } from "@tanstack/react-query";
import { LayoutGrid, Workflow, Settings2, Search, PenLine, CheckSquare, Send, BarChart3, LogOut, Menu, X, Sun, Moon } from "lucide-react";
import { useAuthLogout, useHealthCheck, getHealthCheckQueryKey, type CurrentSessionResponse } from "@workspace/api-client-react";
import { preloadRoute } from "@/App";
import { cn } from "@/lib/utils";
import { Dot } from "@/components/kit";

const primary = [
  { href: "/", label: "Dashboard", icon: LayoutGrid, aliases: [] as string[] },
  { href: "/automation", label: "Automation", icon: Workflow, aliases: [] as string[] },
  { href: "/topics", label: "Topic Research", icon: Search, aliases: ["/modules/topic-research"] },
  { href: "/studio", label: "Content Studio", icon: PenLine, aliases: ["/modules/content-studio"] },
  { href: "/approvals", label: "Approval Center", icon: CheckSquare, aliases: ["/modules/approval-center"] },
  { href: "/publishing", label: "Publishing", icon: Send, aliases: ["/modules/publishing"] },
  { href: "/settings", label: "Brand & Settings", icon: Settings2, aliases: [] as string[] },
];
export const moduleNav = [
  { key: "analytics", label: "Analytics", icon: BarChart3 },
];

export function Wordmark({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <div className="relative h-7 w-7 rounded-md bg-foreground grid place-items-center">
        <span className="text-[13px] font-bold text-background tracking-tight">L</span>
        <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full bg-brand-red ring-2 ring-sidebar" />
      </div>
      <div className="leading-tight">
        <div className="text-[13.5px] font-semibold text-foreground">Learntagus</div>
        <div className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">Social Studio</div>
      </div>
    </div>
  );
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === "dark";
  return (
    <button
      type="button"
      data-testid="button-theme-toggle"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      title={isDark ? "Switch to light mode" : "Switch to dark mode"}
      className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] font-medium text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/70 transition-colors"
    >
      {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      <span>{mounted ? (isDark ? "Light" : "Dark") : "Theme"}</span>
    </button>
  );
}

export function HealthIndicator({ compact }: { compact?: boolean }) {
  const { data, isLoading, isError } = useHealthCheck({ query: { queryKey: getHealthCheckQueryKey(), refetchInterval: 60000, retry: false } });
  const status = isLoading ? "pending" : isError ? "error" : data?.status === "ok" || data?.status === "healthy" ? "healthy" : data?.database && data.database !== "ok" && data.database !== "healthy" ? "warning" : data?.status ?? "pending";
  const label = isLoading ? "Checking API" : isError ? "API unreachable" : status === "healthy" ? "API online" : `API ${data?.status}`;
  return (
    <div data-testid="status-health" className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
      <Dot status={status} />
      <span>{label}</span>
      {!compact && data?.database && <span className="font-mono text-[10.5px]">· db {data.database}</span>}
    </div>
  );
}

function NavItem({ href, label, icon: Icon, active, onNav, muted }: { href: string; label: string; icon: typeof LayoutGrid; active: boolean; onNav: () => void; muted?: boolean }) {
  return (
    <Link href={href} onClick={onNav} onMouseEnter={() => preloadRoute(href)} onFocus={() => preloadRoute(href)} data-testid={`link-nav-${label.toLowerCase().replace(/[^a-z]+/g, "-")}`}
      className={cn("group flex items-center gap-2.5 rounded-md px-2.5 py-1.5 text-[13px] transition-colors",
        active ? "bg-sidebar-accent text-foreground font-medium" : "text-muted-foreground hover:text-foreground hover:bg-sidebar-accent/60")}>
      <Icon className={cn("h-4 w-4", active ? "text-foreground" : "text-muted-foreground/80")} strokeWidth={1.75} />
      <span className="flex-1">{label}</span>
      {muted && <span className="font-mono text-[9.5px] uppercase tracking-wider text-muted-foreground/70">Soon</span>}
      {active && <span className="h-1.5 w-1.5 rounded-full bg-brand-red" />}
    </Link>
  );
}

export function AppShell({ session, children }: { session: CurrentSessionResponse; children: ReactNode }) {
  const [location, setLocation] = useLocation();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const logout = useAuthLogout();
  const signOut = () => logout.mutate(undefined, {
    onSettled: () => { qc.clear(); setLocation("/login"); },
  });
  const initials = (session.user.fullName || session.user.email).split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="px-4 pt-5 pb-5 shrink-0">
        <Link href="/" onClick={() => setOpen(false)} className="inline-block">
          <Wordmark />
        </Link>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-4">
        <div className="rounded-lg border border-sidebar-border bg-background px-3 py-2.5 mb-5">
          <div className="text-[12.5px] font-medium truncate" data-testid="text-workspace-name">{session.workspace.name}</div>
          <div className="font-mono text-[10.5px] text-muted-foreground mt-0.5">{session.workspace.timezone} · {session.workspace.role}</div>
        </div>
        <nav className="space-y-0.5">
          {primary.map((n) => (
            <NavItem
              key={n.href}
              href={n.href}
              label={n.label}
              icon={n.icon}
              active={location === n.href || n.aliases.includes(location)}
              onNav={() => setOpen(false)}
            />
          ))}
        </nav>
        <div className="eyebrow px-2.5 mt-7 mb-2">Insights</div>
        <nav className="space-y-0.5">
          {moduleNav.map((m) => <NavItem key={m.key} href={`/${m.key}`} label={m.label} icon={m.icon} active={location === `/${m.key}` || location === `/modules/${m.key}`} onNav={() => setOpen(false)} />)}
        </nav>
      </div>
      <div className="mt-auto shrink-0 border-t border-sidebar-border px-4 py-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <HealthIndicator compact />
          <ThemeToggle />
        </div>
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-full bg-secondary grid place-items-center text-[11px] font-semibold text-foreground">{initials}</div>
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-medium truncate" data-testid="text-user-name">{session.user.fullName || "Signed in"}</div>
            <div className="text-[11px] text-muted-foreground truncate" data-testid="text-user-email">{session.user.email}</div>
          </div>
          <button onClick={signOut} disabled={logout.isPending} data-testid="button-sign-out" title="Sign out"
            className="rounded-md p-1.5 text-muted-foreground hover:text-brand-red hover:bg-brand-red/8 transition-colors disabled:opacity-50">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-background">
      <aside className="hidden md:block fixed inset-y-0 left-0 w-[248px] border-r border-sidebar-border bg-sidebar">{sidebar}</aside>
      <div className="md:hidden sticky top-0 z-30 flex items-center justify-between border-b border-border bg-background/95 backdrop-blur px-4 h-14">
        <Wordmark />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <button data-testid="button-menu" onClick={() => setOpen(true)} className="p-2 -mr-2"><Menu className="h-5 w-5" /></button>
        </div>
      </div>
      {open && (
        <div className="md:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-foreground/20" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[272px] bg-sidebar border-r border-sidebar-border">
            <button data-testid="button-close-menu" onClick={() => setOpen(false)} className="absolute right-3 top-5 p-1"><X className="h-4 w-4" /></button>
            {sidebar}
          </aside>
        </div>
      )}
      <main className="md:pl-[248px]">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-5 md:px-10 py-6 md:py-10">{children}</div>
      </main>
    </div>
  );
}
