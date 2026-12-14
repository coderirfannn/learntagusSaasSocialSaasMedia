import { Link } from "wouter";
import { ArrowLeft } from "lucide-react";
import { Wordmark } from "@/components/app-shell";

export default function NotFound() {
  return (
    <div className="min-h-[100dvh] flex flex-col bg-background px-6 md:px-14 py-8">
      <Wordmark />
      <div className="flex-1 flex items-center">
        <div className="max-w-lg fade-up">
          <div className="font-mono text-[12px] text-brand-red mb-4">404 · route not found</div>
          <h1 className="text-[40px] leading-[1.05] font-semibold">This page was never drafted.</h1>
          <p className="mt-3 text-[15px] text-muted-foreground">The address doesn't match any screen in Social Studio. It may have moved, or it belongs to a phase that isn't built yet.</p>
          <Link href="/" data-testid="link-home" className="mt-8 inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-foreground text-background text-[14px] font-medium hover:bg-foreground/90">
            <ArrowLeft className="h-4 w-4" /> Back to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
