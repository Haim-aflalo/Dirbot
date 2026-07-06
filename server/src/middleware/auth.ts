import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';

export function signToken(payload: {
  id: string;
  buildingId: string;
  role: string;
}) {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET missing');
  return jwt.sign(payload, secret, { expiresIn: '7d' });
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;

  if (!token) return res.status(401).json({ error: 'Unauthorized' });

  try {
    const secret = process.env.JWT_SECRET;
    if (!secret) throw new Error('JWT_SECRET missing');
    req.user = jwt.verify(token, secret) as {
      id: string;
      buildingId: string;
      role: string;
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}
