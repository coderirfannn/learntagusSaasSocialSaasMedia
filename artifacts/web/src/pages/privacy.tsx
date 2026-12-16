import { Link } from "wouter";
import { Wordmark } from "@/components/app-shell";

export default function PrivacyPage() {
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
            <div className="eyebrow">Legal · Privacy Policy</div>
            <h1 className="text-[28px] font-semibold mt-1">Privacy Policy</h1>
            <p className="text-[13px] text-muted-foreground mt-1">Last updated: December 16, 2026</p>
          </div>

          <section className="space-y-2 text-[14px] leading-relaxed text-foreground/85">
            <h2 className="text-[16px] font-semibold text-foreground">1. Information We Collect</h2>
            <p>
              We collect account information you provide when signing up (email address, display name), workspace content
              drafts, rendered media stored in private storage, and official Meta Instagram Graph API tokens and metrics
              explicitly authorized by you via Meta OAuth 2.0.
            </p>
          </section>

          <section className="space-y-2 text-[14px] leading-relaxed text-foreground/85">
            <h2 className="text-[16px] font-semibold text-foreground">2. How We Use &amp; Protect Data</h2>
            <p>
              Meta OAuth access tokens are encrypted at rest using AES-256-GCM and are never exposed to browser clients.
              Workspace data is isolated with PostgreSQL Row Level Security (RLS). We only publish content to Instagram
              after explicit user approval and scheduling.
            </p>
          </section>

          <section className="space-y-2 text-[14px] leading-relaxed text-foreground/85">
            <h2 className="text-[16px] font-semibold text-foreground">3. Revoking Access &amp; Data Deletion</h2>
            <p>
              You can disconnect your Instagram account at any time from Brand &amp; Settings or via your Facebook
              Business Integrations settings. To request full account and workspace deletion, contact{" "}
              <a href="mailto:support@learntagus.com" className="underline">support@learntagus.com</a>.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
