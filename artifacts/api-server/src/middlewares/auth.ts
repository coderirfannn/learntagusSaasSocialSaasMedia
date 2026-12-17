import type { Request, Response, NextFunction } from "express";
import { getSupabaseAnonClient } from "../lib/supabase";
import {
  ensureUserWorkspace,
  type ActiveWorkspaceContext,
} from "../lib/workspace-provisioning";

export const ACCESS_COOKIE_NAME = "lt_access_token";
export const REFRESH_COOKIE_NAME = "lt_refresh_token";

const AUTH_CACHE_TTL_MS = 180_000;
const AUTH_CACHE_MAX_ENTRIES = 200;
const authContextCache = new Map<
  string,
  { ctx: AuthenticatedRequestContext; expiresAt: number }
>();

function getCachedAuth(token: string): AuthenticatedRequestContext | null {
  const entry = authContextCache.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    authContextCache.delete(token);
    return null;
  }
  return entry.ctx;
}

function setCachedAuth(token: string, ctx: AuthenticatedRequestContext): void {
  if (authContextCache.size >= AUTH_CACHE_MAX_ENTRIES) {
    const firstKey = authContextCache.keys().next().value;
    if (firstKey) authContextCache.delete(firstKey);
  }
  authContextCache.set(token, {
    ctx,
    expiresAt: Date.now() + AUTH_CACHE_TTL_MS,
  });
}

export interface AuthenticatedRequestContext {
  user: {
    id: string;
    email: string;
    fullName: string | null;
  };
  workspace: ActiveWorkspaceContext["workspace"];
  role: ActiveWorkspaceContext["role"];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedRequestContext;
    }
  }
}

function getCookieOptions(maxAgeMs: number) {
  const isProd = process.env["NODE_ENV"] === "production";
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax" as const,
    path: "/",
    maxAge: maxAgeMs,
  };
}

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
  expiresInSeconds?: number,
): void {
  const accessMaxAgeMs = (expiresInSeconds ?? 3600) * 1000;
  res.cookie(ACCESS_COOKIE_NAME, accessToken, getCookieOptions(accessMaxAgeMs));
  res.cookie(
    REFRESH_COOKIE_NAME,
    refreshToken,
    getCookieOptions(30 * 24 * 60 * 60 * 1000),
  );
}

export function clearAuthCookies(res: Response): void {
  res.clearCookie(ACCESS_COOKIE_NAME, { path: "/" });
  res.clearCookie(REFRESH_COOKIE_NAME, { path: "/" });
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header) return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1]!.trim() : null;
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const supabase = getSupabaseAnonClient();
    const bearerToken = extractBearerToken(req);
    const cookieAccessToken =
      typeof req.cookies?.[ACCESS_COOKIE_NAME] === "string"
        ? req.cookies[ACCESS_COOKIE_NAME]
        : null;
    const cookieRefreshToken =
      typeof req.cookies?.[REFRESH_COOKIE_NAME] === "string"
        ? req.cookies[REFRESH_COOKIE_NAME]
        : null;

    let token = bearerToken || cookieAccessToken;
    if (token) {
      const cached = getCachedAuth(token);
      if (cached) {
        req.auth = cached;
        next();
        return;
      }
    }

    let supaUser = null;

    if (token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data.user) {
        supaUser = data.user;
      }
    }

    if (!supaUser && !bearerToken && cookieRefreshToken) {
      const { data, error } = await supabase.auth.refreshSession({
        refresh_token: cookieRefreshToken,
      });
      if (!error && data.session && data.user) {
        supaUser = data.user;
        setAuthCookies(
          res,
          data.session.access_token,
          data.session.refresh_token,
          data.session.expires_in,
        );
      }
    }

    if (!supaUser || !supaUser.email) {
      res.status(401).json({
        error: "Authentication required. Please sign in to continue.",
        code: "UNAUTHORIZED",
      });
      return;
    }

    const fullNameRaw = supaUser.user_metadata?.["full_name"];
    const fullName =
      typeof fullNameRaw === "string" && fullNameRaw.trim().length > 0
        ? fullNameRaw.trim()
        : null;

    const { workspace, role } = await ensureUserWorkspace(
      supaUser.id,
      supaUser.email,
      fullName,
    );

    const ctx: AuthenticatedRequestContext = {
      user: {
        id: supaUser.id,
        email: supaUser.email,
        fullName,
      },
      workspace,
      role,
    };
    if (token) {
      setCachedAuth(token, ctx);
    }
    req.auth = ctx;

    next();
  } catch (err) {
    req.log.error({ err }, "Auth middleware error");
    res.status(500).json({
      error: "Failed to verify authentication session.",
      code: "AUTH_VERIFICATION_ERROR",
    });
  }
}

export function requireRole(
  allowedRoles: Array<"owner" | "admin" | "editor" | "viewer">,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.auth) {
      res.status(401).json({ error: "Authentication required.", code: "UNAUTHORIZED" });
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: "You do not have permission to perform this action.",
        code: "FORBIDDEN",
      });
      return;
    }
    next();
  };
}

// Lightweight per-IP rate limiter for auth endpoints (Phase 1 baseline)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function authRateLimit(maxRequests = 30, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = req.ip || "unknown";
    const now = Date.now();
    const bucket = rateBuckets.get(key);

    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }

    if (bucket.count >= maxRequests) {
      res.status(429).json({
        error: "Too many authentication requests. Please wait a minute and try again.",
        code: "RATE_LIMITED",
      });
      return;
    }

    bucket.count += 1;
    next();
  };
}
