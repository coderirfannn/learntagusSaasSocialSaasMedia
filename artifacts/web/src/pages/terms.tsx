import { Link } from "wouter";
import { Wordmark } from "@/components/app-shell";

export default function TermsPage() {
  return (
    <div className="min-h-[100dvh] bg-background text-foreground px-6 py-10">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <Wordmark />
          <Link href="/login" className="text-[13px] font-medium underline hover:opacity-80">
            Back to Sign in
          </Link>
        </div>

        <div className="border-t border-border pt-6 space-y-5">
          <div>
            <div className="eyebrow">Legal · Terms of Service</div>
            <h1 className="text-[28px] font-semibold mt-1">Terms of Service</h1>
            <p className="text-[13px] text-muted-foreground mt-1">Last updated: December 16, 2026</p>
          </div>

          <section className="space-y-2 text-[14px] leading-relaxed text-foreground/85">
            <h2 className="text-[16px] font-semibold text-foreground">1. Acceptable Use</h2>
            <p>
              You are responsible for all content generated, approved, and published through your workspace, and for
              complying with Meta Platform Terms and Instagram Community Guidelines.
            </p>
          </section>

          <section className="space-y-2 text-[14px] leading-relaxed text-foreground/85">
            <h2 className="text-[16px] font-semibold text-foreground">2. Human-in-the-Loop Publishing</h2>
            <p>
              All AI-assisted drafts require explicit human review and approval before scheduling or publishing to any
              connected Instagram Professional account.
            </p>
          </section>

          <section className="space-y-2 text-[14px] leading-relaxed text-foreground/85">
            <h2 className="text-[16px] font-semibold text-foreground">3. Contact</h2>
            <p>
              Questions about these terms can be sent to{" "}
              <a href="mailto:support@learntagus.com" className="underline">support@learntagus.com</a>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
