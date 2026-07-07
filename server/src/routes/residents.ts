import { Router } from "express";
import { z } from "zod";
import { assertBuildingAccess, requireRoles } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { Building } from "../models/Building";
import { Resident } from "../models/Resident";
import { normalizePhoneNumber } from "../services/phone";
import { RESIDENT_STATUSES, SUPPORTED_LANGUAGES } from "../types/domain";

const router = Router();
const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

const residentSchema = z.object({
  fullName: z.string().min(2),
  phone: z.string().min(8),
  buildingId: objectIdSchema,
  apartmentNumber: z.string().min(1),
  language: z.enum(SUPPORTED_LANGUAGES),
  status: z.enum(RESIDENT_STATUSES).optional(),
  email: z.string().email().optional(),
  notes: z.string().max(5000).optional()
});

const residentUpdateSchema = residentSchema.partial();

router.use(requireRoles("super_admin", "admin"));

router.get("/", async (req, res, next) => {
  try {
    const buildingIdParam =
      typeof req.query.buildingId === "string" ? objectIdSchema.parse(req.query.buildingId) : undefined;

    if (buildingIdParam) {
      assertBuildingAccess(req, buildingIdParam);
    }

    const query =
      req.user?.role === "super_admin"
        ? buildingIdParam
          ? { buildingId: buildingIdParam }
          : {}
        : buildingIdParam
          ? { buildingId: buildingIdParam }
          : { buildingId: { $in: req.user?.buildingIds ?? [] } };

    const residents = await Resident.find(query).sort({ createdAt: -1 });

    res.status(200).json({ success: true, data: { residents } });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = residentSchema.parse(req.body);
    assertBuildingAccess(req, parsed.buildingId);

    const building = await Building.findById(parsed.buildingId).select("_id");

    if (!building) {
      throw new AppError("Building not found", 404, "BUILDING_NOT_FOUND");
    }

    const resident = await Resident.create({
      ...parsed,
      phone: normalizePhoneNumber(parsed.phone),
      status: parsed.status ?? "active"
    });

    res.status(201).json({ success: true, data: { resident } });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const residentId = objectIdSchema.parse(req.params.id);
    const resident = await Resident.findById(residentId);

    if (!resident) {
      throw new AppError("Resident not found", 404, "RESIDENT_NOT_FOUND");
    }

    assertBuildingAccess(req, resident.buildingId.toString());
    res.status(200).json({ success: true, data: { resident } });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const residentId = objectIdSchema.parse(req.params.id);
    const parsed = residentUpdateSchema.parse(req.body);
    const resident = await Resident.findById(residentId);

    if (!resident) {
      throw new AppError("Resident not found", 404, "RESIDENT_NOT_FOUND");
    }

    assertBuildingAccess(req, resident.buildingId.toString());

    if (parsed.buildingId) {
      assertBuildingAccess(req, parsed.buildingId);
    }

    if (parsed.phone) {
      parsed.phone = normalizePhoneNumber(parsed.phone);
    }

    Object.assign(resident, parsed);
    await resident.save();

    res.status(200).json({ success: true, data: { resident } });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const residentId = objectIdSchema.parse(req.params.id);
    const resident = await Resident.findById(residentId);

    if (!resident) {
      throw new AppError("Resident not found", 404, "RESIDENT_NOT_FOUND");
    }

    assertBuildingAccess(req, resident.buildingId.toString());
    await resident.deleteOne();

    res.status(200).json({
      success: true,
      data: { message: "Resident deleted successfully" }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
