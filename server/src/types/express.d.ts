import 'express';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        buildingId: string;
        role: string;
      };
    }
  }
}

export {};
