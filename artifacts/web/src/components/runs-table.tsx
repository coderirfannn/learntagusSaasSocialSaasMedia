import type { AutomationRun } from "@workspace/api-client-react";
import { StatusPill } from "@/components/kit";
import { fmtIst, humanize, duration } from "@/lib/format";

export function RunsTable({ runs, compact }: { runs: AutomationRun[]; compact?: boolean }) {
  return (
    <div className="overflow-x-auto -mx-5">
      <table className="w-full text-[13px]">
        <thead>
          <tr className="text-left font-mono text-[10.5px] uppercase tracking-[0.1em] text-muted-foreground">
            <th className="font-normal px-5 pb-2.5">Worker</th>
            <th className="font-normal px-3 pb-2.5">Status</th>
            {!compact && <th className="font-normal px-3 pb-2.5">Trigger</th>}
            <th className="font-normal px-3 pb-2.5">Started (IST)</th>
            {!compact && <th className="font-normal px-3 pb-2.5">Duration</th>}
            {!compact && <th className="font-normal px-5 pb-2.5">Error</th>}
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr key={r.id} data-testid={`row-run-${r.id}`} className="border-t border-border/70 hover:bg-muted/60 transition-colors">
              <td className="px-5 py-2.5 font-medium whitespace-nowrap">{humanize(r.workerName)}</td>
              <td className="px-3 py-2.5"><StatusPill status={r.status} /></td>
              {!compact && <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">{humanize(r.triggerSource)}</td>}
              <td className="px-3 py-2.5 font-mono text-[12px] text-muted-foreground tnum whitespace-nowrap">{fmtIst(r.startedAt ?? r.createdAt)}</td>
              {!compact && <td className="px-3 py-2.5 font-mono text-[12px] tnum">{duration(r.startedAt, r.finishedAt)}</td>}
              {!compact && <td className="px-5 py-2.5 text-brand-red text-[12.5px] max-w-[280px] truncate" title={r.errorMessage ?? ""}>{r.errorMessage || <span className="text-muted-foreground/60">—</span>}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
