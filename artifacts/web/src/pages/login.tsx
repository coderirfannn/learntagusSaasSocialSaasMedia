import { useState, type FormEvent } from "react";
import { Link, useLocation } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowRight, MailCheck } from "lucide-react";
import { useAuthLogin, useAuthSignup, getGetCurrentSessionQueryKey } from "@workspace/api-client-react";
import { Wordmark, HealthIndicator } from "@/components/app-shell";
import { apiErrorMessage } from "@/lib/format";
import { cn } from "@/lib/utils";

const field = "w-full h-10 rounded-lg border border-input bg-background px-3 text-[14px] text-foreground placeholder:text-muted-foreground/60 outline-none focus:border-foreground focus:ring-2 focus:ring-foreground/10 transition";

export default function LoginPage() {
  const [mode, setMode] = useState<"signin" | "signup" | "reset">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resetPending, setResetPending] = useState(false);
  const [, setLocation] = useLocation();
  const qc = useQueryClient();
  const login = useAuthLogin();
  const signup = useAuthSignup();
  const pending = login.isPending || signup.isPending || resetPending;

  const onDone = async (authenticated: boolean, confirmationRequired: boolean, message?: string | null) => {
    if (confirmationRequired || !authenticated) {
      setNotice(message || "Check your inbox to confirm your email address, then sign in.");
      setMode("signin");
      return;
    }
    await qc.invalidateQueries({ queryKey: getGetCurrentSessionQueryKey() });
    setLocation("/");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null); setNotice(null);
    if (mode === "reset") {
      setResetPending(true);
      try {
        const res = await fetch("/api/auth/forgot-password", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
        if (!res.ok) throw new Error(body.error || "Failed to send reset link.");
        setNotice(body.message || "If an account exists for that email, a password reset link has been sent.");
        setMode("signin");
      } catch (err) {
        setError(apiErrorMessage(err, "Could not send password reset email."));
      } finally {
        setResetPending(false);
      }
      return;
    }
    if (mode === "signup" && password.length < 8) { setError("Password must be at least 8 characters."); return; }
    if (mode === "signin") {
      login.mutate({ data: { email, password } }, {
        onSuccess: (r) => onDone(r.authenticated, r.confirmationRequired, r.message),
        onError: (err) => setError(apiErrorMessage(err, "Could not sign in.")),
      });
    } else {
      signup.mutate({ data: { email, password, ...(fullName.trim() ? { fullName: fullName.trim() } : {}) } }, {
        onSuccess: (r) => onDone(r.authenticated, r.confirmationRequired, r.message),
        onError: (err) => setError(apiErrorMessage(err, "Could not create account.")),
      });
    }
  };

  return (
    <div className="min-h-[100dvh] grid lg:grid-cols-[1fr_1.05fr] bg-background">
      <div className="flex flex-col px-6 md:px-14 py-8">
        <Wordmark />
        <div className="flex-1 flex items-center">
          <div className="w-full max-w-[380px] fade-up">
            <div className="eyebrow mb-3">{mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Reset password"}</div>
            <h1 className="text-[30px] leading-[1.1] font-semibold">
              {mode === "signin" ? "Back to the control room." : mode === "signup" ? "Open your editorial desk." : "Recover your access."}
            </h1>
            <p className="mt-2.5 text-[14px] text-muted-foreground">
              {mode === "signin"
                ? "Every post is drafted, reviewed and approved here before it reaches the feed."
                : mode === "signup"
                  ? "One workspace for your Instagram content pipeline, run on IST."
                  : "Enter your work email and we will send a password reset link."}
            </p>

            <div className="mt-7 grid grid-cols-2 rounded-lg bg-secondary p-1 text-[13px]">
              {(["signin", "signup"] as const).map((m) => (
                <button key={m} type="button" data-testid={`button-mode-${m}`} onClick={() => { setMode(m); setError(null); }}
                  className={cn("h-8 rounded-md font-medium transition", mode === m ? "bg-background shadow-[0_1px_2px_rgba(16,24,40,.08)] text-foreground" : "text-muted-foreground hover:text-foreground")}>
                  {m === "signin" ? "Sign in" : "Create account"}
                </button>
              ))}
            </div>

            {notice && (
              <div data-testid="status-confirmation" className="mt-5 flex gap-3 rounded-lg border border-brand-green/25 bg-brand-green/6 px-3.5 py-3 text-[13px]">
                <MailCheck className="h-4 w-4 text-brand-green mt-0.5 shrink-0" />
                <span>{notice}</span>
              </div>
            )}

            <form onSubmit={submit} className="mt-6 space-y-4">
              {mode === "signup" && (
                <label className="block">
                  <span className="text-[12.5px] font-medium">Full name <span className="text-muted-foreground font-normal">optional</span></span>
                  <input data-testid="input-fullname" className={cn(field, "mt-1.5")} value={fullName} maxLength={120} onChange={(e) => setFullName(e.target.value)} placeholder="Ananya Iyer" />
                </label>
              )}
              <label className="block">
                <span className="text-[12.5px] font-medium">Work email</span>
                <input data-testid="input-email" type="email" required autoComplete="email" className={cn(field, "mt-1.5")} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@learntagus.com" />
              </label>
              {mode !== "reset" && (
                <label className="block">
                  <div className="flex items-center justify-between">
                    <span className="text-[12.5px] font-medium">Password</span>
                    {mode === "signin" && (
                      <button type="button" onClick={() => { setMode("reset"); setError(null); setNotice(null); }}
                        className="text-[12px] text-muted-foreground hover:text-foreground underline">
                        Forgot password?
                      </button>
                    )}
                  </div>
                  <input data-testid="input-password" type="password" required autoComplete={mode === "signin" ? "current-password" : "new-password"} className={cn(field, "mt-1.5")} value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === "signup" ? "At least 8 characters" : ""} />
                </label>
              )}
              {error && <div data-testid="text-auth-error" className="text-[13px] text-brand-red">{error}</div>}
              <button data-testid="button-submit" disabled={pending} className="group w-full h-10 rounded-lg bg-foreground text-background text-[14px] font-medium inline-flex items-center justify-center gap-2 hover:bg-foreground/90 disabled:opacity-60 transition">
                {pending ? "Working…" : mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
                {!pending && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
              </button>
              {mode === "reset" && (
                <button type="button" onClick={() => { setMode("signin"); setError(null); }}
                  className="w-full text-center text-[12.5px] text-muted-foreground hover:text-foreground">
                  Back to Sign in
                </button>
              )}
            </form>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-[11.5px] text-muted-foreground">
          <HealthIndicator />
          <div className="flex items-center gap-3">
            <Link href="/privacy" className="hover:text-foreground underline">Privacy</Link>
            <Link href="/terms" className="hover:text-foreground underline">Terms</Link>
            <span className="font-mono">social.learntagus.com</span>
          </div>
        </div>
      </div>

      <div className="hidden lg:flex flex-col justify-between bg-[#101828] text-[#F2F4F7] p-14 relative overflow-hidden">
        <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-white/45">Editorial pipeline · Asia/Kolkata</div>
        <div className="space-y-0">
          {[
            ["01", "Research", "Topics from DSA, web dev and placement prep."],
            ["02", "Draft", "Reel, carousel or single image — on rotation."],
            ["03", "Review", "A human reads every word before it moves."],
            ["04", "Approve", "Nothing is published without a sign-off."],
            ["05", "Publish", "Scheduled into the IST posting window."],
          ].map(([n, t, d], i) => (
            <div key={n} className="grid grid-cols-[56px_1fr] items-baseline border-t border-white/10 py-5">
              <span className={cn("font-mono text-[12px]", i === 3 ? "text-[#E5484D]" : "text-white/40")}>{n}</span>
              <div>
                <div className="text-[22px] font-semibold tracking-tight">{t}</div>
                <div className="text-[13.5px] text-white/55 mt-1">{d}</div>
              </div>
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 text-[12.5px] text-white/55">
          <span className="h-1.5 w-1.5 rounded-full bg-[#16A36A]" /> Human approval required on every post.
        </div>
      </div>
    </div>
  );
}
