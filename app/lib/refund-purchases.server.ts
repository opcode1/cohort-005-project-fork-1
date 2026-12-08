import { and, eq } from "drizzle-orm";
import { coupons, purchases, refunds, RefundStatus } from "~/db/schema";
import type { Queryable } from "~/db/types";

export type Purchase = typeof purchases.$inferSelect;
type Seat = typeof coupons.$inferSelect;

// ─── Purchases and Seats ───

export function getPurchase(db: Queryable, purchaseId: number) {
  return db.select().from(purchases).where(eq(purchases.id, purchaseId)).get();
}

export function getSeats(db: Queryable, purchaseId: number): Seat[] {
  return db
    .select()
    .from(coupons)
    .where(eq(coupons.purchaseId, purchaseId))
    .all();
}

export function isClaimed(seat: Seat) {
  return seat.redeemedAt !== null;
}

// There is no column saying which kind a Purchase is: a Team Licence is the
// Purchase that granted Seats, and every Team Licence grants at least one.
export type PurchaseKind = "individual_purchase" | "team_licence";

export function kindOf(seats: Seat[]): PurchaseKind {
  return seats.length > 0 ? "team_licence" : "individual_purchase";
}

export function getRefundRequestWithStatus(
  db: Queryable,
  purchaseId: number,
  status: RefundStatus
) {
  return db
    .select()
    .from(refunds)
    .where(and(eq(refunds.purchaseId, purchaseId), eq(refunds.status, status)))
    .get();
}

export type SeatAvailability = "available" | "claimed" | "on_hold" | "refunded";

/**
 * Whether a Seat can be claimed right now. A Team Licence's Unclaimed Seats are
 * on hold while it has an Open Refund Request, and can never be claimed once
 * that request is approved.
 */
export function getSeatAvailability(
  db: Queryable,
  seat: Seat
): SeatAvailability {
  if (isClaimed(seat)) return "claimed";
  if (seat.refundedAt !== null) return "refunded";
  if (getRefundRequestWithStatus(db, seat.purchaseId, RefundStatus.Open)) {
    return "on_hold";
  }
  return "available";
}
