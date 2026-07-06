import { Router } from 'express';
import { handleWhatsAppMessage } from '../services/whatsappBot';

const router = Router();

router.post('/webhook', async (req, res) => {
  await handleWhatsAppMessage(req.body);
  res.json({ ok: true });
});

export default router;
