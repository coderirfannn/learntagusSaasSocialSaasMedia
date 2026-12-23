import { Router, type IRouter } from "express";
import healthRouter from "./health";
import authRouter from "./auth";
import workspaceRouter from "./workspace";
import dashboardRouter from "./dashboard";
import automationRouter from "./automation";
import researchRouter from "./research";
import contentRouter from "./content";
import mediaRouter from "./media";
import approvalsRouter from "./approvals";
import instagramRouter from "./instagram";
import youtubeRouter from "./youtube";
import publishingRouter from "./publishing";
import analyticsRouter from "./analytics";

const router: IRouter = Router();

router.use(healthRouter);
router.use(authRouter);
router.use(workspaceRouter);
router.use(dashboardRouter);
router.use(automationRouter);
router.use(researchRouter);
router.use(contentRouter);
router.use(mediaRouter);
router.use(approvalsRouter);
router.use(instagramRouter);
router.use(youtubeRouter);
router.use(publishingRouter);
router.use(analyticsRouter);

export default router;
