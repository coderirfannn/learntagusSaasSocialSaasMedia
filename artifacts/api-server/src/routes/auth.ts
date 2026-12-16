import { Router, type IRouter } from "express";
import { AuthLoginBody, AuthSignupBody } from "@workspace/api-zod";
import { getSupabaseAnonClient } from "../lib/supabase";
import { ensureUserWorkspace } from "../lib/workspace-provisioning";
import {
  authRateLimit,
  clearAuthCookies,
  requireAuth,
  setAuthCookies,
} from "../middlewares/auth";

const router: IRouter = Router();

router.post("/auth/signup", authRateLimit(15, 60_000), async (req, res) => {
  const parsed = AuthSignupBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid signup payload.",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  const { email, password, fullName } = parsed.data;

  try {
    const supabase = getSupabaseAnonClient();
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: fullName ? { data: { full_name: fullName } } : undefined,
    });

    if (error) {
      res.status(400).json({
        error: error.message,
        code: "SIGNUP_FAILED",
      });
      return;
    }

    if (!data.user || !data.user.email) {
      res.status(400).json({
        error: "Unable to create account. Please try again.",
        code: "SIGNUP_FAILED",
      });
      return;
    }

    if (!data.session) {
      res.status(201).json({
        authenticated: false,
        confirmationRequired: true,
        message:
          "Account created. Please check your inbox and confirm your email address before signing in.",
      });
      return;
    }

    setAuthCookies(
      res,
      data.session.access_token,
      data.session.refresh_token,
      data.session.expires_in,
    );

    const { workspace, role } = await ensureUserWorkspace(
      data.user.id,
      data.user.email,
    );

    res.status(201).json({
      authenticated: true,
      confirmationRequired: false,
      message: "Account created and workspace initialized.",
      user: {
        id: data.user.id,
        email: data.user.email,
        fullName: fullName ?? null,
      },
      workspace: {
        ...workspace,
        role,
      },
    });
  } catch (err) {
    req.log.error({ err }, "Signup route error");
    res.status(500).json({
      error: "Unexpected error during account creation.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post("/auth/login", authRateLimit(25, 60_000), async (req, res) => {
  const parsed = AuthLoginBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || "Invalid login credentials.",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  const { email, password } = parsed.data;

  try {
    const supabase = getSupabaseAnonClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error || !data.session || !data.user || !data.user.email) {
      res.status(401).json({
        error: error?.message || "Invalid email or password.",
        code: "INVALID_CREDENTIALS",
      });
      return;
    }

    setAuthCookies(
      res,
      data.session.access_token,
      data.session.refresh_token,
      data.session.expires_in,
    );

    const { workspace, role } = await ensureUserWorkspace(
      data.user.id,
      data.user.email,
    );

    const fullNameRaw = data.user.user_metadata?.["full_name"];
    const fullName =
      typeof fullNameRaw === "string" && fullNameRaw.trim().length > 0
        ? fullNameRaw.trim()
        : null;

    res.json({
      authenticated: true,
      confirmationRequired: false,
      message: "Signed in successfully.",
      user: {
        id: data.user.id,
        email: data.user.email,
        fullName,
      },
      workspace: {
        ...workspace,
        role,
      },
    });
  } catch (err) {
    req.log.error({ err }, "Login route error");
    res.status(500).json({
      error: "Unexpected error while signing in.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post("/auth/forgot-password", authRateLimit(10, 60_000), async (req, res) => {
  const rawEmail = typeof req.body?.email === "string" ? req.body.email.trim() : "";
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    res.status(400).json({
      error: "Please provide a valid email address.",
      code: "VALIDATION_ERROR",
    });
    return;
  }

  try {
    const supabase = getSupabaseAnonClient();
    const host = req.get("x-forwarded-host") || req.get("host");
    const proto = req.get("x-forwarded-proto") || "https";
    const redirectTo = host ? `${proto}://${host}/login` : undefined;
    await supabase.auth.resetPasswordForEmail(
      rawEmail,
      redirectTo ? { redirectTo } : undefined,
    );
  } catch (err) {
    req.log.warn({ err }, "Forgot password email trigger failed");
  }

  // Always return a generic 200 to prevent email enumeration
  res.json({
    ok: true,
    message: "If an account exists for that email, a password reset link has been sent.",
  });
});

router.post("/auth/logout", (_req, res) => {
  clearAuthCookies(res);
  res.json({ ok: true });
});

router.get("/auth/me", requireAuth, (req, res) => {
  const auth = req.auth!;
  res.json({
    authenticated: true,
    user: auth.user,
    workspace: {
      ...auth.workspace,
      role: auth.role,
    },
  });
});

export default router;
