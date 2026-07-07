import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { RESIDENT_STATUSES, SUPPORTED_LANGUAGES } from "../types/domain";

const residentSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true
    },
    phone: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    buildingId: {
      type: Schema.Types.ObjectId,
      ref: "Building",
      required: true,
      index: true
    },
    apartmentNumber: {
      type: String,
      required: true,
      trim: true
    },
    language: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      required: true,
      default: process.env.DEFAULT_LOCALE ?? "he"
    },
    status: {
      type: String,
      enum: RESIDENT_STATUSES,
      default: "active",
      index: true
    },
    email: {
      type: String,
      lowercase: true,
      trim: true
    },
    notes: {
      type: String,
      trim: true
    },
    stripeCustomerId: {
      type: String,
      trim: true,
      sparse: true
    }
  },
  {
    timestamps: true
  }
);

residentSchema.index({ buildingId: 1, apartmentNumber: 1 });
residentSchema.index({ stripeCustomerId: 1 }, { unique: true, sparse: true });

export type ResidentDocument = HydratedDocument<InferSchemaType<typeof residentSchema>>;

export const Resident = model<InferSchemaType<typeof residentSchema>>("Resident", residentSchema);
