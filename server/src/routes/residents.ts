import { Router } from 'express';
import { z } from 'zod';
import Resident from '../models/Resident';

const router = Router();

const bodySchema = z.object({
  buildingId: z.string(),
  apartmentNumber: z.string(),
  fullName: z.string().min(2),
  phone: z.string().min(8),
  email: z.string().email().optional(),
  locale: z.enum(['he', 'fr', 'en']).default('he'),
});

router.get('/', async (req, res) => {
  const { buildingId } = req.query;
  const docs = await Resident.find(
    buildingId ? { buildingId, active: true } : { active: true },
  );
  res.json(docs);
});

router.post('/', async (req, res) => {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: parsed.error.flatten() });

  try {
    const doc = await Resident.create(parsed.data);
    res.status(201).json(doc);
  } catch (e: any) {
    if (e?.code === 11000)
      return res.status(409).json({ error: 'Duplicate resident' });
    throw e;
  }
});

router.delete('/:id', async (req, res) => {
  const doc = await Resident.findByIdAndUpdate(
    req.params.id,
    { active: false },
    { new: true },
  );
  if (!doc) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

export default router;
