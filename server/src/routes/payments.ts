import { Router } from 'express';
import Stripe from 'stripe';
import Payment from '../models/Payment';
import Resident from '../models/Resident';

const router = Router();

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || '', {
  apiVersion: '2024-06-20' as any,
});

router.post('/create-intent', async (req, res) => {
  const { residentId, amount, description, period } = req.body as {
    residentId: string;
    amount: number;
    description: string;
    period?: string;
  };

  const resident = await Resident.findById(residentId);
  if (!resident) return res.status(404).json({ error: 'Resident not found' });

  const intent = await stripe.paymentIntents.create({
    amount,
    currency: 'ils',
    description,
    metadata: {
      residentId,
      period: period || '',
    },
  });

  await Payment.create({
    buildingId: resident.buildingId,
    residentId,
    amount,
    currency: 'ils',
    status: 'pending',
    method: 'stripe',
    stripePaymentIntentId: intent.id,
    description,
    period,
  });

  res.json({
    clientSecret: intent.client_secret,
    paymentIntentId: intent.id,
  });
});

router.post('/webhook', async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const secret = process.env.STRIPE_WEBHOOK_SECRET || '';

  try {
    const event = stripe.webhooks.constructEvent(
      req.body,
      sig as string,
      secret,
    );

    if (event.type === 'payment_intent.succeeded') {
      const pi = event.data.object as Stripe.PaymentIntent;
      await Payment.findOneAndUpdate(
        { stripePaymentIntentId: pi.id },
        { status: 'succeeded' },
      );
    }

    res.json({ received: true });
  } catch (err: any) {
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }
});

router.get('/', async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.buildingId) filter.buildingId = req.query.buildingId;
  if (req.query.period) filter.period = req.query.period;
  if (req.query.residentId) filter.residentId = req.query.residentId;

  const docs = await Payment.find(filter).sort({ createdAt: -1 });
  res.json(docs);
});

export default router;
