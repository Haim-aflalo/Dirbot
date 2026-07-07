import type Stripe from "stripe";
import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { assertBuildingAccess, requireRoles } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { Building } from "../models/Building";
import { Payment } from "../models/Payment";
import { Resident } from "../models/Resident";
import {
  buildHostedPaymentUrl,
  createMonthlyPaymentIfMissing,
  createOrReusePaymentIntent,
  findResidentForPayment,
  getStripeClient,
  runMonthlyBillingSweep,
  syncPaymentFromStripeIntent
} from "../services/paymentService";
import { PAYMENT_METHODS } from "../types/domain";

const router = Router();
const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

const createPaymentSchema = z.object({
  buildingId: objectIdSchema,
  residentId: objectIdSchema,
  amount: z.number().nonnegative().optional(),
  billingMonth: z.string().regex(/^\d{4}-\d{2}$/),
  description: z.string().min(3),
  paymentMethod: z.enum(PAYMENT_METHODS).optional()
});

router.use(requireRoles("super_admin", "admin"));

router.get("/", async (req, res, next) => {
  try {
    const queryBuildingId =
      typeof req.query.buildingId === "string" ? objectIdSchema.parse(req.query.buildingId) : undefined;
    const queryResidentId =
      typeof req.query.residentId === "string" ? objectIdSchema.parse(req.query.residentId) : undefined;

    if (queryBuildingId) {
      assertBuildingAccess(req, queryBuildingId);
    }

    const query =
      req.user?.role === "super_admin"
        ? {}
        : { buildingId: { $in: req.user?.buildingIds ?? [] } };

    const payments = await Payment.find({
      ...query,
      ...(queryBuildingId ? { buildingId: queryBuildingId } : {}),
      ...(queryResidentId ? { residentId: queryResidentId } : {})
    }).sort({ createdAt: -1 });

    res.status(200).json({ success: true, data: { payments } });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = createPaymentSchema.parse(req.body);
    assertBuildingAccess(req, parsed.buildingId);

    const [building, resident] = await Promise.all([
      Building.findById(parsed.buildingId).select("monthlyFeeDefault"),
      Resident.findById(parsed.residentId)
    ]);

    if (!building) {
      throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
    }

    if (!resident) {
      throw new AppError("Resident not found", 404, "RESIDENT_NOT_FOUND");
    }

    if (resident.buildingId.toString() !== parsed.buildingId) {
      throw new AppError("Resident does not belong to this building", 400, "RESIDENT_BUILDING_MISMATCH");
    }

    const payment = await createMonthlyPaymentIfMissing({
      buildingId: parsed.buildingId,
      residentId: parsed.residentId,
      billingMonth: parsed.billingMonth,
      amount: parsed.amount ?? building.monthlyFeeDefault,
      description: parsed.description,
      paymentMethod: parsed.paymentMethod ?? "card"
    });

    const populatedResident = await findResidentForPayment(payment);
    const paymentWithIntent = await createOrReusePaymentIntent(payment, populatedResident);

    res.status(201).json({
      success: true,
      data: {
        payment: paymentWithIntent,
        paymentUrl: paymentWithIntent.stripeClientSecret
          ? buildHostedPaymentUrl(paymentWithIntent._id.toString(), paymentWithIntent.stripeClientSecret)
          : null,
        publishableKey: process.env.STRIPE_PUBLISHABLE_KEY ?? null
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:id/payment-intent", async (req, res, next) => {
  try {
    const paymentId = objectIdSchema.parse(req.params.id);
    const payment = await Payment.findById(paymentId);

    if (!payment) {
      throw new AppError("Payment not found", 404, "PAYMENT_NOT_FOUND");
    }

    assertBuildingAccess(req, payment.buildingId.toString());

    const resident = await findResidentForPayment(payment);
    const updatedPayment = await createOrReusePaymentIntent(payment, resident);

    res.status(200).json({
      success: true,
      data: {
        payment: updatedPayment,
        paymentUrl: updatedPayment.stripeClientSecret
          ? buildHostedPaymentUrl(updatedPayment._id.toString(), updatedPayment.stripeClientSecret)
          : null,
        publishableKey: process.env.STRIPE_PUBLISHABLE_KEY ?? null
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const paymentId = objectIdSchema.parse(req.params.id);
    const payment = await Payment.findById(paymentId);

    if (!payment) {
      throw new AppError("Payment not found", 404, "PAYMENT_NOT_FOUND");
    }

    assertBuildingAccess(req, payment.buildingId.toString());
    res.status(200).json({ success: true, data: { payment } });
  } catch (error) {
    next(error);
  }
});

router.post("/run-monthly-billing", async (req, res, next) => {
  try {
    if (req.user?.role !== "super_admin") {
      throw new AppError("Only super admins can trigger monthly billing", 403, "FORBIDDEN");
    }

    const createdCount = await runMonthlyBillingSweep();
    res.status(200).json({ success: true, data: { createdCount } });
  } catch (error) {
    next(error);
  }
});

export const stripeWebhookHandler = async (req: Request, res: Response, next: (error?: unknown) => void) => {
  try {
    const stripe = getStripeClient();
    const signature = req.headers["stripe-signature"];
    const secret = process.env.STRIPE_WEBHOOK_SECRET;

    if (typeof signature !== "string" || !secret) {
      throw new AppError("Stripe webhook is not configured", 500, "STRIPE_WEBHOOK_NOT_CONFIGURED");
    }

    const payloadBuffer = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body));
    const event = stripe.webhooks.constructEvent(payloadBuffer, signature, secret);

    switch (event.type) {
      case "payment_intent.succeeded": {
        await syncPaymentFromStripeIntent(event.data.object as Stripe.PaymentIntent);
        break;
      }
      case "payment_intent.payment_failed": {
        const intent = event.data.object as Stripe.PaymentIntent;
        const failureMessage =
          intent.last_payment_error?.message ?? "Payment failed";
        await syncPaymentFromStripeIntent(intent, failureMessage);

        await Payment.findOneAndUpdate(
          { stripePaymentIntentId: intent.id },
          { $set: { status: "failed", failureReason: failureMessage } }
        );
        break;
      }
      case "payment_intent.canceled": {
        const intent = event.data.object as Stripe.PaymentIntent;
        await Payment.findOneAndUpdate(
          { stripePaymentIntentId: intent.id },
          { $set: { status: "canceled", failureReason: "Payment canceled" } }
        );
        break;
      }
      default:
        break;
    }

    res.status(200).json({ received: true });
  } catch (error) {
    next(error);
  }
};

export default router;
