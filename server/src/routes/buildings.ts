import { Router } from 'express';
import { z } from 'zod';
import Building from '../models/Building';

const router = Router();

const bodySchema = z.object({
  name: z.string().min(2),
  address: z.string().min(3),
  city: z.string().default('Jerusalem'),
  monthlyFee: z.number().min(0),
  locale: z.enum(['he', 'fr', 'en']).default('he'),
});

router.get('/:id', async (req, res) => {
  const doc = await Building.findById(req.params.id);
  if (!doc) return res.status(404).json({ error: 'Not found' });
  res.json(doc);
});

router.post('/', async (req, res) => {
  const parsed = bodySchema.safeParse(req.body);
  if (!parsed.success)
    return res.status(400).json({ error: parsed.error.flatten() });

  const doc = await Building.create({
    ...parsed.data,
    vaadHeadId: req.user?.id,
  });

  res.status(201).json(doc);
});

router.patch('/:id', async (req, res) => {
  const doc = await Building.findByIdAndUpdate(req.params.id, req.body, {
    new: true,
    runValidators: true,
  });

  if (!doc) return res.status(404).json({ error: 'Not found' });
  res.json(doc);
});

export default router;
