import { Schema, model, Types } from 'mongoose';

export interface ResidentDoc {
  buildingId: Types.ObjectId;
  apartmentNumber: string;
  fullName: string;
  phone: string;
  email?: string;
  locale: 'he' | 'fr' | 'en';
  isVaadHead: boolean;
  balance: number;
  active: boolean;
  stripeCustomerId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<ResidentDoc>(
  {
    buildingId: {
      type: Schema.Types.ObjectId,
      ref: 'Building',
      required: true,
      index: true,
    },
    apartmentNumber: { type: String, required: true },
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, unique: true },
    email: { type: String, lowercase: true, trim: true },
    locale: { type: String, enum: ['he', 'fr', 'en'], default: 'he' },
    isVaadHead: { type: Boolean, default: false },
    balance: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
    stripeCustomerId: { type: String },
  },
  { timestamps: true },
);

schema.index({ buildingId: 1, apartmentNumber: 1 }, { unique: true });

export default model<ResidentDoc>('Resident', schema);
