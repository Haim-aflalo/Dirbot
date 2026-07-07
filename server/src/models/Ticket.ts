import { Schema, model, type InferSchemaType, type HydratedDocument } from "mongoose";
import { TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES } from "../types/domain";

const ticketSchema = new Schema(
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
      index: true
    },
    createdByUserId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    description: {
      type: String,
      required: true,
      trim: true
    },
    type: {
      type: String,
      enum: TICKET_TYPES,
      required: true
    },
    priority: {
      type: String,
      enum: TICKET_PRIORITIES,
      required: true
    },
    status: {
      type: String,
      enum: TICKET_STATUSES,
      required: true,
      default: "open"
    },
    assignedTo: {
      type: Schema.Types.ObjectId,
      ref: "User",
      index: true
    },
    resolvedAt: {
      type: Date
    }
  },
  {
    timestamps: true
  }
);

ticketSchema.index({ buildingId: 1, status: 1, priority: 1 });

export type TicketDocument = HydratedDocument<InferSchemaType<typeof ticketSchema>>;

export const Ticket = model<InferSchemaType<typeof ticketSchema>>("Ticket", ticketSchema);
