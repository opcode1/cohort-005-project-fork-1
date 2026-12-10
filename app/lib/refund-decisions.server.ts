import { and, eq, isNotNull, isNull } from "drizzle-orm";
import {
  coupons,
  courses,
  enrollments,
  refunds,
  RefundStatus,
} from "~/db/schema";
import type { Db, Queryable, Tx } from "~/db/types";
import {
  refundApproved,
  refundApprovedToInstructor,
  refundDeclined,
} from "~/lib/notify.server";
import { enqueue } from "~/lib/outbox.server";
import { getUser } from "~/lib/users.server";
import type { Failure } from "~/lib/refund-eligibility.server";
import {
  getPurchase,
  getSeats,
  isClaimed,
  kindOf,
  type Purchase,
} from "~/lib/refund-purchases.server";

// ─── Deciding a Refund Request ───

export type DecisionResult = { ok: true } | Failure;

function findOpenRefundRequest(
  tx: Queryable,
  refundRequestId: number
): { ok: true; purchase: Purchase } | Failure {
  const refundRequest = tx
    .select()
    .from(refunds)
    .where(eq(refunds.id, refundRequestId))
    .get();

  if (!refundRequest) {
    return { ok: false, status: 404, error: "Refund request not found." };
  }

  // The first decision wins. A second Platform Admin deciding the same
  // request lands here and is told what already happened.
  if (refundRequest.status !== RefundStatus.Open) {
    return {
      ok: false,
      status: 409,
      error: `This refund request was already ${refundRequest.status}.`,
    };
  }

  const purchase = getPurchase(tx, refundRequest.purchaseId);
  if (!purchase) {
    return { ok: false, status: 404, error: "Purchase not found." };
  }

  return { ok: true, purchase };
}

/**
 * Approves an Open Refund Request and ends what its Purchase granted.
 *
 * - An Individual Purchase: the buyer loses their Enrollment, unless
 *   they also hold a Claimed Seat for the course (docs/adr/0004). Their progress stays
 *   (docs/adr/0001).
 * - A Team Licence: its Unclaimed Seats can never be claimed. Refused if any
 *   Seat has been claimed (docs/adr/0003).
 *
 * In the same transaction, saves the Notifications to the buyer (feed, push
 * and email) and to the course's Instructor (feed) for the outbox to send.
 */
export function approveRefundRequest(
  db: Db,
  refundRequestId: number,
  platformAdminId: number,
  note: string | null,
  now: Date
): DecisionResult {
  return db.transaction((tx): DecisionResult => {
    const found = findOpenRefundRequest(tx, refundRequestId);
    if (!found.ok) return found;

    const { purchase } = found;
    const seats = getSeats(tx, purchase.id);

    if (kindOf(seats) === "team_licence") {
      if (seats.some(isClaimed)) {
        return {
          ok: false,
          status: 409,
          error:
            "A Seat on this Team Licence has been claimed, so this refund request can only be declined.",
        };
      }

      tx.update(coupons)
        .set({ refundedAt: now.toISOString() })
        .where(
          and(eq(coupons.purchaseId, purchase.id), isNull(coupons.redeemedAt))
        )
        .run();
    } else {
      const claimedSeat = tx
        .select({ id: coupons.id })
        .from(coupons)
        .where(
          and(
            eq(coupons.redeemedByUserId, purchase.userId),
            eq(coupons.courseId, purchase.courseId),
            isNotNull(coupons.redeemedAt)
          )
        )
        .get();

      if (!claimedSeat) {
        tx.delete(enrollments)
          .where(
            and(
              eq(enrollments.userId, purchase.userId),
              eq(enrollments.courseId, purchase.courseId)
            )
          )
          .run();
      }
    }

    tx.update(refunds)
      .set({
        status: RefundStatus.Approved,
        amountRefunded: purchase.amountPaid,
        decisionNote: note,
        resolvedAt: now.toISOString(),
        resolvedByUserId: platformAdminId,
      })
      .where(eq(refunds.id, refundRequestId))
      .run();

    const notices = decisionNotices(tx, refundRequestId, purchase, note);
    enqueue(
      tx,
      notices
        ? [
            ...refundApproved(notices.decision, notices.buyer, platformAdminId),
            ...refundApprovedToInstructor(
              notices.decision,
              notices.buyer,
              notices.instructor,
              platformAdminId
            ),
          ]
        : [],
      now
    );

    return { ok: true };
  });
}

/**
 * Declines an Open Refund Request. Nothing the Purchase granted is lost, and
 * the buyer may raise a new Refund Request. The note is required: it is how
 * the buyer learns whether another request is worth raising. In the same
 * transaction, saves the Notification to the buyer (feed, push and email).
 */
export function declineRefundRequest(
  db: Db,
  refundRequestId: number,
  platformAdminId: number,
  note: string,
  now: Date
): DecisionResult {
  const trimmedNote = note.trim();

  if (trimmedNote.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "Write the buyer a note saying why it was declined.",
    };
  }

  return db.transaction((tx): DecisionResult => {
    const found = findOpenRefundRequest(tx, refundRequestId);
    if (!found.ok) return found;

    tx.update(refunds)
      .set({
        status: RefundStatus.Declined,
        decisionNote: trimmedNote,
        resolvedAt: now.toISOString(),
        resolvedByUserId: platformAdminId,
      })
      .where(eq(refunds.id, refundRequestId))
      .run();

    const notices = decisionNotices(
      tx,
      refundRequestId,
      found.purchase,
      trimmedNote
    );
    enqueue(
      tx,
      notices
        ? refundDeclined(notices.decision, notices.buyer, platformAdminId)
        : [],
      now
    );

    return { ok: true };
  });
}

/**
 * What the Notifications about a decision need: the decision, the buyer and
 * the course's Instructor, read in the deciding transaction.
 */
function decisionNotices(
  tx: Tx,
  refundRequestId: number,
  purchase: Purchase,
  note: string | null
) {
  const buyer = getUser(tx, purchase.userId);
  const course = tx
    .select()
    .from(courses)
    .where(eq(courses.id, purchase.courseId))
    .get();
  const instructor = course && getUser(tx, course.instructorId);

  // Foreign keys keep these present; nothing is sent if one were not.
  if (!buyer || !course || !instructor) return null;

  return {
    buyer,
    instructor,
    decision: {
      id: refundRequestId,
      courseId: course.id,
      courseTitle: course.title,
      amountPaid: purchase.amountPaid,
      purchaseKind: kindOf(getSeats(tx, purchase.id)),
      note,
    },
  };
}
