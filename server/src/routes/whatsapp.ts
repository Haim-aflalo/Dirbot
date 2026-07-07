import { Router } from "express";
import { AppError } from "../middleware/errorHandler";
import { closeWhatsAppSession, handleIncomingWhatsApp, listWhatsAppSessions, verifyWhatsAppWebhook } from "../services/whatsappBot";
import { requireRoles } from "../middleware/auth";

const publicRouter = Router();
const protectedRouter = Router();

publicRouter.post("/webhook", async (req, res, next) => {
  try {
    const candidateSecret =
      (typeof req.headers["x-green-api-secret"] === "string" && req.headers["x-green-api-secret"]) ||
      (typeof req.headers["x-webhook-secret"] === "string" && req.headers["x-webhook-secret"]) ||
      (typeof req.query.secret === "string" && req.query.secret) ||
      (typeof req.body?.secret === "string" && req.body.secret) ||
      undefined;

    if (!verifyWhatsAppWebhook(candidateSecret)) {
      throw new AppError("Invalid WhatsApp webhook secret", 401, "INVALID_WHATSAPP_SECRET");
    }

    await handleIncomingWhatsApp(req.body);
    res.status(200).json({ success: true, data: { received: true } });
  } catch (error) {
    next(error);
  }
});

protectedRouter.use(requireRoles("super_admin", "admin"));

protectedRouter.get("/sessions", async (req, res, next) => {
  try {
    const sessions = listWhatsAppSessions(req.user?.buildingIds ?? [], req.user?.role ?? "admin");
    res.status(200).json({ success: true, data: { sessions } });
  } catch (error) {
    next(error);
  }
});

protectedRouter.post("/sessions/:sessionId/close", async (req, res, next) => {
  try {
    const closed = closeWhatsAppSession(req.params.sessionId);

    if (!closed) {
      throw new AppError("WhatsApp session not found", 404, "WHATSAPP_SESSION_NOT_FOUND");
    }

    res.status(200).json({
      success: true,
      data: { message: "Session closed successfully" }
    });
  } catch (error) {
    next(error);
  }
});

export { publicRouter as publicWhatsAppRouter, protectedRouter as whatsappRouter };
