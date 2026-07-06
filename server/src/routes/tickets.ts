import { Router } from 'express';
import { z } from 'zod';
import Ticket from '../models/Ticket';

const router = Router();

const bodySchema = z.object({
  buildingId: z.string(),
  residentId: z.string(),
  title: z.string().min(2),
  description: z.string().min(2),
  category: z.enum([
    'plumbing',
    'electricity',
    'elevator',
    'cleaning',
    'security',
    'other',
  ]),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  mediaUrls: z.array(z.string()).default([]),
  whatsappMsgId: z.string().optional(),
});

router.get('/', async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (req.query.buildingId) filter.buildingId = req.query.buildingId;
  if (req.query.status) filter.status = req.query.status;

  const docs = await Ticket.find(filter).sort({ createdAt: -1 });
  res.json(docs);
});

router.post('/', async (req, res) => {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: parsed.error.flatten() });

  const doc = await Ticket.create(parsed.data);
  res.status(201).json(doc);
});

router.patch('/:id/status', async (req, res) => {
  const status = req.body?.status;
  const update: Record<string, unknown> = { status };
  if (status === 'resolved') update.resolvedAt = new Date();

  const doc = await Ticket.findByIdAndUpdate(req.params.id, update, {
    new: true,
  });
  if (!doc) return res.status(404).json({ error: 'Not found' });
  res.json(doc);
});

export default router;
