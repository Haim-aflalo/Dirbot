import crypto from "crypto";
import type { NextFunction, Request, Response } from "express";
import jwt, { type SignOptions } from "jsonwebtoken";
import { User } from "../models/User";
import { AppError } from "./errorHandler";
import type { Language, UserRole } from "../types/domain";

type JwtPayload = {
  sub: string;
  role: UserRole;
  type: "access" | "refresh";
};

const jwtSecret = process.env.JWT_SECRET;
const jwtExpiresIn = (process.env.JWT_EXPIRES_IN ?? "15m") as SignOptions["expiresIn"];
const refreshExpiresIn = "30d" as SignOptions["expiresIn"];

const ensureJwtSecret = (): string => {
  if (!jwtSecret) {
    throw new Error("JWT_SECRET is required");
  }

  return jwtSecret;
};

export const signAccessToken = (user: {
  id: string;
  role: UserRole;
}): string =>
  jwt.sign({ sub: user.id, role: user.role, type: "access" }, ensureJwtSecret(), {
    expiresIn: jwtExpiresIn
  });

export const signRefreshToken = (user: {
  id: string;
  role: UserRole;
}): string =>
  jwt.sign({ sub: user.id, role: user.role, type: "refresh" }, ensureJwtSecret(), {
    expiresIn: refreshExpiresIn
  });

export const hashRefreshToken = (token: string): string =>
  crypto.createHash("sha256").update(token).digest("hex");

export const verifyToken = (token: string): JwtPayload =>
  jwt.verify(token, ensureJwtSecret()) as JwtPayload;

const extractBearerToken = (req: Request): string => {
  const authorization = req.headers.authorization;

  if (!authorization) {
    throw new AppError("Missing authorization header", 401, "AUTH_REQUIRED");
  }

  const [scheme, token] = authorization.split(" ");

  if (scheme !== "Bearer" || !token) {
    throw new AppError("Invalid authorization header", 401, "INVALID_AUTH_HEADER");
  }

  return token;
};

export const requireAuth = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
  try {
    const token = extractBearerToken(req);
    const payload = verifyToken(token);

    if (payload.type !== "access") {
      throw new AppError("Invalid access token", 401, "INVALID_ACCESS_TOKEN");
    }

    const user = await User.findById(payload.sub).select("email role language buildingIds isActive");

    if (!user || !user.isActive) {
      throw new AppError("User account is inactive or missing", 401, "USER_INACTIVE");
    }

    req.user = {
      id: user._id.toString(),
      email: user.email,
      role: user.role as UserRole,
      language: user.language as Language,
      buildingIds: user.buildingIds.map((buildingId) => buildingId.toString()),
      isActive: user.isActive
    };

    next();
  } catch (error) {
    next(
      error instanceof AppError ? error : new AppError("Authentication failed", 401, "AUTH_FAILED")
    );
  }
};

export const requireRoles =
  (...roles: UserRole[]) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError("Authentication required", 401, "AUTH_REQUIRED"));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new AppError("Forbidden", 403, "FORBIDDEN"));
      return;
    }

    next();
  };

export const hasBuildingAccess = (req: Request, buildingId: string): boolean => {
  if (!req.user) {
    return false;
  }

  return req.user.role === "super_admin" || req.user.buildingIds.includes(buildingId);
};

export const assertBuildingAccess = (req: Request, buildingId: string): void => {
  if (!hasBuildingAccess(req, buildingId)) {
    throw new AppError("You do not have access to this building", 403, "BUILDING_FORBIDDEN");
  }
};
