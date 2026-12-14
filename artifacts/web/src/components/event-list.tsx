import type { AutomationEvent } from "@workspace/api-client-react";
import { Dot } from "@/components/kit";
import { fmtIst, humanize } from "@/lib/format";

export function EventList({ events }: { events: AutomationEvent[] }) {
  return (
    <ul className="divide-y divide-border/70 -my-2">
      {events.map((e) => (
        <li key={e.id} data-testid={`row-event-${e.id}`} className="grid grid-cols-[14px_1fr_auto] gap-3 py-3">
          <span className="pt-1.5"><Dot status={e.severity} /></span>
          <div className="min-w-0">
            <div className="text-[13px] text-foreground">{e.message}</div>
            <div className="mt-1 font-mono text-[10.5px] text-muted-foreground uppercase tracking-wider">
              {humanize(e.eventType)}{e.entityType ? ` · ${e.entityType}` : ""}
            </div>
          </div>
          <span className="font-mono text-[11.5px] text-muted-foreground tnum whitespace-nowrap">{fmtIst(e.createdAt)}</span>
        </li>
      ))}
    </ul>
  );
}
