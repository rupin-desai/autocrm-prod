import { Notification } from "../models/Notification";

export type NotificationType =
  | "low_stock"
  | "new_order"
  | "payment_due"
  | "info";

interface CreateNotificationParams {
  message: string;
  type: NotificationType;
  targetRole?: string;
  relatedId?: string;
  link?: string;
}

export async function createNotification(params: CreateNotificationParams) {
  try {
    const notification = await Notification.create({
      message: params.message,
      type: params.type,
      read: false,
      targetRole: params.targetRole,
      relatedId: params.relatedId,
      link: params.link,
    });
    return notification;
  } catch (error) {
    console.error("Failed to create notification:", error);
    return null;
  }
}

export async function checkAndNotifyLowStock(product: any) {
  if (product.stockQty <= product.minStockLevel) {
    const productName =
      product.productName || product.name || "Unknown Product";
    await createNotification({
      message: `Low stock alert: ${productName} (${product.stockQty} units remaining)`,
      type: "low_stock",
      targetRole: "Inventory Manager",
      relatedId: product._id,
    });
  }
}

export async function notifyNewOrder(order: any, customerName: string) {
  await createNotification({
    message: `New order received from ${customerName} - Order #${order.invoiceNumber || order._id}`,
    type: "new_order",
    targetRole: "Sales Executive",
    relatedId: order._id,
  });
}

export async function notifyPaymentOverdue(
  order: any,
  customerName: string,
  daysOverdue: number,
) {
  await createNotification({
    message: `Payment overdue: Order #${order.invoiceNumber || order._id} - ${customerName} (${daysOverdue} days overdue)`,
    type: "payment_due",
    targetRole: "Admin",
    relatedId: order._id,
  });
}

export async function notifyPaymentDue(order: any, customerName: string) {
  await createNotification({
    message: `Payment due: Order #${order.invoiceNumber || order._id} - ${customerName}`,
    type: "payment_due",
    targetRole: "Sales Executive",
    relatedId: order._id,
  });
}

export async function notifyServiceVisitStatus(
  visit: any,
  customerName: string,
  newStatus: string,
) {
  // Each phase tells the next person in the workflow.
  const steps: Record<string, [string, string]> = {
    inquired: ["Service Staff", `New service inquiry from ${customerName}`],
    charges: ["Cashier", `${visit.vehicleReg} (${customerName}): scan the products and add the labour charges`],
    ready: ["Sales Executive", `${visit.vehicleReg} (${customerName}): scanned and priced, check the amount and send to labour`],
    working: ["Service Staff", `New job for you: ${visit.vehicleReg} (${customerName})`],
    waiting: ["Service Staff", `Service waiting for parts - ${customerName}`],
    completed: ["Cashier", `${visit.vehicleReg} (${customerName}): work complete, ready for billing`],
  };
  const [targetRole, message] = steps[newStatus] || [
    "Service Staff",
    `Service status updated for ${customerName}: ${newStatus}`,
  ];

  await createNotification({
    message,
    type: "info",
    targetRole,
    relatedId: visit._id,
    link: "/visits",
  });
}

export async function notifyInventoryAdjustment(product: any, adjustment: any) {
  if (adjustment.type === "OUT" && product.stockQty <= product.minStockLevel) {
    await checkAndNotifyLowStock(product);
  }
}
