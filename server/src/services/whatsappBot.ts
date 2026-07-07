import axios from "axios";
import { Building } from "../models/Building";
import { Payment } from "../models/Payment";
import { Resident } from "../models/Resident";
import { Ticket } from "../models/Ticket";
import { User } from "../models/User";
import { AppError } from "../middleware/errorHandler";
import { buildHostedPaymentUrl, createOrReusePaymentIntent, findResidentForPayment } from "./paymentService";
import { normalizePhoneNumber } from "./phone";
import type { Language } from "../types/domain";

type ConversationState =
  | "bot_active"
  | "awaiting_ticket_title"
  | "awaiting_ticket_description"
  | "awaiting_ticket_type"
  | "waiting_for_admin"
  | "admin_reply_mode"
  | "closed";

type ConversationSession = {
  sessionId: string;
  residentId: string;
  residentPhone: string;
  buildingId: string;
  adminId: string;
  state: ConversationState;
  language: Language;
  pendingTicketTitle?: string;
  lastResidentMessage?: string;
  updatedAt: number;
};

type IncomingWebhookMessage = {
  phone: string;
  text: string;
};

type WhatsAppSessionView = {
  sessionId: string;
  residentId: string;
  residentPhone: string;
  buildingId: string;
  adminId: string;
  state: ConversationState;
  updatedAt: string;
};

export interface WhatsAppProvider {
  sendMessage(phone: string, text: string): Promise<void>;
}

class GreenApiProvider implements WhatsAppProvider {
  private readonly instanceId: string;
  private readonly token: string;

  constructor(instanceId: string, token: string) {
    this.instanceId = instanceId;
    this.token = token;
  }

  public async sendMessage(phone: string, text: string): Promise<void> {
    const normalized = normalizePhoneNumber(phone).replace("+", "");
    await axios.post(
      `https://api.green-api.com/waInstance${this.instanceId}/sendMessage/${this.token}`,
      {
        chatId: `${normalized}@c.us`,
        message: text
      }
    );
  }
}

const translations: Record<
  Language,
  {
    menu: string;
    unknownResident: string;
    unsupported: string;
    adminHandoff: string;
    ticketPromptTitle: string;
    ticketPromptDescription: string;
    ticketPromptType: string;
    ticketCreated: string;
    noPayments: string;
    paymentListTitle: string;
    help: string;
  }
> = {
  he: {
    menu: "ברוך הבא לדירבוט.\n1. תשלומים פתוחים\n2. קישור לתשלום\n3. פתיחת תקלה\n4. עזרה",
    unknownResident: "המספר הזה אינו מזוהה במערכת. נא ליצור קשר עם ועד הבית.",
    unsupported:
      "הבקשה יצאה מגבולות הבוט. העברנו את השיחה לאחראי הבניין שיחזור אליך דרך המערכת.",
    adminHandoff: "השיחה הועברה לאחראי הבניין. נענה לך בהקדם.",
    ticketPromptTitle: "כתוב כותרת קצרה לתקלה.",
    ticketPromptDescription: "כתוב תיאור קצר של התקלה.",
    ticketPromptType:
      "בחר סוג תקלה: plumbing, cleaning, electricity, elevator, other",
    ticketCreated: "התקלה נפתחה בהצלחה.",
    noPayments: "אין כרגע תשלומים פתוחים.",
    paymentListTitle: "אלה התשלומים הפתוחים שלך:",
    help: "השתמש בתפריט: 1 תשלומים, 2 קישור לתשלום, 3 פתיחת תקלה, 4 עזרה"
  },
  fr: {
    menu: "Bienvenue sur DirBot.\n1. Paiements en attente\n2. Lien de paiement\n3. Declarer un incident\n4. Aide",
    unknownResident: "Ce numero n'est pas reconnu. Merci de contacter le responsable.",
    unsupported:
      "La demande sort du perimetre du bot. La conversation a ete transmise au responsable.",
    adminHandoff: "La conversation a ete transmise au responsable. Il vous repondra bientot.",
    ticketPromptTitle: "Ecris un titre court pour l'incident.",
    ticketPromptDescription: "Ecris une courte description de l'incident.",
    ticketPromptType:
      "Choisis un type: plumbing, cleaning, electricity, elevator, other",
    ticketCreated: "Le ticket a ete cree avec succes.",
    noPayments: "Aucun paiement en attente pour le moment.",
    paymentListTitle: "Voici vos paiements en attente :",
    help: "Utilise le menu : 1 paiements, 2 lien de paiement, 3 incident, 4 aide"
  },
  en: {
    menu: "Welcome to DirBot.\n1. Pending payments\n2. Payment link\n3. Report an issue\n4. Help",
    unknownResident: "This number is not recognized. Please contact the building manager.",
    unsupported:
      "This request is outside the bot scope. The conversation has been forwarded to the building admin.",
    adminHandoff: "The conversation has been handed to the building admin. You will be contacted soon.",
    ticketPromptTitle: "Write a short title for the issue.",
    ticketPromptDescription: "Write a short description of the issue.",
    ticketPromptType:
      "Choose an issue type: plumbing, cleaning, electricity, elevator, other",
    ticketCreated: "Your ticket has been created successfully.",
    noPayments: "There are no pending payments right now.",
    paymentListTitle: "These are your pending payments:",
    help: "Use the menu: 1 payments, 2 payment link, 3 issue, 4 help"
  }
};

const sessions = new Map<string, ConversationSession>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;

const getProvider = (): WhatsAppProvider => {
  const instanceId = process.env.GREEN_API_INSTANCE;
  const token = process.env.GREEN_API_TOKEN;

  if (!instanceId || !token) {
    throw new AppError("Green API is not configured", 500, "WHATSAPP_NOT_CONFIGURED");
  }

  return new GreenApiProvider(instanceId, token);
};

const cleanupSessions = (): void => {
  const threshold = Date.now() - SESSION_TTL_MS;

  for (const [key, session] of sessions.entries()) {
    if (session.updatedAt < threshold) {
      sessions.delete(key);
    }
  }
};

const t = (language: Language) => translations[language] ?? translations.he;

const parseIncomingMessage = (payload: unknown): IncomingWebhookMessage | null => {
  if (!payload || typeof payload !== "object") {
    return null;
  }

  const source = payload as Record<string, unknown>;
  const senderData =
    typeof source.senderData === "object" && source.senderData !== null
      ? (source.senderData as Record<string, unknown>)
      : null;
  const messageData =
    typeof source.messageData === "object" && source.messageData !== null
      ? (source.messageData as Record<string, unknown>)
      : null;
  const textData =
    messageData && typeof messageData.textMessageData === "object" && messageData.textMessageData !== null
      ? (messageData.textMessageData as Record<string, unknown>)
      : null;
  const extendedTextData =
    messageData && typeof messageData.extendedTextMessageData === "object" && messageData.extendedTextMessageData !== null
      ? (messageData.extendedTextMessageData as Record<string, unknown>)
      : null;

  const sender =
    (typeof senderData?.sender === "string" && senderData.sender) ||
    (typeof senderData?.chatId === "string" && senderData.chatId) ||
    "";
  const text =
    (typeof textData?.textMessage === "string" && textData.textMessage) ||
    (typeof extendedTextData?.text === "string" && extendedTextData.text) ||
    (typeof source.message === "string" && source.message) ||
    "";

  if (!sender || !text.trim()) {
    return null;
  }

  const normalizedPhone = normalizePhoneNumber(
    `+${sender.replace(/@c\.us$/, "").replace(/[^\d]/g, "")}`
  );

  return {
    phone: normalizedPhone,
    text: text.trim()
  };
};

const createSession = (params: {
  residentId: string;
  residentPhone: string;
  buildingId: string;
  adminId: string;
  language: Language;
}): ConversationSession => ({
  sessionId: Math.random().toString(36).slice(2, 10),
  residentId: params.residentId,
  residentPhone: params.residentPhone,
  buildingId: params.buildingId,
  adminId: params.adminId,
  state: "bot_active",
  language: params.language,
  updatedAt: Date.now()
});

const sessionForResidentPhone = (phone: string): ConversationSession | undefined => sessions.get(phone);

const saveSession = (phone: string, session: ConversationSession): void => {
  session.updatedAt = Date.now();
  sessions.set(phone, session);
};

const getAdminReplyInstructions = (sessionId: string, residentName: string, residentMessage: string): string =>
  `DirBot handoff\nResident: ${residentName}\nSession: ${sessionId}\nLast message: ${residentMessage}\nReply with:\nreply ${sessionId} your message\nclose ${sessionId}`;

const notifyAdminForHandoff = async (
  provider: WhatsAppProvider,
  session: ConversationSession,
  residentName: string,
  residentMessage: string
): Promise<void> => {
  const admin = await User.findById(session.adminId).select("phone");

  if (!admin?.phone) {
    return;
  }

  await provider.sendMessage(
    admin.phone,
    getAdminReplyInstructions(session.sessionId, residentName, residentMessage)
  );
};

const handleAdminPersonalReply = async (
  provider: WhatsAppProvider,
  adminPhone: string,
  text: string
): Promise<boolean> => {
  const admin = await User.findOne({ phone: adminPhone }).select("_id");

  if (!admin) {
    return false;
  }

  const [command, sessionId, ...messageParts] = text.trim().split(/\s+/);
  const targetSession = [...sessions.values()].find(
    (session) => session.sessionId === sessionId && session.adminId === admin._id.toString()
  );

  if (!targetSession) {
    return false;
  }

  if (command.toLowerCase() === "close") {
    targetSession.state = "closed";
    saveSession(targetSession.residentPhone, targetSession);
    await provider.sendMessage(
      targetSession.residentPhone,
      "The building admin has closed this conversation. Send any new message to open the menu again."
    );
    return true;
  }

  if (command.toLowerCase() === "reply" && messageParts.length > 0) {
    targetSession.state = "admin_reply_mode";
    saveSession(targetSession.residentPhone, targetSession);
    await provider.sendMessage(targetSession.residentPhone, messageParts.join(" "));
    return true;
  }

  return false;
};

const listPendingPaymentsMessage = async (residentId: string, language: Language): Promise<string> => {
  const pendingPayments = await Payment.find({
    residentId,
    status: { $in: ["pending", "requires_action", "failed"] }
  })
    .sort({ billingMonth: 1 })
    .select("billingMonth amount status");

  if (pendingPayments.length === 0) {
    return t(language).noPayments;
  }

  return `${t(language).paymentListTitle}\n${pendingPayments
    .map((payment) => `- ${payment.billingMonth}: ${payment.amount} ILS (${payment.status})`)
    .join("\n")}`;
};

const firstOpenPaymentLink = async (residentId: string): Promise<string | null> => {
  const payment = await Payment.findOne({
    residentId,
    status: { $in: ["pending", "requires_action", "failed"] }
  }).sort({ billingMonth: 1 });

  if (!payment) {
    return null;
  }

  const resident = await findResidentForPayment(payment);
  const withIntent = await createOrReusePaymentIntent(payment, resident);

  if (!withIntent.stripeClientSecret) {
    return null;
  }

  return buildHostedPaymentUrl(withIntent._id.toString(), withIntent.stripeClientSecret);
};

const resolveTicketType = (value: string): "plumbing" | "cleaning" | "electricity" | "elevator" | "other" => {
  const lower = value.toLowerCase();

  if (
    lower === "plumbing" ||
    lower === "cleaning" ||
    lower === "electricity" ||
    lower === "elevator" ||
    lower === "other"
  ) {
    return lower;
  }

  return "other";
};

const processResidentMessage = async (
  provider: WhatsAppProvider,
  message: IncomingWebhookMessage
): Promise<void> => {
  cleanupSessions();

  const resident = await Resident.findOne({ phone: message.phone }).select(
    "_id fullName phone language buildingId status"
  );

  if (!resident || resident.status !== "active") {
    await provider.sendMessage(message.phone, translations.he.unknownResident);
    return;
  }

  const building = await Building.findById(resident.buildingId).select("adminId");

  if (!building) {
    throw new AppError("Building not found for resident", 404, "BUILDING_NOT_FOUND");
  }

  const language = resident.language;
  const existingSession = sessionForResidentPhone(message.phone);
  const session =
    existingSession ??
    createSession({
      residentId: resident._id.toString(),
      residentPhone: resident.phone,
      buildingId: resident.buildingId.toString(),
      adminId: building.adminId.toString(),
      language
    });

  saveSession(message.phone, session);

  if (session.state === "awaiting_ticket_title") {
    session.pendingTicketTitle = message.text;
    session.state = "awaiting_ticket_description";
    saveSession(message.phone, session);
    await provider.sendMessage(message.phone, t(language).ticketPromptDescription);
    return;
  }

  if (session.state === "awaiting_ticket_description") {
    session.lastResidentMessage = message.text;
    session.state = "awaiting_ticket_type";
    saveSession(message.phone, session);
    await provider.sendMessage(message.phone, t(language).ticketPromptType);
    return;
  }

  if (session.state === "awaiting_ticket_type") {
    await Ticket.create({
      buildingId: session.buildingId,
      residentId: session.residentId,
      title: session.pendingTicketTitle ?? "Resident issue",
      description: session.lastResidentMessage ?? "",
      type: resolveTicketType(message.text),
      priority: "medium",
      status: "open"
    });
    session.pendingTicketTitle = undefined;
    session.lastResidentMessage = undefined;
    session.state = "bot_active";
    saveSession(message.phone, session);
    await provider.sendMessage(message.phone, t(language).ticketCreated);
    await provider.sendMessage(message.phone, t(language).menu);
    return;
  }

  const normalized = message.text.toLowerCase();
  const wantsMenu = ["menu", "help", "start", "שלום", "bonjour", "hello", "hi"].includes(normalized);
  const wantsPayments = normalized === "1" || normalized.includes("payment") || normalized.includes("paiement");
  const wantsPaymentLink =
    normalized === "2" || normalized.includes("link") || normalized.includes("payer");
  const wantsTicket =
    normalized === "3" ||
    normalized.includes("ticket") ||
    normalized.includes("incident") ||
    normalized.includes("problem");
  const wantsHelp = normalized === "4" || normalized.includes("help") || normalized.includes("aide");

  if (wantsMenu) {
    session.state = "bot_active";
    saveSession(message.phone, session);
    await provider.sendMessage(message.phone, t(language).menu);
    return;
  }

  if (wantsPayments) {
    await provider.sendMessage(message.phone, await listPendingPaymentsMessage(session.residentId, language));
    return;
  }

  if (wantsPaymentLink) {
    const link = await firstOpenPaymentLink(session.residentId);
    await provider.sendMessage(message.phone, link ?? t(language).noPayments);
    return;
  }

  if (wantsTicket) {
    session.state = "awaiting_ticket_title";
    saveSession(message.phone, session);
    await provider.sendMessage(message.phone, t(language).ticketPromptTitle);
    return;
  }

  if (wantsHelp) {
    await provider.sendMessage(message.phone, t(language).help);
    return;
  }

  session.state = "waiting_for_admin";
  session.lastResidentMessage = message.text;
  saveSession(message.phone, session);
  await provider.sendMessage(message.phone, t(language).unsupported);
  await notifyAdminForHandoff(provider, session, resident.fullName, message.text);
};

export const verifyWhatsAppWebhook = (candidate: string | undefined | null): boolean => {
  const expected = process.env.GREEN_API_WEBHOOK_SECRET;

  if (!expected) {
    return true;
  }

  return Boolean(candidate && candidate === expected);
};

export const handleIncomingWhatsApp = async (payload: unknown): Promise<void> => {
  const provider = getProvider();
  const message = parseIncomingMessage(payload);

  if (!message) {
    return;
  }

  const handledByAdmin = await handleAdminPersonalReply(provider, message.phone, message.text);

  if (handledByAdmin) {
    return;
  }

  await processResidentMessage(provider, message);
};

export const listWhatsAppSessions = (buildingIds: string[], role: "super_admin" | "admin"): WhatsAppSessionView[] =>
  [...sessions.values()]
    .filter((session) => role === "super_admin" || buildingIds.includes(session.buildingId))
    .map((session) => ({
      sessionId: session.sessionId,
      residentId: session.residentId,
      residentPhone: session.residentPhone,
      buildingId: session.buildingId,
      adminId: session.adminId,
      state: session.state,
      updatedAt: new Date(session.updatedAt).toISOString()
    }));

export const closeWhatsAppSession = (sessionId: string): boolean => {
  const entry = [...sessions.entries()].find(([, session]) => session.sessionId === sessionId);

  if (!entry) {
    return false;
  }

  const [phone, session] = entry;
  session.state = "closed";
  saveSession(phone, session);
  return true;
};
