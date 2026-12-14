import { Router, type IRouter } from "express";
import {
  GenerateContentPostBody,
  CreateContentVersionBody,
  RegenerateContentPostBody,
} from "@workspace/api-zod";
import type { ContentFormat } from "@workspace/content-schemas";
import { requireAuth, requireRole } from "../middlewares/auth";
import {
  createManualContentVersion,
  generateContentPost,
  getContentPostDetail,
  getFormatRotationRecommendation,
  listContentPosts,
  regenerateContentPost,
} from "../lib/content-service";

const router: IRouter = Router();

router.get(
  "/content/rotation-recommendation",
  requireAuth,
  async (req, res) => {
    try {
      const auth = req.auth!;
      const recommendation = await getFormatRotationRecommendation(
        auth.workspace.id,
      );
      res.json(recommendation);
    } catch (err) {
      req.log.error({ err }, "Failed to compute format rotation recommendation");
      res.status(500).json({
        error: "Failed to compute format rotation recommendation.",
        code: "INTERNAL_ERROR",
      });
    }
  },
);

router.get("/content/posts", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const status =
      typeof req.query["status"] === "string" ? req.query["status"] : undefined;
    const format =
      typeof req.query["format"] === "string" ? req.query["format"] : undefined;
    const targetDate =
      typeof req.query["targetDate"] === "string"
        ? req.query["targetDate"]
        : undefined;
    const search =
      typeof req.query["search"] === "string" ? req.query["search"] : undefined;

    const posts = await listContentPosts(auth.workspace.id, {
      status,
      format,
      targetDate,
      search,
    });
    res.json(posts);
  } catch (err) {
    req.log.error({ err }, "Failed to list content posts");
    res.status(500).json({
      error: "Failed to list content posts.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/content/generate",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const parsed = GenerateContentPostBody.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? "Invalid generation input.",
          code: "VALIDATION_ERROR",
        });
        return;
      }

      const detail = await generateContentPost({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        topicId: parsed.data.topicId ?? null,
        format: (parsed.data.format as ContentFormat | null) ?? null,
        targetDate: parsed.data.targetDate ?? null,
        editorInstructions: parsed.data.editorInstructions ?? null,
        triggerSource: "manual_api",
      });

      res.status(201).json(detail);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Content generation failed.";
      req.log.error({ err }, "Failed to generate content post");
      res.status(400).json({
        error: message,
        code: "CONTENT_GENERATION_FAILED",
      });
    }
  },
);

router.get("/content/posts/:id", requireAuth, async (req, res) => {
  try {
    const auth = req.auth!;
    const postId = String(req.params["id"] ?? "");
    const detail = await getContentPostDetail(auth.workspace.id, postId);
    if (!detail) {
      res.status(404).json({
        error: "Content post not found.",
        code: "NOT_FOUND",
      });
      return;
    }
    res.json(detail);
  } catch (err) {
    req.log.error({ err }, "Failed to load content post detail");
    res.status(500).json({
      error: "Failed to load content post.",
      code: "INTERNAL_ERROR",
    });
  }
});

router.post(
  "/content/posts/:id/versions",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const postId = String(req.params["id"] ?? "");
      const parsed = CreateContentVersionBody.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message ?? "Invalid version payload.",
          code: "VALIDATION_ERROR",
        });
        return;
      }

      const detail = await createManualContentVersion({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        postId,
        input: parsed.data,
      });

      if (!detail) {
        res.status(404).json({
          error: "Content post not found.",
          code: "NOT_FOUND",
        });
        return;
      }

      res.status(201).json(detail);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to save new version.";
      req.log.error({ err }, "Failed to create content version");
      res.status(400).json({
        error: message,
        code: "VERSION_CREATE_FAILED",
      });
    }
  },
);

router.post(
  "/content/posts/:id/regenerate",
  requireAuth,
  requireRole(["owner", "admin", "editor"]),
  async (req, res) => {
    try {
      const auth = req.auth!;
      const postId = String(req.params["id"] ?? "");
      const parsed = RegenerateContentPostBody.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({
          error:
            parsed.error.issues[0]?.message ?? "Invalid regeneration input.",
          code: "VALIDATION_ERROR",
        });
        return;
      }

      const detail = await regenerateContentPost({
        workspaceId: auth.workspace.id,
        userId: auth.user.id,
        postId,
        editorInstructions: parsed.data.editorInstructions ?? null,
      });

      if (!detail) {
        res.status(404).json({
          error: "Content post not found.",
          code: "NOT_FOUND",
        });
        return;
      }

      res.status(201).json(detail);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to regenerate content.";
      req.log.error({ err }, "Failed to regenerate content post");
      res.status(400).json({
        error: message,
        code: "REGENERATION_FAILED",
      });
    }
  },
);

export default router;
