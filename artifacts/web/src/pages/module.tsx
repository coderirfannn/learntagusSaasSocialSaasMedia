import { Link, Redirect, useParams } from "wouter";
import { ArrowLeft, Lock } from "lucide-react";
import { useGetDashboardSummary, getGetDashboardSummaryQueryKey } from "@workspace/api-client-react";
import { PageHeader, Panel, StatusPill, Bone, ErrorBlock, EmptyNote } from "@/components/kit";
import { moduleNav } from "@/components/app-shell";
import { apiErrorMessage } from "@/lib/format";
import NotFound from "@/pages/not-found";

export default function ModulePage() {
  const { moduleKey } = useParams<{ moduleKey: string }>();
  const { data, isLoading, isError, error, refetch } = useGetDashboardSummary({ query: { queryKey: getGetDashboardSummaryQueryKey() } });

  if (isLoading) return <div className="space-y-4"><Bone className="h-4 w-32" /><Bone className="h-9 w-72" /><Bone className="h-48" /></div>;
  if (isError || !data) return <ErrorBlock message={apiErrorMessage(error, "Could not load module status.")} onRetry={() => refetch()} />;

  if (moduleKey === "topic-research" || moduleKey === "topics") return <Redirect to="/topics" />;
  const mod = data.moduleReadiness.find((m) => m.key === moduleKey);
  const navLabel = moduleNav.find((m) => m.key === moduleKey)?.label;
  if (!mod && !navLabel) return <NotFound />;

  return (
    <div>
      <Link href="/" data-testid="link-back" className="inline-flex items-center gap-1.5 text-[12.5px] text-muted-foreground hover:text-foreground mb-6"><ArrowLeft className="h-3.5 w-3.5" /> Dashboard</Link>
      <PageHeader eyebrow={mod ? `${mod.phase} · module` : "Module"} title={mod?.name ?? navLabel ?? ""} right={mod && <StatusPill status={mod.status} testId="status-module" />} />
      <div className="grid lg:grid-cols-[1.5fr_1fr] gap-5">
        <Panel title="Scope" eyebrow="What this module will do" testId="panel-scope">
          {mod ? <p className="text-[14.5px] leading-relaxed" data-testid="text-module-description">{mod.description}</p>
            : <EmptyNote title="Not yet registered">This module isn't listed in the workspace readiness report.</EmptyNote>}
        </Panel>
        <Panel title="Availability" eyebrow="Status" testId="panel-availability">
          <div className="flex gap-3">
            <Lock className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              {mod?.status === "active"
                ? "This module is active on the backend. Its working interface ships with its phase."
                : "Planned for a later phase. No controls are shown here until the module is real, so nothing on this screen pretends to work."}
            </p>
          </div>
        </Panel>
      </div>
      <Panel title="All modules" eyebrow="Roadmap" className="mt-5" bodyClassName="p-0">
        <ol className="divide-y divide-border/70">
          {data.moduleReadiness.map((m) => (
            <li key={m.key}>
              <Link href={m.key === "topic-research" ? "/topics" : `/modules/${m.key}`} data-testid={`link-module-${m.key}`} className={`flex items-center gap-4 px-5 py-3 hover:bg-muted/60 ${m.key === moduleKey ? "bg-muted/70" : ""}`}>
                <span className="w-16 font-mono text-[10.5px] uppercase text-muted-foreground">{m.phase}</span>
                <span className="flex-1 text-[13px] font-medium">{m.name}</span>
                <StatusPill status={m.status} />
              </Link>
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
