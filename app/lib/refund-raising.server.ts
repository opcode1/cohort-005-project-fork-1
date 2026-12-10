import { asc, eq } from "drizzle-orm";
import { courses, refunds, users, RefundStatus, UserRole } from "~/db/schema";
import type { Db, Queryable } from "~/db/types";
import { refundRequestedConfirmation } from "~/lib/confirmations.server";
import { refundRaised } from "~/lib/notify.server";
import { enqueue } from "~/lib/outbox.server";
import { getUser } from "~/lib/users.server";
import {
  checkRefundRequest,
  type Failure,
} from "~/lib/refund-eligibility.server";
import {
  getSeats,
  kindOf,
  type PurchaseKind,
} from "~/lib/refund-purchases.server";

// ─── Raising a Refund Request ───

export type RaiseResult =
  | { ok: true; refundRequestId: number; kind: PurchaseKind }
  | Failure;

/**
 * Raises a Refund Request and, in the same transaction, saves the Refund
 * requested Confirmation to the buyer and a Notification to every other
 * Platform Admin for the outbox to send.
 */
export function raiseRefundRequest(
  db: Db,
  purchaseId: number,
  buyerId: number,
  reason: string,
  now: Date
): RaiseResult {
  return db.transaction((tx): RaiseResult => {
    const check = checkRefundRequest(tx, purchaseId, buyerId, now);
    if (!check.ok) return check;

    const { purchase } = check;
    const buyer = getUser(tx, buyerId);
    const course = tx
      .select()
      .from(courses)
      .where(eq(courses.id, purchase.courseId))
      .get();

    if (!buyer || !course) {
      return { ok: false, status: 404, error: "Purchase not found." };
    }

    const refundRequest = tx
      .insert(refunds)
      .values({
        purchaseId: purchase.id,
        status: RefundStatus.Open,
        reason,
        requestedAt: now.toISOString(),
      })
      .returning()
      .get();

    enqueue(
      tx,
      [
        refundRequestedConfirmation(buyer, course, purchase.amountPaid),
        ...refundRaised(
          {
            id: refundRequest.id,
            courseTitle: course.title,
            amountPaid: purchase.amountPaid,
          },
          buyer,
          getPlatformAdmins(tx)
        ),
      ],
      now
    );

    return {
      ok: true,
      refundRequestId: refundRequest.id,
      kind: kindOf(getSeats(tx, purchase.id)),
    };
  });
}

function getPlatformAdmins(db: Queryable) {
  return db
    .select()
    .from(users)
    .where(eq(users.role, UserRole.Admin))
    .orderBy(asc(users.id))
    .all();
}
