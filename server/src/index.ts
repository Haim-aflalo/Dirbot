import "dotenv/config";
import cors from "cors";
import express from "express";
import mongoose from "mongoose";
import authRouter from "./routes/auth";
import buildingsRouter from "./routes/buildings";
import paymentsRouter, { stripeWebhookHandler } from "./routes/payments";
import residentsRouter from "./routes/residents";
import ticketsRouter from "./routes/tickets";
import { publicWhatsAppRouter, whatsappRouter } from "./routes/whatsapp";
import { requireAuth } from "./middleware/auth";
import { errorHandler, notFound } from "./middleware/errorHandler";
import { runMonthlyBillingSweep } from "./services/paymentService";

const app = express();
const port = Number(process.env.PORT ?? "4000");
const mongoUri = process.env.MONGODB_URI;
const allowedOrigin = process.env.CORS_ORIGIN ?? process.env.CLIENT_URL ?? "*";

if (!mongoUri) {
  throw new Error("MONGODB_URI is required");
}

app.get("/health", (_req, res) => {
  res.status(200).json({
    success: true,
    data: {
      status: "ok",
      environment: process.env.NODE_ENV ?? "development"
    }
  });
});

app.post("/api/payments/webhook", express.raw({ type: "application/json" }), stripeWebhookHandler);

app.use(
  cors({
    origin: allowedOrigin,
    credentials: true
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api/auth", authRouter);
app.use("/api/whatsapp", publicWhatsAppRouter);

app.use("/api/buildings", requireAuth, buildingsRouter);
app.use("/api/residents", requireAuth, residentsRouter);
app.use("/api/payments", requireAuth, paymentsRouter);
app.use("/api/tickets", requireAuth, ticketsRouter);
app.use("/api/whatsapp", requireAuth, whatsappRouter);

app.use(notFound);
app.use(errorHandler);

const startBillingScheduler = (): void => {
  const run = async () => {
    try {
      await runMonthlyBillingSweep();
    } catch (error) {
      console.error("Monthly billing sweep failed", error);
    }
  };

  void run();
  setInterval(run, 1000 * 60 * 60);
};

const bootstrap = async (): Promise<void> => {
  await mongoose.connect(mongoUri);
  startBillingScheduler();

  app.listen(port, () => {
    console.log(`DirBot server running on port ${port}`);
  });
};

void bootstrap();
