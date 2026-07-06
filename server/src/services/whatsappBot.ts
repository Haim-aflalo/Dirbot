import axios from 'axios';
import Building from '../models/Building';
import Resident from '../models/Resident';
import Ticket from '../models/Ticket';

type Locale = 'he' | 'fr' | 'en';
type Step = 'idle' | 'await_menu' | 'ticket_category' | 'ticket_description';

type Session = {
  step: Step;
  residentId?: string;
  buildingId?: string;
  locale: Locale;
  ticket?: {
    category?:
      | 'plumbing'
      | 'electricity'
      | 'elevator'
      | 'cleaning'
      | 'security'
      | 'other';
  };
};

const sessions = new Map<string, Session>();

const t = {
  he: {
    menu: 'שלום! 1=תשלום 2=תקלה 3=מצב',
    pay: (amt: number) => `קישור תשלום עבור ₪${amt / 100}`,
    cat: 'בחר קטגוריה 1-6',
    desc: 'תאר את הבעיה',
    done: '✅ התקלה נשמרה',
    unknown: 'לא הבנתי',
  },
  fr: {
    menu: 'Bonjour! 1=Payer 2=Problème 3=Solde',
    pay: (amt: number) => `Lien de paiement pour ₪${amt / 100}`,
    cat: 'Choisissez une catégorie 1-6',
    desc: 'Décrivez le problème',
    done: '✅ Ticket créé',
    unknown: 'Je n’ai pas compris',
  },
  en: {
    menu: 'Hello! 1=Pay 2=Issue 3=Balance',
    pay: (amt: number) => `Payment link for ₪${amt / 100}`,
    cat: 'Choose category 1-6',
    desc: 'Describe the issue',
    done: '✅ Ticket saved',
    unknown: 'I did not understand',
  },
} as const;

const categoryMap: Record<
  string,
  'plumbing' | 'electricity' | 'elevator' | 'cleaning' | 'security' | 'other'
> = {
  '1': 'plumbing',
  '2': 'electricity',
  '3': 'elevator',
  '4': 'cleaning',
  '5': 'security',
  '6': 'other',
};

async function send(chatId: string, message: string) {
  const instance = process.env.GREEN_API_INSTANCE;
  const token = process.env.GREEN_API_TOKEN;
  if (!instance || !token) return;

  await axios.post(
    `https://api.green-api.com/waInstance${instance}/sendMessage/${token}`,
    { chatId, message },
  );
}

export async function handleWhatsAppMessage(body: any) {
  const chatId =
    body?.senderData?.chatId || body?.instanceData?.chatId || body?.chatId;
  const phone = chatId?.replace('@c.us', '');
  const text = String(
    body?.messageData?.textMessageData?.textMessage || body?.text || '',
  )
    .trim()
    .toLowerCase();

  if (!phone || !chatId) return;

  const resident = await Resident.findOne({
    phone: phone.startsWith('+') ? phone : `+${phone}`,
  });

  if (!resident) {
    await send(chatId, 'Numéro non enregistré');
    return;
  }

  const building = await Building.findById(resident.buildingId);
  const locale = resident.locale || 'he';
  const strings = t[locale];
  const session = sessions.get(phone) ?? { step: 'idle', locale };

  session.residentId = String(resident._id);
  session.buildingId = String(resident.buildingId);

  const greetings = ['שלום', 'bonjour', 'hello', 'hi', 'start'];

  if (
    !text ||
    greetings.some((g) => text.includes(g)) ||
    session.step === 'idle'
  ) {
    session.step = 'await_menu';
    sessions.set(phone, session);
    await send(chatId, strings.menu);
    return;
  }

  if (session.step === 'await_menu') {
    if (text === '1') {
      const amount = (building?.monthlyFee ?? 0) * 100;
      await send(chatId, strings.pay(amount));
      session.step = 'idle';
    } else if (text === '2') {
      session.step = 'ticket_category';
      session.ticket = {};
      await send(chatId, strings.cat);
    } else if (text === '3') {
      await send(
        chatId,
        resident.balance > 0
          ? `Solde dû: ₪${resident.balance / 100}`
          : '✅ Aucun solde',
      );
      session.step = 'idle';
    } else {
      await send(chatId, strings.unknown);
    }

    sessions.set(phone, session);
    return;
  }

  if (session.step === 'ticket_category') {
    session.ticket = { category: categoryMap[text] || 'other' };
    session.step = 'ticket_description';
    sessions.set(phone, session);
    await send(chatId, strings.desc);
    return;
  }

  if (session.step === 'ticket_description') {
    await Ticket.create({
      buildingId: session.buildingId,
      residentId: session.residentId,
      title: `Ticket - ${resident.apartmentNumber}`,
      description: text,
      category: (session.ticket?.category as any) || 'other',
      priority: 'medium',
      status: 'open',
      mediaUrls: [],
    });

    session.step = 'idle';
    sessions.set(phone, session);
    await send(chatId, strings.done);
  }
}
