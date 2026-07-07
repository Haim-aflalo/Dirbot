import { Router } from "express";
import { z } from "zod";
import { assertBuildingAccess, requireRoles } from "../middleware/auth";
import { AppError } from "../middleware/errorHandler";
import { Ticket } from "../models/Ticket";
import { TICKET_PRIORITIES, TICKET_STATUSES, TICKET_TYPES } from "../types/domain";

const router = Router();
const objectIdSchema = z.string().regex(/^[a-f\d]{24}$/i);

const ticketSchema = z.object({
  buildingId: objectIdSchema,
  residentId: objectIdSchema.optional(),
  title: z.string().min(2),
  description: z.string().min(3),
  type: z.enum(TICKET_TYPES),
  priority: z.enum(TICKET_PRIORITIES),
  status: z.enum(TICKET_STATUSES).optional(),
  assignedTo: objectIdSchema.optional()
});

const ticketUpdateSchema = z.object({
  title: z.string().min(2).optional(),
  description: z.string().min(3).optional(),
  type: z.enum(TICKET_TYPES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  assignedTo: objectIdSchema.optional()
});

router.use(requireRoles("super_admin", "admin"));

router.get("/", async (req, res, next) => {
  try {
    const buildingId =
      typeof req.query.buildingId === "string" ? objectIdSchema.parse(req.query.buildingId) : undefined;

    if (buildingId) {
      assertBuildingAccess(req, buildingId);
    }

    const query =
      req.user?.role === "super_admin"
        ? buildingId
          ? { buildingId }
          : {}
        : buildingId
          ? { buildingId }
          : { buildingId: { $in: req.user?.buildingIds ?? [] } };

    const tickets = await Ticket.find(query).sort({ createdAt: -1 });
    res.status(200).json({ success: true, data: { tickets } });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  try {
    const parsed = ticketSchema.parse(req.body);
    assertBuildingAccess(req, parsed.buildingId);

    const ticket = await Ticket.create({
      ...parsed,
      status: parsed.status ?? "open",
      createdByUserId: req.user?.id
    });

    res.status(201).json({ success: true, data: { ticket } });
  } catch (error) {
    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const ticketId = objectIdSchema.parse(req.params.id);
    const ticket = await Ticket.findById(ticketId);

    if (!ticket) {
      throw new AppError("Ticket not found", 404, "TICKET_NOT_FOUND");
    }

    assertBuildingAccess(req, ticket.buildingId.toString());
    res.status(200).json({ success: true, data: { ticket } });
  } catch (error) {
    next(error);
  }
});

router.patch("/:id", async (req, res, next) => {
  try {
    const ticketId = objectIdSchema.parse(req.params.id);
    const parsed = ticketUpdateSchema.parse(req.body);
    const ticket = await Ticket.findById(ticketId);

    if (!ticket) {
      throw new AppError("Ticket not found", 404, "TICKET_NOT_FOUND");
    }

    assertBuildingAccess(req, ticket.buildingId.toString());
    Object.assign(ticket, parsed);

    if (parsed.status === "resolved" || parsed.status === "closed") {
      ticket.resolvedAt = new Date();
    }

    await ticket.save();

    res.status(200).json({ success: true, data: { ticket } });
  } catch (error) {
    next(error);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    const ticketId = objectIdSchema.parse(req.params.id);
    const ticket = await Ticket.findById(ticketId);

    if (!ticket) {
      throw new AppError("Ticket not found", 404, "TICKET_NOT_FOUND");
    }

    assertBuildingAccess(req, ticket.buildingId.toString());
    await ticket.deleteOne();

    res.status(200).json({
      success: true,
      data: { message: "Ticket deleted successfully" }
    });
  } catch (error) {
    next(error);
  }
});

export default router;
