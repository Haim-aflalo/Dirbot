export const SUPPORTED_LANGUAGES = ["he", "fr", "en"] as const;
export type Language = (typeof SUPPORTED_LANGUAGES)[number];

export const USER_ROLES = ["super_admin", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const RESIDENT_STATUSES = ["active", "inactive", "moved_out"] as const;
export type ResidentStatus = (typeof RESIDENT_STATUSES)[number];

export const PAYMENT_STATUSES = [
  "pending",
  "requires_action",
  "succeeded",
  "failed",
  "canceled"
] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_METHODS = [
  "card",
  "apple_pay",
  "google_pay",
  "auto_monthly"
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const TICKET_STATUSES = ["open", "in_progress", "resolved", "closed"] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const TICKET_TYPES = [
  "plumbing",
  "cleaning",
  "electricity",
  "elevator",
  "other"
] as const;
export type TicketType = (typeof TICKET_TYPES)[number];
