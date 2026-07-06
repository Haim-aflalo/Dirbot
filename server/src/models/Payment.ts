import { Schema, model, Types } from 'mongoose';

export interface PaymentDoc {
  buildingId: Types.ObjectId;
  residentId: Types.ObjectId;
  amount: number;
  currency: 'ils';
  status: 'pending' | 'succeeded' | 'failed' | 'refunded';
  method: 'stripe' | 'cash' | 'transfer';
  stripePaymentIntentId?: string;
  description: string;
  period?: string;
  receiptUrl?: string;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<PaymentDoc>(
  {
    buildingId: {
      type: Schema.Types.ObjectId,
      ref: 'Building',
      required: true,
      index: true,
    },
    residentId: {
      type: Schema.Types.ObjectId,
      ref: 'Resident',
      required: true,
      index: true,
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'ils' },
    status: {
      type: String,
      enum: ['pending', 'succeeded', 'failed', 'refunded'],
      default: 'pending',
    },
    method: {
      type: String,
      enum: ['stripe', 'cash', 'transfer'],
      default: 'stripe',
    },
    stripePaymentIntentId: { type: String },
    description: { type: String, required: true },
    period: { type: String },
    receiptUrl: { type: String },
  },
  { timestamps: true },
);

export default model<PaymentDoc>('Payment', schema);
