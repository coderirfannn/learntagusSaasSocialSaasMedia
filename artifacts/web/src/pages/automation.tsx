import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useListAutomationRuns, getListAutomationRunsQueryKey, useListAutomationEvents, getListAutomationEventsQueryKey, type ListAutomationEventsSeverity } from "@workspace/api-client-react";
import { PageHeader, Panel, Bone, EmptyNote, ErrorBlock } from "@/components/kit";
import { RunsTable } from "@/components/runs-table";
import { EventList } from "@/components/event-list";
import { apiErrorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

const filters: { value: ListAutomationEventsSeverity | "all"; label: string }[] = [
  { value: "all", label: "All" }, { value: "info", label: "Info" }, { value: "warning", label: "Warning" }, { value: "error", label: "Error" },
];

export default function AutomationPage() {
  const [severity, setSeverity] = useState<ListAutomationEventsSeverity | "all">("all");
  const runParams = { limit: 50 };
  const evParams = severity === "all" ? { limit: 100 } : { severity, limit: 100 };
  const runs = useListAutomationRuns(runParams, { query: { queryKey: getListAutomationRunsQueryKey(runParams), refetchInterval: 30000 } });
  const events = useListAutomationEvents(evParams, { query: { queryKey: getListAutomationEventsQueryKey(evParams), refetchInterval: 30000 } });

  return (
    <div>
      <PageHeader eyebrow="Telemetry" title="Automation" description="Every worker run and every event the pipeline emits, recorded as it happens. Refreshes every 30 seconds."
        right={
          <button
            type="button"
            data-testid="button-refresh-automation"
            onClick={() => { void runs.refetch(); void events.refetch(); }}
            disabled={runs.isFetching || events.isFetching}
            className="inline-flex items-center gap-2 h-9 px-3.5 rounded-lg border border-border text-[13px] font-medium hover:bg-secondary disabled:opacity-50 transition"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", (runs.isFetching || events.isFetching) && "animate-spin")} />
            Refresh
          </button>
        } />
      <div className="space-y-5">
        <Panel title="Runs" eyebrow={runs.data ? `${runs.data.length} most recent` : "Workers"} testId="panel-runs">
          {runs.isLoading ? <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Bone key={i} className="h-9" />)}</div>
            : runs.isError ? <ErrorBlock message={apiErrorMessage(runs.error, "Could not load runs.")} onRetry={() => runs.refetch()} />
            : !runs.data?.length ? <EmptyNote title="No automation runs yet">Topic discovery, content generation, rendering, validation, publishing and analytics workers will log their runs here once they are enabled.</EmptyNote>
            : <RunsTable runs={runs.data} />}
        </Panel>
        <Panel title="Events" eyebrow="Feed" testId="panel-events"
          action={
            <div className="flex rounded-lg bg-secondary p-0.5 text-[12px]">
              {filters.map((f) => (
                <button key={f.value} data-testid={`button-filter-${f.value}`} onClick={() => setSeverity(f.value)}
                  className={cn("px-2.5 h-7 rounded-md font-medium transition", severity === f.value ? "bg-background text-foreground shadow-[0_1px_2px_rgba(16,24,40,.08)]" : "text-muted-foreground hover:text-foreground")}>{f.label}</button>
              ))}
            </div>
          }>
          {events.isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <Bone key={i} className="h-12" />)}</div>
            : events.isError ? <ErrorBlock message={apiErrorMessage(events.error, "Could not load events.")} onRetry={() => events.refetch()} />
            : !events.data?.length ? <EmptyNote title={severity === "all" ? "No events logged" : `No ${severity} events`}>{severity === "all" ? "The feed fills as workers run." : "Nothing at this severity. Try another filter."}</EmptyNote>
            : <EventList events={events.data} />}
        </Panel>
      </div>
    </div>
  );
}
