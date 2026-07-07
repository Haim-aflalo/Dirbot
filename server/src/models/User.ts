import bcrypt from "bcrypt";
import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { SUPPORTED_LANGUAGES, USER_ROLES } from "../types/domain";

const userSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
      trim: true
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    passwordHash: {
      type: String,
      required: true,
      select: false
    },
    role: {
      type: String,
      enum: USER_ROLES,
      required: true,
      index: true
    },
    language: {
      type: String,
      enum: SUPPORTED_LANGUAGES,
      default: process.env.DEFAULT_LOCALE ?? "he"
    },
    buildingIds: [
      {
        type: Schema.Types.ObjectId,
        ref: "Building",
        index: true
      }
    ],
    isActive: {
      type: Boolean,
      default: true,
      index: true
    },
    phone: {
      type: String,
      trim: true,
      sparse: true
    },
    lastLoginAt: {
      type: Date
    },
    refreshTokenHashes: {
      type: [String],
      default: [],
      select: false
    }
  },
  {
    timestamps: true
  }
);

userSchema.index({ phone: 1 }, { unique: true, sparse: true });

export type UserDocument = HydratedDocument<InferSchemaType<typeof userSchema>>;

export const User = model<InferSchemaType<typeof userSchema>>("User", userSchema);

export const hashPassword = async (password: string): Promise<string> => bcrypt.hash(password, 12);

export const comparePassword = async (
  password: string,
  passwordHash: string
): Promise<boolean> => bcrypt.compare(password, passwordHash);
