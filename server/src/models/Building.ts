import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { SUPPORTED_LANGUAGES } from "../types/domain";

const defaultLanguage = process.env.DEFAULT_LOCALE ?? "he";
const defaultMonthlyFee = Number(process.env.MONTHLY_FEE_DEFAULT ?? "250");
const defaultCity = process.env.DEFAULT_CITY ?? "Jerusalem";

const buildingSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },
    address: {
      type: String,
      required: true,
      trim: true
    },
    city: {
      type: String,
      required: true,
      trim: true,
      default: defaultCity,
      index: true
    },
    unitCount: {
      type: Number,
      required: true,
      min: 1
    },
    defaultLanguage: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      required: true,
      default: defaultLanguage
    },
    monthlyFeeDefault: {
      type: Number,
      required: true,
      min: 0,
      default: Number.isFinite(defaultMonthlyFee) ? defaultMonthlyFee : 250
    },
    billingDayOfMonth: {
      type: Number,
      required: true,
      min: 1,
      max: 28
    },
    adminId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    }
  },
  {
    timestamps: true
  }
);

buildingSchema.index({ adminId: 1, city: 1 });

export type BuildingDocument = HydratedDocument<InferSchemaType<typeof buildingSchema>>;

export const Building = model<InferSchemaType<typeof buildingSchema>>("Building", buildingSchema);
