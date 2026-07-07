import type { Language, UserRole } from "./domain";

declare global {
  namespace Express {
    interface UserContext {
      id: string;
      email: string;
      role: UserRole;
      language: Language;
      buildingIds: string[];
      isActive: boolean;
    }

    interface Request {
      user?: UserContext;
    }
  }
}

export {};
