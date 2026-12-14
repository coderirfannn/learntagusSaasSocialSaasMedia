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
