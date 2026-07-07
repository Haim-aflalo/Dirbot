import Stripe from "stripe";
import { Building } from "../models/Building";
import { Payment, type PaymentDocument } from "../models/Payment";
import { Resident, type ResidentDocument } from "../models/Resident";
import { AppError } from "../middleware/errorHandler";
import type { PaymentMethod, PaymentStatus } from "../types/domain";

const stripeSecretKey = process.env.STRIPE_SECRET_KEY;

let stripeClient: Stripe | null = null;

export const getStripeClient = (): Stripe => {
  if (!stripeSecretKey) {
    throw new AppError("Stripe is not configured", 500, "STRIPE_NOT_CONFIGURED");
  }

  if (!stripeClient) {
    stripeClient = new Stripe(stripeSecretKey, {
      apiVersion: "2024-06-20"
    });
  }

  return stripeClient;
};

export const paymentMonthLabel = (billingMonth: string): string => {
  const [year, month] = billingMonth.split("-");
  return `${month}/${year}`;
};

export const ensureStripeCustomerForResident = async (
  resident: ResidentDocument
): Promise<ResidentDocument> => {
  if (resident.stripeCustomerId) {
    return resident;
  }

  const stripe = getStripeClient();
  const customer = await stripe.customers.create({
    name: resident.fullName,
    phone: resident.phone,
    email: resident.email ?? undefined,
    metadata: {
      residentId: resident._id.toString(),
      buildingId: resident.buildingId.toString()
    }
  });

  resident.stripeCustomerId = customer.id;
  await resident.save();

  return resident;
};

const amountToMinorUnits = (amountInShekels: number): number => Math.round(amountInShekels * 100);

export const buildHostedPaymentUrl = (paymentId: string, clientSecret: string): string => {
  const baseUrl = process.env.CLIENT_URL ?? "http://localhost:3000";
  return `${baseUrl.replace(/\/$/, "")}/payments/${paymentId}?client_secret=${encodeURIComponent(clientSecret)}`;
};

export const createOrReusePaymentIntent = async (
  payment: PaymentDocument,
  resident: ResidentDocument
): Promise<PaymentDocument> => {
  if (payment.stripePaymentIntentId && payment.stripeClientSecret) {
    return payment;
  }

  const hydratedResident = await ensureStripeCustomerForResident(resident);
  const stripe = getStripeClient();

  if (!hydratedResident.stripeCustomerId) {
    throw new AppError("Resident Stripe customer is missing", 500, "STRIPE_CUSTOMER_MISSING");
  }

  const idempotencyKey =
    payment.idempotencyKey ??
    `payment:${payment.buildingId.toString()}:${payment.residentId.toString()}:${payment.billingMonth}`;

  const paymentIntent = await stripe.paymentIntents.create(
    {
      amount: amountToMinorUnits(payment.amount),
      currency: "ils",
      customer: hydratedResident.stripeCustomerId,
      automatic_payment_methods: {
        enabled: true
      },
      metadata: {
        paymentId: payment._id.toString(),
        buildingId: payment.buildingId.toString(),
        residentId: payment.residentId.toString(),
        billingMonth: payment.billingMonth
      }
    },
    { idempotencyKey }
  );

  payment.idempotencyKey = idempotencyKey;
  payment.stripePaymentIntentId = paymentIntent.id;
  payment.stripeClientSecret = paymentIntent.client_secret ?? undefined;
  payment.status = mapStripeStatus(paymentIntent.status);
  await payment.save();

  return payment;
};

export const mapStripeStatus = (status: Stripe.PaymentIntent.Status): PaymentStatus => {
  switch (status) {
    case "requires_action":
    case "requires_confirmation":
    case "requires_payment_method":
    case "processing":
      return "requires_action";
    case "succeeded":
      return "succeeded";
    case "canceled":
      return "canceled";
    default:
      return "pending";
  }
};

export const syncPaymentFromStripeIntent = async (
  intent: Stripe.PaymentIntent,
  failureReason?: string
): Promise<void> => {
  const payment = await Payment.findOne({ stripePaymentIntentId: intent.id });

  if (!payment) {
    return;
  }

  const nextStatus = mapStripeStatus(intent.status);
  payment.status = nextStatus;
  payment.stripeClientSecret = intent.client_secret ?? payment.stripeClientSecret;

  if (nextStatus === "succeeded" && !payment.paidAt) {
    payment.paidAt = new Date();
    payment.failureReason = undefined;
  }

  if (failureReason) {
    payment.failureReason = failureReason;
  }

  await payment.save();
};

export const createMonthlyPaymentIfMissing = async (params: {
  buildingId: string;
  residentId: string;
  billingMonth: string;
  amount: number;
  description: string;
  paymentMethod?: PaymentMethod;
}): Promise<PaymentDocument> => {
  const existing = await Payment.findOne({
    buildingId: params.buildingId,
    residentId: params.residentId,
    billingMonth: params.billingMonth
  });

  if (existing) {
    return existing;
  }

  const payment = await Payment.create({
    buildingId: params.buildingId,
    residentId: params.residentId,
    amount: params.amount,
    status: "pending",
    billingMonth: params.billingMonth,
    description: params.description,
    paymentMethod: params.paymentMethod ?? "auto_monthly",
    idempotencyKey: `payment:${params.buildingId}:${params.residentId}:${params.billingMonth}`
  });

  return payment;
};

export const runMonthlyBillingSweep = async (now = new Date()): Promise<number> => {
  const day = now.getDate();
  const buildings = await Building.find({ billingDayOfMonth: day }).select(
    "_id monthlyFeeDefault"
  );
  const billingMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  let createdCount = 0;

  for (const building of buildings) {
    const residents = await Resident.find({
      buildingId: building._id,
      status: "active"
    }).select("_id fullName");

    for (const resident of residents) {
      const before = await Payment.findOne({
        buildingId: building._id,
        residentId: resident._id,
        billingMonth
      }).select("_id");

      if (before) {
        continue;
      }

      await createMonthlyPaymentIfMissing({
        buildingId: building._id.toString(),
        residentId: resident._id.toString(),
        billingMonth,
        amount: building.monthlyFeeDefault,
        description: `Monthly building fee for ${paymentMonthLabel(billingMonth)}`
      });
      createdCount += 1;
    }
  }

  return createdCount;
};

export const findResidentForPayment = async (
  payment: PaymentDocument
): Promise<ResidentDocument> => {
  const resident = await Resident.findById(payment.residentId);

  if (!resident) {
    throw new AppError("Resident not found for payment", 404, "RESIDENT_NOT_FOUND");
  }

  return resident;
};
