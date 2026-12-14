import express, { type Express } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);

// Basic security headers
app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});

const allowedOrigins = (process.env["ALLOWED_ORIGINS"] || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

if (process.env["VERCEL_URL"]) {
  allowedOrigins.push(`https://${process.env["VERCEL_URL"]}`);
}
if (process.env["VERCEL_PROJECT_PRODUCTION_URL"]) {
  allowedOrigins.push(`https://${process.env["VERCEL_PROJECT_PRODUCTION_URL"]}`);
}

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || process.env["NODE_ENV"] !== "production" || allowedOrigins.length === 0) {
        callback(null, true);
        return;
      }
      if (allowedOrigins.includes(origin) || origin.endsWith(".vercel.app")) {
        callback(null, true);
        return;
      }
      callback(new Error("Not allowed by CORS"));
    },
    credentials: true,
  }),
);
app.use(cookieParser());
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
