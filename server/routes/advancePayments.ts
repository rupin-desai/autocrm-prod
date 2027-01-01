import type { Express } from "express";
import { AdvancePayment } from "../models/AdvancePayment";
import { RegistrationCustomer } from "../models/RegistrationCustomer";
import { RegistrationVehicle } from "../models/RegistrationVehicle";
import { ServiceVisit } from "../models/ServiceVisit";
import { requireAuth, requirePermission } from "../middleware";
import {
  insertAdvancePaymentSchema,
  updateAdvancePaymentSchema,
  updateAdvanceReminderSchema,
} from "../schemas";
import { logActivity } from "../utils/activityLogger";
import { resolveDateRange } from "../utils/dateRange";
import { sendCustomerUpdate } from "../services/customerUpdates";
import {
  escapeRegex,
  handleRouteError,
  pagedResponse,
  paginate,
  sessionUser,
} from "./helpers";
import {
  resolveTrustedOwnership,
  ownershipFields,
} from "../services/ownership";

// Requirement 2: Advance Payment Received.
// Records an advance against a customer and a piece of pending work, with a
// user-editable reminder (default 15 days) linked to that pending work.

export function registerAdvancePaymentRoutes(app: Express) {
  app.get(
    "/api/advance-payments",
    requireAuth,
    requirePermission("advancePayments", "read"),
    async (req, res) => {
      try {
        const {
          status,
          customerId,
          search,
          period,
          date,
          month,
          year,
          fromDate,
          toDate,
        } = req.query as Record<string, string>;
        const { page, limit, skip } = paginate(req);

        const query: any = {};
        if (status) query.status = status;
        if (customerId) query.customerId = customerId;

        // Only apply a date window when the caller asked for one.
        if (period || date || month || year || fromDate || toDate) {
          const range = resolveDateRange({
            period,
            date,
            month,
            year,
            fromDate,
            toDate,
          });
          query.receivedDate = { $gte: range.from, $lte: range.to };
        }

        if (search) {
          const rx = new RegExp(escapeRegex(search), "i");
          query.$or = [
            { customerName: rx },
            { customerMobile: rx },
            { vehicleNumber: rx },
            { itemOrService: rx },
            { relatedWork: rx },
          ];
        }

        const [items, total, totals] = await Promise.all([
          AdvancePayment.find(query)
            .sort({ receivedDate: -1 })
            .skip(skip)
            .limit(limit)
            .lean(),
          AdvancePayment.countDocuments(query),
          AdvancePayment.aggregate([
            { $match: query },
            {
              $group: {
                _id: "$status",
                amount: { $sum: "$amount" },
                count: { $sum: 1 },
              },
            },
          ]),
        ]);

        const summary = totals.reduce(
          (acc: any, row: any) => {
            acc.byStatus[row._id] = { amount: row.amount, count: row.count };
            acc.totalAmount += row.amount;
            acc.totalCount += row.count;
            if (row._id === "pending") acc.pendingAmount = row.amount;
            return acc;
          },
          {
            byStatus: {} as Record<string, any>,
            totalAmount: 0,
            totalCount: 0,
            pendingAmount: 0,
          },
        );

        res.json({ ...pagedResponse(items, total, page, limit), summary });
      } catch (error) {
        handleRouteError(res, error, "Failed to fetch advance payments");
      }
    },
  );

  app.get(
    "/api/advance-payments/:id",
    requireAuth,
    requirePermission("advancePayments", "read"),
    async (req, res) => {
      try {
        const advance = await AdvancePayment.findById(req.params.id).lean();
        if (!advance)
          return res.status(404).json({ error: "Advance payment not found" });
        res.json(advance);
      } catch (error) {
        handleRouteError(res, error, "Failed to fetch advance payment");
      }
    },
  );

  app.post(
    "/api/advance-payments",
    requireAuth,
    requirePermission("advancePayments", "create"),
    async (req, res) => {
      try {
        const data = insertAdvancePaymentSchema.parse(req.body);
        const user = sessionUser(req);

        const customer = (await RegistrationCustomer.findById(
          data.customerId,
        ).lean()) as any;
        if (!customer)
          return res.status(404).json({ error: "Customer not found" });

        let vehicleNumber = data.vehicleNumber;
        if (data.vehicleId) {
          const vehicle = (await RegistrationVehicle.findById(
            data.vehicleId,
          ).lean()) as any;
          if (vehicle)
            vehicleNumber = vehicle.vehicleNumber || vehicle.vehicleId;
        }

        const advance = new AdvancePayment({
          ...data,
          ...ownershipFields(
            await resolveTrustedOwnership(req as any, [
              (customer as any).companyId,
            ]),
          ),
          customerName: customer.fullName,
          customerMobile: customer.mobileNumber,
          vehicleNumber,
          receivedDate: data.receivedDate || new Date(),
          recordedBy: user.userId,
          recordedByName: user.userName,
        });
        await advance.save();

        // Requirement 6: confirm the advance to the customer automatically.
        const update = await sendCustomerUpdate({
          kind: "advance_received",
          to: customer.mobileNumber,
          customerId: customer._id.toString(),
          handledBy: user.userId,
          context: {
            customerName: customer.fullName,
            vehicleNumber,
            workDescription: advance.itemOrService,
            paidAmount: advance.amount,
            paymentMode: advance.paymentMode,
          },
        });

        await logActivity({
          userId: user.userId,
          userName: user.userName,
          userRole: user.userRole,
          action: "create",
          resource: "advance_payment",
          resourceId: advance._id.toString(),
          description: `Recorded advance of ₹${advance.amount} from ${customer.fullName} for ${advance.itemOrService}`,
          ipAddress: req.ip,
        });

        res.status(201).json({ ...advance.toObject(), whatsappUpdate: update });
      } catch (error) {
        handleRouteError(res, error, "Failed to record advance payment");
      }
    },
  );

  // The customer has come for the work: the advance moves to Phase I (Inquired) of the service flow.
  app.post(
    "/api/advance-payments/:id/start-job",
    requireAuth,
    requirePermission("advancePayments", "update"),
    async (req, res) => {
      try {
        const advance = await AdvancePayment.findById(req.params.id);
        if (!advance) return res.status(404).json({ error: "Advance payment not found" });
        if (advance.serviceVisitId)
          return res.status(400).json({ error: "A job was already started for this advance", serviceVisitId: advance.serviceVisitId });
        if (!advance.vehicleNumber)
          return res.status(400).json({ error: "Add the vehicle number to this advance first" });
        const customer: any = await RegistrationCustomer.findById(advance.customerId).lean();
        if (!customer) return res.status(404).json({ error: "Customer not found" });
        const visit = await ServiceVisit.create({
          customerId: advance.customerId,
          vehicleReg: advance.vehicleNumber,
          status: "inquired",
          partsSource: "manual",
          notes: `Advance ₹${advance.amount}: ${advance.itemOrService}`,
          ...ownershipFields(await resolveTrustedOwnership(req as any, [customer.companyId])),
        });
        advance.serviceVisitId = visit._id;
        await advance.save();
        res.json({ serviceVisitId: visit._id });
      } catch (error) {
        handleRouteError(res, error, "Failed to start the job");
      }
    },
  );

  app.patch(
    "/api/advance-payments/:id",
    requireAuth,
    requirePermission("advancePayments", "update"),
    async (req, res) => {
      try {
        const data = updateAdvancePaymentSchema.parse(req.body);
        const user = sessionUser(req);

        const advance = await AdvancePayment.findById(req.params.id);
        if (!advance)
          return res.status(404).json({ error: "Advance payment not found" });

        if (
          advance.status === "adjusted" &&
          data.amount !== undefined &&
          data.amount !== advance.amount
        ) {
          return res.status(400).json({
            error:
              "Cannot change the amount of an advance already adjusted against an invoice",
          });
        }

        // Changing the reminder window re-derives reminderDate and re-arms the reminder.
        const reminderChanged =
          (data.reminderDays !== undefined &&
            data.reminderDays !== advance.reminderDays) ||
          data.receivedDate !== undefined;

        Object.assign(advance, data);
        if (reminderChanged) advance.reminderSentAt = undefined;

        await advance.save();

        await logActivity({
          userId: user.userId,
          userName: user.userName,
          userRole: user.userRole,
          action: "update",
          resource: "advance_payment",
          resourceId: advance._id.toString(),
          description: `Updated advance payment for ${advance.customerName}`,
          details: data,
          ipAddress: req.ip,
        });

        res.json(advance);
      } catch (error) {
        handleRouteError(res, error, "Failed to update advance payment");
      }
    },
  );

  // Reminder window only. Open to anyone who can record an advance, so a
  // salesman can change the reminder days without being able to edit the
  // amount or status.
  app.patch(
    "/api/advance-payments/:id/reminder",
    requireAuth,
    requirePermission("advancePayments", "create"),
    async (req, res) => {
      try {
        const data = updateAdvanceReminderSchema.parse(req.body);
        const user = sessionUser(req);

        const advance = await AdvancePayment.findById(req.params.id);
        if (!advance)
          return res.status(404).json({ error: "Advance payment not found" });

        if (advance.status !== "pending") {
          return res.status(400).json({
            error: `This advance is ${advance.status}; its reminder can no longer be changed`,
          });
        }

        const previousDays = advance.reminderDays;
        if (data.reminderDays !== undefined)
          advance.reminderDays = data.reminderDays;
        if (data.reminderEnabled !== undefined)
          advance.reminderEnabled = data.reminderEnabled;
        // Re-arm so the new date fires even if the old one already did.
        advance.reminderSentAt = undefined;

        await advance.save();

        await logActivity({
          userId: user.userId,
          userName: user.userName,
          userRole: user.userRole,
          action: "update",
          resource: "advance_payment",
          resourceId: advance._id.toString(),
          description: `Changed advance reminder for ${advance.customerName} from ${previousDays} to ${advance.reminderDays} days`,
          details: data,
          ipAddress: req.ip,
        });

        res.json(advance);
      } catch (error) {
        handleRouteError(res, error, "Failed to update reminder");
      }
    },
  );

  app.delete(
    "/api/advance-payments/:id",
    requireAuth,
    requirePermission("advancePayments", "delete"),
    async (req, res) => {
      try {
        const user = sessionUser(req);
        const advance = await AdvancePayment.findById(req.params.id);
        if (!advance)
          return res.status(404).json({ error: "Advance payment not found" });

        if (advance.status === "adjusted") {
          return res.status(400).json({
            error:
              "This advance has been adjusted against an invoice and cannot be deleted. Cancel it instead.",
          });
        }

        await AdvancePayment.findByIdAndDelete(req.params.id);

        await logActivity({
          userId: user.userId,
          userName: user.userName,
          userRole: user.userRole,
          action: "delete",
          resource: "advance_payment",
          resourceId: req.params.id,
          description: `Deleted advance of ₹${advance.amount} from ${advance.customerName}`,
          ipAddress: req.ip,
        });

        res.json({ success: true });
      } catch (error) {
        handleRouteError(res, error, "Failed to delete advance payment");
      }
    },
  );

  // Pending advances for a customer, used when billing them.
  app.get(
    "/api/advance-payments/customer/:customerId/pending",
    requireAuth,
    requirePermission("advancePayments", "read"),
    async (req, res) => {
      try {
        const advances = await AdvancePayment.find({
          customerId: req.params.customerId,
          status: "pending",
        })
          .sort({ receivedDate: 1 })
          .lean();

        const totalAvailable = advances.reduce(
          (sum, a: any) => sum + (a.amount || 0),
          0,
        );
        res.json({
          advances,
          totalAvailable: Math.round(totalAvailable * 100) / 100,
        });
      } catch (error) {
        handleRouteError(res, error, "Failed to fetch pending advances");
      }
    },
  );
}
