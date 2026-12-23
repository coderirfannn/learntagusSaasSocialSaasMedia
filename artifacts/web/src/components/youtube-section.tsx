import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Check, Link2, Loader2, Unplug, AlertTriangle, CheckCircle2, KeyRound, X, Youtube } from "lucide-react";
import { getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { Panel, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, fmtIst, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

interface YouTubeStatusResponse {
  configured: boolean;
  missingEnvVars: string[];
  callbackUrl: string;
  requiredScopes: string[];
  accounts: Array<{
    id: string;
    platform: string;
    externalAccountId: string;
    username: string;
    accountType: string | null;
    profilePictureUrl: string | null;
    connectionStatus: string;
    tokenExpiresAt: string | null;
  }>;
}

function readBanner(): { kind: "ok" | "error"; reason?: string } | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  const v = q.get("youtube");
  if (v === "connected") return { kind: "ok" };
  if (v === "error") return { kind: "error", reason: q.get("reason") ?? "Unknown error" };
  return null;
}

const tone = (s: string) => s === "connected" ? "succeeded" : s === "expiring_soon" ? "running" : s === "disconnected" ? "pending" : "failed";

export function YouTubeSection() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [banner, setBanner] = useState(readBanner);
  const [copied, setCopied] = useState(false);

  const status = useQuery({
    queryKey: ["youtube-integration-status"],
    queryFn: async () => {
      const res = await fetch("/api/integrations/youtube/status", { credentials: "include" });
      if (!res.ok) throw new Error(`Failed to load YouTube status (${res.status})`);
      return (await res.json()) as YouTubeStatusResponse;
    },
  });

  const start = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/integrations/youtube/oauth/start", {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error || `Failed to start YouTube OAuth (${res.status})`);
      }
      return (await res.json()) as { authorizationUrl: string };
    },
    onSuccess: (res) => { window.location.href = res.authorizationUrl; },
    onError: (e) => toast({ title: "Could not start Google OAuth", description: apiErrorMessage(e), variant: "destructive" }),
  });

  const disconnect = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/integrations/youtube/accounts/${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error(`Disconnect failed (${res.status})`);
      return res.json();
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["youtube-integration-status"] });
      qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
    },
    onError: (e) => toast({ title: "Disconnect failed", description: apiErrorMessage(e), variant: "destructive" }),
  });

  const dismiss = () => {
    setBanner(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("youtube"); url.searchParams.delete("reason");
    window.history.replaceState(null, "", url.toString());
  };

  const copy = (text: string) => {
    if (!navigator.clipboard) {
      toast({ title: "Clipboard unavailable", description: "Copy the URI manually.", variant: "destructive" });
      return;
    }
    void navigator.clipboard.writeText(text).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1600); },
      () => toast({ title: "Could not copy", variant: "destructive" }),
    );
  };

  const d = status.data;
  return (
    <Panel title="YouTube Channel (Shorts Cross-Posting)" eyebrow="Google OAuth 2.0 · YouTube Data API v3" testId="panel-youtube"
      action={d && (
        <button data-testid="button-connect-youtube" onClick={() => start.mutate()} disabled={!d.configured || start.isPending}
          title={!d.configured ? "Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first" : undefined}
          className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 disabled:opacity-40 disabled:cursor-not-allowed">
          {start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Connect YouTube Channel
        </button>
      )}>
      {banner && (
        <div data-testid={`banner-youtube-${banner.kind}`} className={cn("mb-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[12.5px]", banner.kind === "ok" ? "border-brand-green/30 bg-brand-green/6 text-brand-green" : "border-brand-red/30 bg-brand-red/6 text-brand-red")}>
          {banner.kind === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-px" /> : <AlertTriangle className="h-4 w-4 shrink-0 mt-px" />}
          <div className="flex-1"><div className="font-semibold">{banner.kind === "ok" ? "YouTube channel connected" : "YouTube connection failed"}</div>
            <div className="text-foreground/75 mt-0.5">{banner.kind === "ok" ? "Google granted upload access. You can now cross-post Reels to YouTube Shorts." : banner.reason}</div></div>
          <button onClick={dismiss} className="p-0.5 opacity-70 hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {status.isLoading ? <div className="space-y-2"><Bone className="h-16" /><Bone className="h-20" /></div>
        : status.isError || !d ? <ErrorBlock message={apiErrorMessage(status.error, "Could not load YouTube integration status.")} onRetry={() => status.refetch()} />
        : (
          <div className="space-y-5">
            {!d.configured && (
              <div className="rounded-lg border border-brand-amber/35 bg-brand-amber/6 p-3.5">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-brand-amber"><KeyRound className="h-4 w-4" /> Google OAuth not configured. Connecting is disabled.</div>
                <p className="text-[12px] text-foreground/75 mt-1">Add these secrets to the server environment, then reload:</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">{d.missingEnvVars.map((v) => <li key={v} className="font-mono text-[11.5px] rounded border border-brand-amber/30 bg-background px-1.5 py-0.5">{v}</li>)}</ul>
              </div>
            )}
            <div className="grid md:grid-cols-[1.4fr_1fr] gap-4">
              <div>
                <div className="eyebrow mb-1.5">Authorized redirect URI</div>
                <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 pl-3 pr-1 py-1">
                  <code className="flex-1 min-w-0 truncate font-mono text-[12px]">{d.callbackUrl}</code>
                  <button onClick={() => copy(d.callbackUrl)} className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11.5px] font-medium hover:bg-secondary">
                    {copied ? <Check className="h-3.5 w-3.5 text-brand-green" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              <div>
                <div className="eyebrow mb-1.5">Required YouTube API scopes</div>
                <div className="flex flex-wrap gap-1.5">{d.requiredScopes.map((s) => <span key={s} className="font-mono text-[11px] rounded bg-secondary px-1.5 py-0.5">{s.replace("https://www.googleapis.com/auth/", "")}</span>)}</div>
              </div>
            </div>
            <div>
              <div className="eyebrow mb-2">Connected channels</div>
              {!d.accounts.length ? <EmptyNote icon={<Youtube className="h-4 w-4" />} title="No YouTube channel connected">{d.configured ? "Connect a YouTube channel to enable Shorts cross-posting." : "Once Google OAuth secrets are set, connect your channel here."}</EmptyNote> : (
                <ul className="divide-y divide-border/70 rounded-lg border border-border">
                  {d.accounts.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      {a.profilePictureUrl ? <img src={a.profilePictureUrl} alt="" className="h-9 w-9 rounded-full object-cover border border-border" />
                        : <div className="h-9 w-9 rounded-full bg-secondary grid place-items-center text-[12px] font-semibold">{a.username.slice(0, 2).toUpperCase()}</div>}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><span className="text-[13.5px] font-semibold">@{a.username}</span>
                          <span className="font-mono text-[10px] rounded border border-border px-1.5 py-px">YOUTUBE</span>
                          <StatusPill status={tone(a.connectionStatus)} label={humanize(a.connectionStatus)} /></div>
                        <div className="font-mono text-[11px] text-muted-foreground mt-0.5">channel {a.externalAccountId} · token {a.tokenExpiresAt ? `expires ${fmtIst(a.tokenExpiresAt)} IST` : "refreshable"}</div>
                      </div>
                      <button disabled={disconnect.isPending || a.connectionStatus === "disconnected"}
                        onClick={() => { if (window.confirm(`Disconnect @${a.username}?`)) disconnect.mutate(a.id, { onSuccess: () => toast({ title: `@${a.username} disconnected` }) }); }}
                        className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-brand-red/35 text-brand-red text-[12px] font-medium hover:bg-brand-red/6 disabled:opacity-40">
                        <Unplug className="h-3.5 w-3.5" /> Disconnect
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
    </Panel>
  );
}
