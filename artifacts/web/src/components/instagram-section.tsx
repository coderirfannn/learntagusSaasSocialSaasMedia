import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Check, Link2, Loader2, Unplug, AlertTriangle, CheckCircle2, KeyRound, X } from "lucide-react";
import {
  useGetInstagramIntegrationStatus, getGetInstagramIntegrationStatusQueryKey,
  useStartInstagramOAuth, useDisconnectInstagramAccount, getGetDashboardSummaryQueryKey,
} from "@workspace/api-client-react";
import { Panel, StatusPill, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { useToast } from "@/hooks/use-toast";
import { apiErrorMessage, fmtIst, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

function readBanner(): { kind: "ok" | "error"; reason?: string } | null {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  const v = q.get("instagram");
  if (v === "connected") return { kind: "ok" };
  if (v === "error") return { kind: "error", reason: q.get("reason") ?? "Unknown error" };
  return null;
}

const tone = (s: string) => s === "connected" ? "succeeded" : s === "expiring_soon" ? "running" : s === "disconnected" ? "pending" : "failed";

export function InstagramSection() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [banner, setBanner] = useState(readBanner);
  const [copied, setCopied] = useState(false);
  const status = useGetInstagramIntegrationStatus({ query: { queryKey: getGetInstagramIntegrationStatusQueryKey() } });
  const start = useStartInstagramOAuth();
  const disconnect = useDisconnectInstagramAccount();

  const dismiss = () => {
    setBanner(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("instagram"); url.searchParams.delete("reason");
    window.history.replaceState(null, "", url.toString());
  };
  const connect = () => start.mutate(undefined, {
    onSuccess: (res) => { window.location.href = res.authorizationUrl; },
    onError: (e) => toast({ title: "Could not start Meta OAuth", description: apiErrorMessage(e), variant: "destructive" }),
  });
  const doDisconnect = (id: string, username: string) => {
    if (!window.confirm(`Disconnect @${username}? Scheduled publishing to this account will stop.`)) return;
    disconnect.mutate({ id }, {
      onSuccess: () => {
        qc.invalidateQueries({ queryKey: getGetInstagramIntegrationStatusQueryKey() });
        qc.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        toast({ title: `@${username} disconnected` });
      },
      onError: (e) => toast({ title: "Disconnect failed", description: apiErrorMessage(e), variant: "destructive" }),
    });
  };
  const copy = (text: string) => {
    if (!navigator.clipboard) {
      toast({ title: "Clipboard unavailable", description: "Copy the callback URI manually from the box.", variant: "destructive" });
      return;
    }
    void navigator.clipboard.writeText(text).then(
      () => { setCopied(true); setTimeout(() => setCopied(false), 1600); },
      () => toast({ title: "Could not copy", description: "Copy the callback URI manually from the box.", variant: "destructive" }),
    );
  };

  const d = status.data;
  return (
    <Panel title="Instagram Professional Account" eyebrow={d ? `Meta OAuth 2.0 · Graph ${d.graphVersion}` : "Meta OAuth 2.0"} testId="panel-instagram"
      action={d && (
        <button data-testid="button-connect-instagram" onClick={connect} disabled={!d.configured || start.isPending}
          title={!d.configured ? "Configure the missing Meta secrets first" : undefined}
          className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 disabled:opacity-40 disabled:cursor-not-allowed">
          {start.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} Connect Instagram Account
        </button>
      )}>
      {banner && (
        <div data-testid={`banner-instagram-${banner.kind}`} className={cn("mb-4 flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-[12.5px]", banner.kind === "ok" ? "border-brand-green/30 bg-brand-green/6 text-brand-green" : "border-brand-red/30 bg-brand-red/6 text-brand-red")}>
          {banner.kind === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0 mt-px" /> : <AlertTriangle className="h-4 w-4 shrink-0 mt-px" />}
          <div className="flex-1"><div className="font-semibold">{banner.kind === "ok" ? "Instagram account connected" : "Instagram connection failed"}</div>
            <div className="text-foreground/75 mt-0.5">{banner.kind === "ok" ? "Meta granted access. The account is listed below." : banner.reason}</div></div>
          <button data-testid="button-dismiss-banner" onClick={dismiss} className="p-0.5 opacity-70 hover:opacity-100"><X className="h-3.5 w-3.5" /></button>
        </div>
      )}
      {status.isLoading ? <div className="space-y-2"><Bone className="h-16" /><Bone className="h-20" /></div>
        : status.isError || !d ? <ErrorBlock message={apiErrorMessage(status.error, "Could not load Instagram integration status.")} onRetry={() => status.refetch()} />
        : (
          <div className="space-y-5">
            {!d.configured && (
              <div data-testid="panel-missing-secrets" className="rounded-lg border border-brand-amber/35 bg-brand-amber/6 p-3.5">
                <div className="flex items-center gap-2 text-[12.5px] font-semibold text-brand-amber"><KeyRound className="h-4 w-4" /> Meta app not configured. Connecting is disabled.</div>
                <p className="text-[12px] text-foreground/75 mt-1">Add these secrets to the server environment, then reload:</p>
                <ul className="mt-2 flex flex-wrap gap-1.5">{d.missingEnvVars.map((v) => <li key={v} className="font-mono text-[11.5px] rounded border border-brand-amber/30 bg-background px-1.5 py-0.5">{v}</li>)}</ul>
              </div>
            )}
            <div className="grid md:grid-cols-[1.4fr_1fr] gap-4">
              <div>
                <div className="eyebrow mb-1.5">Valid OAuth redirect URI</div>
                <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/50 pl-3 pr-1 py-1">
                  <code data-testid="text-callback-url" className="flex-1 min-w-0 truncate font-mono text-[12px]">{d.callbackUrl}</code>
                  <button data-testid="button-copy-callback" onClick={() => copy(d.callbackUrl)} className="inline-flex items-center gap-1 h-7 px-2 rounded-md text-[11.5px] font-medium hover:bg-secondary">
                    {copied ? <Check className="h-3.5 w-3.5 text-brand-green" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              <div>
                <div className="eyebrow mb-1.5">Required Graph API scopes</div>
                <div className="flex flex-wrap gap-1.5">{d.requiredScopes.map((s) => <span key={s} className="font-mono text-[11px] rounded bg-secondary px-1.5 py-0.5">{s}</span>)}</div>
              </div>
            </div>
            <div>
              <div className="eyebrow mb-2">Connected accounts</div>
              {!d.accounts.length ? <EmptyNote title="No account connected">{d.configured ? "Connect an Instagram Business or Creator account to enable publishing." : "Once the Meta secrets are set, connect a Business or Creator account here."}</EmptyNote> : (
                <ul className="divide-y divide-border/70 rounded-lg border border-border">
                  {d.accounts.map((a) => (
                    <li key={a.id} data-testid={`row-ig-account-${a.id}`} className="flex flex-wrap items-center gap-3 px-4 py-3">
                      {a.profilePictureUrl ? <img src={a.profilePictureUrl} alt="" className="h-9 w-9 rounded-full object-cover border border-border" />
                        : <div className="h-9 w-9 rounded-full bg-secondary grid place-items-center text-[12px] font-semibold">{a.username.slice(0, 2).toUpperCase()}</div>}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2"><span className="text-[13.5px] font-semibold">@{a.username}</span>
                          {a.accountType && <span className="font-mono text-[10px] rounded border border-border px-1.5 py-px">{a.accountType}</span>}
                          <StatusPill status={tone(a.connectionStatus)} label={humanize(a.connectionStatus)} testId={`status-ig-${a.id}`} /></div>
                        <div className="font-mono text-[11px] text-muted-foreground mt-0.5">id {a.externalAccountId} · token {a.tokenExpiresAt ? `expires ${fmtIst(a.tokenExpiresAt)} IST` : "no expiry recorded"}</div>
                      </div>
                      <button data-testid={`button-disconnect-${a.id}`} disabled={disconnect.isPending || a.connectionStatus === "disconnected"} onClick={() => doDisconnect(a.id, a.username)}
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
