import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRoles, signAccessToken, signRefreshToken, hashRefreshToken, verifyToken } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { User, comparePassword, hashPassword } from "../models/User";
import { normalizePhoneNumber } from "../services/phone";
import { SUPPORTED_LANGUAGES, USER_ROLES, type UserRole } from "../types/domain";

const router = Router();

const createUserSchema = z.object({
  fullName: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
  role: z.enum(USER_ROLES),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  phone: z.string().optional(),
  isActive: z.boolean().optional()
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8)
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1)
});

const sanitizeUser = (user: {
  _id: { toString(): string };
  fullName: string;
  email: string;
  role: string;
  language: string;
  buildingIds: Array<{ toString(): string }>;
  isActive: boolean;
  phone?: string | null;
  lastLoginAt?: Date | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}) => ({
  id: user._id.toString(),
  fullName: user.fullName,
  email: user.email,
  role: user.role,
  language: user.language,
  buildingIds: user.buildingIds.map((buildingId) => buildingId.toString()),
  isActive: user.isActive,
  phone: user.phone ?? undefined,
  lastLoginAt: user.lastLoginAt ?? undefined,
  createdAt: user.createdAt ?? undefined,
  updatedAt: user.updatedAt ?? undefined
});

const issueTokens = async (userId: string, role: "super_admin" | "admin") => {
  const accessToken = signAccessToken({ id: userId, role });
  const refreshToken = signRefreshToken({ id: userId, role });
  const refreshTokenDigest = hashRefreshToken(refreshToken);

  await User.findByIdAndUpdate(userId, {
    $addToSet: { refreshTokenHashes: refreshTokenDigest }
  }).select("+refreshTokenHashes");

  return { accessToken, refreshToken };
};

const createUserHandler = async (
  body: unknown,
  actorRole?: "super_admin" | "admin"
): Promise<{
  user: ReturnType<typeof sanitizeUser>;
}> => {
  const parsed = createUserSchema.parse(body);
  const normalizedEmail = parsed.email.toLowerCase();
  const existingUser = await User.findOne({ email: normalizedEmail }).select("_id");

  if (existingUser) {
    throw new AppError("A user with this email already exists", 409, "USER_ALREADY_EXISTS");
  }

  const totalUsers = await User.countDocuments();

  if (totalUsers === 0) {
    if (parsed.role !== "super_admin") {
      throw new AppError("The first account must be a super admin", 400, "FIRST_USER_MUST_BE_SUPER_ADMIN");
    }
  } else if (actorRole !== "super_admin") {
    throw new AppError("Only super admins can create users", 403, "FORBIDDEN");
  }

  const passwordHash = await hashPassword(parsed.password);

  const user = await User.create({
    fullName: parsed.fullName,
    email: normalizedEmail,
    passwordHash,
    role: parsed.role,
    language: parsed.language ?? process.env.DEFAULT_LOCALE ?? "he",
    buildingIds: [],
    isActive: parsed.isActive ?? true,
    phone: parsed.phone ? normalizePhoneNumber(parsed.phone) : undefined
  });

  return { user: sanitizeUser(user) };
};

router.post("/create-user", async (req, res, next) => {
  try {
    const totalUsers = await User.countDocuments();

    if (totalUsers > 0) {
      if (!req.headers.authorization) {
        throw new AppError("Authentication required", 401, "AUTH_REQUIRED");
      }

      const authHeader = req.headers.authorization.split(" ");
      const token = authHeader[1];

      if (!token) {
        throw new AppError("Invalid authorization header", 401, "INVALID_AUTH_HEADER");
      }

      const payload = verifyToken(token);

      if (payload.type !== "access") {
        throw new AppError("Invalid access token", 401, "INVALID_ACCESS_TOKEN");
      }

      const actor = await User.findById(payload.sub).select("role isActive");

      if (!actor || !actor.isActive || actor.role !== "super_admin") {
        throw new AppError("Only active super admins can create users", 403, "FORBIDDEN");
      }
    }

    const result = await createUserHandler(req.body, "super_admin");
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.post("/register", requireAuth, requireRoles("super_admin"), async (req, res, next) => {
  try {
    const result = await createUserHandler(req.body, req.user?.role);
    res.status(201).json({ success: true, data: result });
  } catch (error) {
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const user = await User.findOne({ email: parsed.email.toLowerCase() }).select(
      "+passwordHash +refreshTokenHashes fullName email role language buildingIds isActive phone lastLoginAt createdAt updatedAt"
    );

    if (!user || !user.passwordHash) {
      throw new AppError("Invalid credentials", 401, "INVALID_CREDENTIALS");
    }

    const passwordMatches = await comparePassword(parsed.password, user.passwordHash);

    if (!passwordMatches) {
      throw new AppError("Invalid credentials", 401, "INVALID_CREDENTIALS");
    }

    if (!user.isActive) {
      throw new AppError("User account is inactive", 403, "USER_INACTIVE");
    }

    user.lastLoginAt = new Date();
    await user.save();

    const { accessToken, refreshToken } = await issueTokens(user._id.toString(), user.role as UserRole);

    res.status(200).json({
      success: true,
      data: {
        user: sanitizeUser(user),
        accessToken,
        refreshToken
      }
    });
  } catch (error) {
    next(error);
  }
});

router.get("/me", requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.user?.id).select(
      "fullName email role language buildingIds isActive phone lastLoginAt createdAt updatedAt"
    );

    if (!user) {
      throw new AppError("User not found", 404, "USER_NOT_FOUND");
    }

    res.status(200).json({
      success: true,
      data: {
        user: sanitizeUser(user)
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/refresh", async (req, res, next) => {
  try {
    const parsed = refreshSchema.parse(req.body);
    const payload = verifyToken(parsed.refreshToken);

    if (payload.type !== "refresh") {
      throw new AppError("Invalid refresh token", 401, "INVALID_REFRESH_TOKEN");
    }

    const user = await User.findById(payload.sub).select(
      "+refreshTokenHashes role isActive"
    );

    if (!user || !user.isActive) {
      throw new AppError("User account is inactive or missing", 401, "USER_INACTIVE");
    }

    const incomingDigest = hashRefreshToken(parsed.refreshToken);

    if (!user.refreshTokenHashes.includes(incomingDigest)) {
      throw new AppError("Refresh token has been revoked", 401, "REFRESH_TOKEN_REVOKED");
    }

    const nextAccessToken = signAccessToken({ id: user._id.toString(), role: user.role as UserRole });
    const nextRefreshToken = signRefreshToken({ id: user._id.toString(), role: user.role as UserRole });
    const nextDigest = hashRefreshToken(nextRefreshToken);

    user.refreshTokenHashes = user.refreshTokenHashes.filter((digest) => digest !== incomingDigest);
    user.refreshTokenHashes.push(nextDigest);
    await user.save();

    res.status(200).json({
      success: true,
      data: {
        accessToken: nextAccessToken,
        refreshToken: nextRefreshToken
      }
    });
  } catch (error) {
    next(error);
  }
});

router.post("/logout", async (req, res, next) => {
  try {
    const parsed = refreshSchema.parse(req.body);
    const payload = verifyToken(parsed.refreshToken);

    if (payload.type !== "refresh") {
      throw new AppError("Invalid refresh token", 401, "INVALID_REFRESH_TOKEN");
    }

    const digest = hashRefreshToken(parsed.refreshToken);
    await User.findByIdAndUpdate(payload.sub, {
      $pull: { refreshTokenHashes: digest }
    });

    res.status(200).json({
      success: true,
      data: {
        message: "Logged out successfully"
      }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
