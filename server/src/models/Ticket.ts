import { Schema, model, Types } from 'mongoose';

export interface TicketDoc {
  buildingId: Types.ObjectId;
  residentId: Types.ObjectId;
  title: string;
  description: string;
  category:
    | 'plumbing'
    | 'electricity'
    | 'elevator'
    | 'cleaning'
    | 'security'
    | 'other';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  mediaUrls: string[];
  whatsappMsgId?: string;
  resolvedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const schema = new Schema<TicketDoc>(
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
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true },
    category: {
      type: String,
      enum: [
        'plumbing',
        'electricity',
        'elevator',
        'cleaning',
        'security',
        'other',
      ],
      default: 'other',
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high', 'urgent'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'resolved', 'closed'],
      default: 'open',
    },
    mediaUrls: { type: [String], default: [] },
    whatsappMsgId: { type: String },
    resolvedAt: { type: Date },
  },
  { timestamps: true },
);

export default model<TicketDoc>('Ticket', schema);
