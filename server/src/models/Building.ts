import { Schema, model, Types } from 'mongoose';

export interface BuildingDoc {
  name: string;
  address: string;
  city: string;
  vaadHeadId: Types.ObjectId;
  monthlyFee: number;
  plan: 'free' | 'basic' | 'pro';
  whatsappGroupId?: string;
  stripeCustomerId?: string;
  locale: 'he' | 'fr' | 'en';
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<BuildingDoc>(
  {
    name: { type: String, required: true, trim: true },
    address: { type: String, required: true, trim: true },
    city: { type: String, default: 'Jerusalem' },
    vaadHeadId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    monthlyFee: { type: Number, required: true, min: 0 },
    plan: { type: String, enum: ['free', 'basic', 'pro'], default: 'free' },
    whatsappGroupId: { type: String },
    stripeCustomerId: { type: String },
    locale: { type: String, enum: ['he', 'fr', 'en'], default: 'he' }
  },
  { timestamps: true }
);

export default model<BuildingDoc>('Building', schema);