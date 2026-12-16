import { Link } from "wouter";
import { ArrowUpRight, CalendarClock, Instagram } from "lucide-react";
import { useGetDashboardSummary, getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { Panel, StatusPill, Bone, EmptyNote, ErrorBlock, Dot } from "@/components/kit";
import { RunsTable } from "@/components/runs-table";
import { EventList } from "@/components/event-list";
import { fmtIst, fmtDateLong, formatLabel, apiErrorMessage } from "@/lib/format";

function Stat({ label, value, hint, testId }: { label: string; value: number; hint: string; testId: string }) {
  return (
    <div className="px-5 py-4">
      <div className="eyebrow">{label}</div>
      <div data-testid={testId} className="mt-2 text-[32px] leading-none font-semibold tnum">{value}</div>
      <div className="mt-2 text-[12px] text-muted-foreground">{hint}</div>
    </div>
  );
}

function Metric({ label, value, isPercent }: { label: string; value?: number | null; isPercent?: boolean }) {
  return (
    <div>
      <div className="eyebrow">{label}</div>
      <div className="mt-1.5 text-[20px] font-semibold tnum">
        {value == null ? (
          <span className="text-muted-foreground/50">—</span>
        ) : isPercent ? (
          `${(value * 100).toFixed(2)}%`
        ) : (
          value.toLocaleString("en-IN")
        )}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { data, isLoading, isError, error, refetch } = useGetDashboardSummary({ query: { queryKey: getGetDashboardSummaryQueryKey(), refetchInterval: 60000 } });

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Bone className="h-4 w-40" /><Bone className="h-9 w-80" />
        <div className="grid lg:grid-cols-[1.4fr_1fr] gap-5"><Bone className="h-52" /><Bone className="h-52" /></div>
        <div className="grid lg:grid-cols-2 gap-5"><Bone className="h-64" /><Bone className="h-64" /></div>
      </div>
    );
  }
  if (isError || !data) return <ErrorBlock message={apiErrorMessage(error, "Could not load the dashboard.")} onRetry={() => refetch()} />;

  const t = data.todayContent;
  const perf = data.recentPerformance;
  const activeModules = data.moduleReadiness.filter((m) => m.status === "active").length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 mb-3 fade-up">
        <div>
          <div className="eyebrow mb-2" data-testid="text-workspace">{data.workspaceName}</div>
          <h1 className="text-[28px] leading-[1.1] font-semibold">Today's desk</h1>
        </div>
        <div className="font-mono text-[12px] text-muted-foreground" data-testid="text-current-time">
          {data.currentTimeIst} · {data.timezone}
        </div>
      </div>

      <div className="grid lg:grid-cols-[1.35fr_1fr] gap-5">
        <Panel eyebrow="Today's planned slot" testId="panel-today" bodyClassName="p-0">
          <div className="p-6">
            <div className="flex flex-wrap items-center gap-2 mb-5">
              <span className="inline-flex items-center rounded-md bg-foreground text-background px-2 py-0.5 text-[12px] font-medium" data-testid="text-today-format">{formatLabel(t.plannedFormat)}</span>
              <StatusPill status={t.status} testId="status-today" />
            </div>
            <div className="text-[13px] text-muted-foreground" data-testid="text-today-date">{fmtDateLong(t.dateIst)}</div>
            <div className="mt-1.5 text-[22px] font-semibold leading-snug" data-testid="text-today-title">
              {t.postTitle ?? <span className="text-muted-foreground/70 font-normal">No post drafted for this slot yet</span>}
            </div>
            <p className="mt-3 text-[13.5px] text-muted-foreground max-w-xl leading-relaxed">{t.note}</p>
          </div>
        </Panel>

        <div className="rounded-xl border border-card-border bg-card grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 divide-y sm:divide-y-0 sm:divide-x lg:divide-x-0 lg:divide-y divide-border/70 fade-up">
          <Stat label="Pending approval" value={data.pendingApprovalsCount} hint="Awaiting human review" testId="text-pending-count" />
          <Stat label="Scheduled" value={data.scheduledCount} hint="Approved and queued" testId="text-scheduled-count" />
          <Stat label="Published" value={data.publishedPostsCount} hint="Live on Instagram" testId="text-published-count" />
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-5">
        <Panel title="Upcoming scheduled" eyebrow="Queue" testId="panel-upcoming">
          {data.upcomingScheduled.length === 0 ? (
            <EmptyNote icon={<CalendarClock className="h-4 w-4" />} title="Nothing in the queue">Posts appear here once they are approved and scheduled in Publishing.</EmptyNote>
          ) : (
            <ul className="divide-y divide-border/70 -my-2">
              {data.upcomingScheduled.map((p) => {
                const slotTime = p.scheduledForIst ?? (p as { scheduledFor?: string }).scheduledFor ?? "";
                return (
                  <li key={p.id} data-testid={`row-scheduled-${p.id}`} className="flex items-center gap-4 py-3">
                    <div className="w-16 shrink-0 font-mono text-[11.5px] tnum text-muted-foreground leading-tight">{fmtIst(slotTime, { day: "2-digit", month: "short" })}<br />{fmtIst(slotTime, { hour: "2-digit", minute: "2-digit", hour12: false })}</div>
                    <div className="flex-1 min-w-0">
                      <div className="text-[13.5px] font-medium truncate">{p.title}</div>
                      <div className="text-[12px] text-muted-foreground">{formatLabel(p.format)}</div>
                    </div>
                    <StatusPill status={p.status} />
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>

        <Panel title="Recent performance" eyebrow="Last 7 days" testId="panel-performance"
          action={<StatusPill status={perf.connected ? "connected" : "pending"} label={perf.connected ? "Instagram connected" : "Not connected"} />}>
          {perf.connected ? (
            <div className="grid grid-cols-2 gap-5">
              <Metric label="Reach" value={perf.reach7d} />
              <Metric label="Engagement" value={perf.engagementRate7d} isPercent />
              <Metric label="Saves" value={perf.saves7d} />
              <Metric label="Shares" value={perf.shares7d} />
            </div>
          ) : (
            <EmptyNote icon={<Instagram className="h-4 w-4" />} title="No metrics to show">{perf.statusMessage}</EmptyNote>
          )}
          {perf.connected && <p className="mt-4 text-[12px] text-muted-foreground">{perf.statusMessage}</p>}
        </Panel>
      </div>

      <div className="grid lg:grid-cols-[1fr_1.4fr] gap-5">
        <Panel title="System health" eyebrow="Live checks" testId="panel-health" bodyClassName="p-0">
          <ul className="divide-y divide-border/70">
            {data.systemHealth.map((h) => (
              <li key={h.service} data-testid={`row-health-${h.service}`} className="flex items-start gap-3 px-5 py-3">
                <span className="pt-1.5"><Dot status={h.status} /></span>
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-medium">{h.service}</div>
                  <div className="text-[12px] text-muted-foreground">{h.detail}</div>
                </div>
                <span className="font-mono text-[10.5px] uppercase tracking-wider text-muted-foreground">{h.status}</span>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Recent automation runs" eyebrow="Workers" testId="panel-runs"
          action={<Link href="/automation" data-testid="link-all-runs" className="inline-flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">All runs <ArrowUpRight className="h-3 w-3" /></Link>}>
          {data.recentAutomationRuns.length === 0
            ? <EmptyNote title="No runs recorded yet">Worker runs for research, generation, rendering, and publishing are logged here.</EmptyNote>
            : <RunsTable runs={data.recentAutomationRuns} compact />}
        </Panel>
      </div>

      <div className="grid lg:grid-cols-[1.4fr_1fr] gap-5">
        <Panel title="Errors & warnings" eyebrow="Log" testId="panel-errors">
          {data.errorsAndWarnings.length === 0
            ? <EmptyNote title="All quiet">No errors or warnings have been logged for this workspace.</EmptyNote>
            : <EventList events={data.errorsAndWarnings} />}
        </Panel>
        <Panel title="Module readiness" eyebrow={`${activeModules} of ${data.moduleReadiness.length} active`} testId="panel-modules" bodyClassName="p-0">
          <ul className="divide-y divide-border/70">
            {data.moduleReadiness.map((m) => (
              <li key={m.key}>
                <Link href={m.key === "topic-research" ? "/topics" : `/modules/${m.key}`} data-testid={`link-module-${m.key}`} className="flex items-center gap-3 px-5 py-3 hover:bg-muted/60 transition-colors">
                  <span className="w-14 font-mono text-[10.5px] uppercase text-muted-foreground">{m.phase}</span>
                  <span className="flex-1 text-[13px] font-medium">{m.name}</span>
                  <StatusPill status={m.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
