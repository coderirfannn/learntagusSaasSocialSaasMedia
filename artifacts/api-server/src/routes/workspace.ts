import { Router, type IRouter } from "express";
import { eq, asc } from "drizzle-orm";
import {
  db,
  brandProfilesTable,
  brandTemplatesTable,
  automationEventsTable,
} from "@workspace/db";
import { UpdateBrandProfileBody } from "@workspace/api-zod";
import { requireAuth, requireRole } from "../middlewares/auth";

const router: IRouter = Router();

function serializeBrandProfile(row: typeof brandProfilesTable.$inferSelect) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    brandName: row.brandName,
    voiceGuidelines: row.voiceGuidelines,
    targetAudience: row.targetAudience,
    contentPillars: row.contentPillars,
    formatRotationPolicy: row.formatRotationPolicy,
    visualTokens: row.visualTokens,
    defaultHashtags: row.defaultHashtags,
    defaultCta: row.defaultCta ?? null,
    postingWindowIst: row.postingWindowIst,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeBrandTemplate(row: typeof brandTemplatesTable.$inferSelect) {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    format: row.format,
    templateKey: row.templateKey,
    version: row.version,
    isActive: row.isActive,
    config: row.config,
    createdAt: row.createdAt.toISOString(),
  };
}

router.get("/workspace", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const [brandProfile] = await db
      .select()
      .from(brandProfilesTable)
      .where(eq(brandProfilesTable.workspaceId, auth.workspace.id))
      .limit(1);

    if (!brandProfile) {
      res.status(404).json({
        error: "Brand profile not found for this workspace.",
        code: "NOT_FOUND",
      });
      return;
    }

    const templates = await db
      .select()
      .from(brandTemplatesTable)
      .where(eq(brandTemplatesTable.workspaceId, auth.workspace.id))
      .orderBy(asc(brandTemplatesTable.format), asc(brandTemplatesTable.name));

    res.json({
      workspace: {
        ...auth.workspace,
        role: auth.role,
      },
      brandProfile: serializeBrandProfile(brandProfile),
      templates: templates.map(serializeBrandTemplate),
    });
  } catch (err) {
    req.log.error({ err }, "Failed to fetch workspace details");
    res.status(500).json({
      error: "Failed to load workspace details.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.patch(
  "/workspace/brand-profile",
  requireAuth,
  requireRole(["owner", "admin"]),
  async (req, res) => {
    const parsed = UpdateBrandProfileBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || "Invalid brand profile update.",
        code: "VALIDATION_ERROR",
      });
      return;
    }

    try {
      const auth = req.auth!;
      const updates: Partial<typeof brandProfilesTable.$inferInsert> = {};

      if (parsed.data.brandName !== undefined) {
        updates.brandName = parsed.data.brandName;
      }
      if (parsed.data.voiceGuidelines !== undefined) {
        updates.voiceGuidelines = parsed.data.voiceGuidelines;
      }
      if (parsed.data.targetAudience !== undefined) {
        updates.targetAudience = parsed.data.targetAudience;
      }
      if (parsed.data.defaultHashtags !== undefined) {
        updates.defaultHashtags = parsed.data.defaultHashtags;
      }
      if (parsed.data.defaultCta !== undefined) {
        updates.defaultCta = parsed.data.defaultCta;
      }
      if (parsed.data.postingWindowIst !== undefined) {
        updates.postingWindowIst = parsed.data.postingWindowIst;
      }

      const rawPillars = (req.body as { contentPillars?: unknown } | undefined)?.contentPillars;
      if (rawPillars !== undefined) {
        if (!Array.isArray(rawPillars) || rawPillars.length === 0 || rawPillars.length > 20) {
          res.status(400).json({
            error: "contentPillars must be an array of 1 to 20 pillars.",
            code: "VALIDATION_ERROR",
          });
          return;
        }
        const seenKeys = new Set<string>();
        const normalizedPillars: Array<{ key: string; label: string; weight: number }> = [];
        for (const item of rawPillars) {
          if (typeof item !== "object" || item === null) {
            res.status(400).json({ error: "Invalid content pillar entry.", code: "VALIDATION_ERROR" });
            return;
          }
          const rawKey = typeof (item as { key?: unknown }).key === "string" ? (item as { key: string }).key.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") : "";
          const rawLabel = typeof (item as { label?: unknown }).label === "string" ? (item as { label: string }).label.trim() : "";
          const rawWeight = Number((item as { weight?: unknown }).weight ?? 0);
          if (!rawKey || !rawLabel || !Number.isFinite(rawWeight) || rawWeight < 0) {
            res.status(400).json({ error: "Each pillar requires a valid key, label, and non-negative weight.", code: "VALIDATION_ERROR" });
            return;
          }
          if (seenKeys.has(rawKey)) continue;
          seenKeys.add(rawKey);
          normalizedPillars.push({ key: rawKey, label: rawLabel.slice(0, 80), weight: rawWeight });
        }
        if (normalizedPillars.length === 0) {
          res.status(400).json({ error: "At least one content pillar is required.", code: "VALIDATION_ERROR" });
          return;
        }
        const totalWeight = normalizedPillars.reduce((acc, p) => acc + p.weight, 0);
        updates.contentPillars = totalWeight > 0
          ? normalizedPillars.map((p) => ({ ...p, weight: Number((p.weight / totalWeight).toFixed(4)) }))
          : normalizedPillars.map((p) => ({ ...p, weight: Number((1 / normalizedPillars.length).toFixed(4)) }));
      }

      const rawLogo = (req.body as { logoDataUrl?: unknown } | undefined)?.logoDataUrl;
      const rawStudioDefaults = (req.body as { studioDefaults?: unknown } | undefined)?.studioDefaults;
      if (rawLogo !== undefined || rawStudioDefaults !== undefined) {
        let nextLogo: string | null | undefined;
        if (rawLogo !== undefined) {
          if (rawLogo !== null) {
            if (
              typeof rawLogo !== "string" ||
              rawLogo.length > 350_000 ||
              !/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(rawLogo)
            ) {
              res.status(400).json({
                error: "logoDataUrl must be a valid PNG, JPEG, WebP, or SVG base64 data URL under 300KB.",
                code: "VALIDATION_ERROR",
              });
              return;
            }
          }
          nextLogo = rawLogo;
        }

        let nextStudioDefaults: Record<string, string> | undefined;
        if (rawStudioDefaults !== undefined && typeof rawStudioDefaults === "object" && rawStudioDefaults !== null) {
          const sd = rawStudioDefaults as Record<string, unknown>;
          nextStudioDefaults = {};
          for (const k of ["templateId", "theme", "fontFamily", "motionMode", "audioMode", "voiceId"] as const) {
            if (typeof sd[k] === "string" && sd[k].trim()) {
              nextStudioDefaults[k] = sd[k].trim().slice(0, 80);
            }
          }
        }

        const [currentProfile] = await db
          .select({ visualTokens: brandProfilesTable.visualTokens })
          .from(brandProfilesTable)
          .where(eq(brandProfilesTable.workspaceId, auth.workspace.id))
          .limit(1);
        if (currentProfile) {
          updates.visualTokens = {
            ...currentProfile.visualTokens,
            ...(nextLogo !== undefined ? { logoDataUrl: nextLogo } : {}),
            ...(nextStudioDefaults !== undefined ? { studioDefaults: nextStudioDefaults } : {}),
          } as typeof currentProfile.visualTokens;
        }
      }

      const [updated] = await db
        .update(brandProfilesTable)
        .set(updates)
        .where(eq(brandProfilesTable.workspaceId, auth.workspace.id))
        .returning();

      if (!updated) {
        res.status(404).json({
          error: "Brand profile not found.",
          code: "NOT_FOUND",
        });
        return;
      }

      await db.insert(automationEventsTable).values({
        workspaceId: auth.workspace.id,
        severity: "info",
        eventType: "brand_profile.updated",
        entityType: "brand_profile",
        entityId: updated.id,
        message: `Brand profile updated by ${auth.user.email}.`,
        metadata: { updatedFields: Object.keys(updates) },
      });

      res.json(serializeBrandProfile(updated));
    } catch (err) {
      req.log.error({ err }, "Failed to update brand profile");
      res.status(500).json({
        error: "Failed to save brand profile changes.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.get("/brand-templates", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const templates = await db
      .select()
      .from(brandTemplatesTable)
      .where(eq(brandTemplatesTable.workspaceId, auth.workspace.id))
      .orderBy(asc(brandTemplatesTable.format), asc(brandTemplatesTable.name));

    res.json(templates.map(serializeBrandTemplate));
  } catch (err) {
    req.log.error({ err }, "Failed to list brand templates");
    res.status(500).json({
      error: "Failed to load brand templates.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
