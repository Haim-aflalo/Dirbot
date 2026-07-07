import { Router } from "express";
import { z } from "zod";
import { assertBuildingAccess, requireRoles } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { Building } from "../models/Building";
import { User } from "../models/User";
import { SUPPORTED_LANGUAGES } from "../types/domain";

const router = Router();

const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

const createBuildingSchema = z.object({
  name: z.string().min(2),
  address: z.string().min(3),
  city: z.string().min(2),
  unitCount: z.number().int().positive(),
  defaultLanguage: z.enum(SUPPORTED_LANGUAGES).optional(),
  monthlyFeeDefault: z.number().nonnegative(),
  billingDayOfMonth: z.number().int().min(1).max(28),
  adminId: objectIdSchema.optional()
});

const updateBuildingSchema = createBuildingSchema.partial();

router.use(requireRoles("super_admin", "admin"));

router.get("/", async (req, res, next) => {
  try {
    const query =
      req.user?.role === "super_admin"
        ? {}
        : {
            _id: { $in: req.user?.buildingIds ?? [] }
          };

    const buildings = await Building.find(query).sort({ createdAt: -1 });

    res.status(200).json({ success: true, data: { buildings } });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = createBuildingSchema.parse(req.body);
    const adminId = req.user?.role === "admin" ? req.user.id : parsed.adminId;

    if (!adminId) {
      throw new AppError("adminId is required", 400, "ADMIN_ID_REQUIRED");
    }

    if (req.user?.role === "admin" && adminId !== req.user.id) {
      throw new AppError("Admins can only create buildings assigned to themselves", 403, "FORBIDDEN");
    }

    const admin = await User.findById(adminId).select("role");

    if (!admin || admin.role !== "admin") {
      throw new AppError("Building admin must be an existing admin user", 400, "INVALID_ADMIN");
    }

    const building = await Building.create({
      ...parsed,
      adminId,
      defaultLanguage: parsed.defaultLanguage ?? process.env.DEFAULT_LOCALE ?? "he"
    });

    await User.findByIdAndUpdate(adminId, {
      $addToSet: { buildingIds: building._id }
    });

    res.status(201).json({ success: true, data: { building } });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const buildingId = objectIdSchema.parse(req.params.id);
    assertBuildingAccess(req, buildingId);

    const building = await Building.findById(buildingId);

    if (!building) {
      throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
    }

    res.status(200).json({ success: true, data: { building } });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const buildingId = objectIdSchema.parse(req.params.id);
    assertBuildingAccess(req, buildingId);
    const parsed = updateBuildingSchema.parse(req.body);

    const building = await Building.findById(buildingId);

    if (!building) {
      throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
    }

    if (req.user?.role === "admin" && parsed.adminId && parsed.adminId !== req.user.id) {
      throw new AppError("Admins cannot reassign a building to another admin", 403, "FORBIDDEN");
    }

    const previousAdminId = building.adminId.toString();
    Object.assign(building, parsed);

    if (parsed.adminId) {
      const nextAdmin = await User.findById(parsed.adminId).select("role");

      if (!nextAdmin || nextAdmin.role !== "admin") {
        throw new AppError("Building admin must be an existing admin user", 400, "INVALID_ADMIN");
      }
    }

    await building.save();

    if (parsed.adminId && parsed.adminId !== previousAdminId) {
      await User.findByIdAndUpdate(previousAdminId, { $pull: { buildingIds: building._id } });
      await User.findByIdAndUpdate(parsed.adminId, { $addToSet: { buildingIds: building._id } });
    }

    res.status(200).json({ success: true, data: { building } });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const buildingId = objectIdSchema.parse(req.params.id);
    assertBuildingAccess(req, buildingId);

    const building = await Building.findByIdAndDelete(buildingId);

    if (!building) {
      throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
    }

    await User.findByIdAndUpdate(building.adminId, {
      $pull: { buildingIds: building._id }
    });

    res.status(200).json({
      success: true,
      data: { message: "Building deleted successfully" }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
