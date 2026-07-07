import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { PAYMENT_METHODS, PAYMENT_STATUSES } from "../types/domain";

const paymentSchema = new Schema(
  {
    buildingId: {
      type: Schema.Types.ObjectId,
      ref: "Building",
      required: true,
      index: true
    },
    residentId: {
      type: Schema.Types.ObjectId,
      ref: "Resident",
      required: true,
      index: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      required: true,
      index: true
    },
    billingMonth: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}$/,
      index: true
    },
    description: {
      type: String,
      required: true,
      trim: true
    },
    paymentMethod: {
      type: String,
      enum: PAYMENT_METHODS,
      default: "card"
    },
    stripePaymentIntentId: {
      type: String,
      trim: true,
      sparse: true
    },
    stripeClientSecret: {
      type: String,
      trim: true
    },
    idempotencyKey: {
      type: String,
      trim: true,
      sparse: true
    },
    paidAt: {
      type: Date
    },
    failureReason: {
      type: String,
      trim: true
    }
  },
  {
    timestamps: true
  }
);

paymentSchema.index(
  { buildingId: 1, residentId: 1, billingMonth: 1 },
  { unique: true, name: "unique_monthly_payment_per_resident" }
);
paymentSchema.index({ stripePaymentIntentId: 1 }, { unique: true, sparse: true });
paymentSchema.index({ idempotencyKey: 1 }, { unique: true, sparse: true });

export type PaymentDocument = HydratedDocument<InferSchemaType<typeof paymentSchema>>;

export const Payment = model<InferSchemaType<typeof paymentSchema>>("Payment", paymentSchema);
