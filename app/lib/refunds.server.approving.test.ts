import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "~/db/schema";
import { LessonProgressStatus, RefundStatus } from "~/db/schema";
import {
  approveRefundRequest,
  declineRefundRequest,
  getSeatAvailability,
} from "./refunds.server";
import {
  NOW,
  addLearner,
  base,
  buyForSelf,
  buySeats,
  claimSeat,
  daysBefore,
  db,
  getSeat,
  isEnrolled,
  lessonIds,
  outboxRows,
  platformAdmin,
  raise,
  triggers,
  setUpRefundsTest,
} from "./refunds.server.test-helpers";

beforeEach(setUpRefundsTest);

describe("approving a Refund Request", () => {
  it("removes the buyer's Enrollment but keeps their progress", () => {
    const purchase = buyForSelf(base.user.id);
    db.insert(schema.lessonProgress)
      .values({
        userId: base.user.id,
        lessonId: lessonIds[0],
        status: LessonProgressStatus.Completed,
      })
      .run();
    const id = raise(purchase.id, base.user.id);

    const result = approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(result.ok).toBe(true);
    expect(isEnrolled(base.user.id)).toBe(false);
    expect(
      db
        .select()
        .from(schema.lessonProgress)
        .where(eq(schema.lessonProgress.userId, base.user.id))
        .all()
    ).toHaveLength(1);

    const refundRequest = db
      .select()
      .from(schema.refunds)
      .where(eq(schema.refunds.id, id))
      .get();
    expect(refundRequest).toMatchObject({
      status: RefundStatus.Approved,
      amountRefunded: 7900,
      resolvedByUserId: platformAdmin.id,
    });
  });

  it("keeps the buyer's Enrollment if they also hold a Claimed Seat for the course", () => {
    const priya = addLearner("Priya");
    const { seats } = buySeats(priya.id, 2);
    // Liam claims a Seat first, so his Enrollment came from it.
    claimSeat(seats[0].id, base.user.id);
    const purchase = db
      .insert(schema.purchases)
      .values({
        userId: base.user.id,
        courseId: base.course.id,
        amountPaid: 7900,
        createdAt: daysBefore(2),
      })
      .returning()
      .get();
    const id = raise(purchase.id, base.user.id);

    approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(isEnrolled(base.user.id)).toBe(true);
  });

  it("makes a Team Licence's Unclaimed Seats unclaimable", () => {
    const priya = addLearner("Priya");
    const { purchase, seats } = buySeats(priya.id, 2);
    const id = raise(purchase.id, priya.id);

    const result = approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(result.ok).toBe(true);
    for (const seat of seats) {
      expect(getSeatAvailability(db, getSeat(seat.id))).toBe("refunded");
    }
  });

  it("refuses a Team Licence whose Seat was claimed after the request", () => {
    const priya = addLearner("Priya");
    const { purchase, seats } = buySeats(priya.id, 2);
    const id = raise(purchase.id, priya.id);
    // Seats are on hold while Open, but older data can still hold a claim.
    claimSeat(seats[0].id, addLearner("Ben").id);

    expect(
      approveRefundRequest(db, id, platformAdmin.id, null, NOW)
    ).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(getSeatAvailability(db, getSeat(seats[1].id))).toBe("on_hold");
  });

  it("lets the first decision win", () => {
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);
    approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(
      declineRefundRequest(db, id, platformAdmin.id, "Too late.", NOW)
    ).toMatchObject({
      ok: false,
      status: 409,
      error: "This refund request was already approved.",
    });
  });

  it("notifies the buyer and the course's Instructor, and saves no email", () => {
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);
    const before = outboxRows().length;

    const result = approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(result).toEqual({ ok: true });
    expect(
      outboxRows()
        .slice(before)
        .map(({ kind }) => kind)
    ).toEqual(["suprsend_user_update", "suprsend_trigger", "suprsend_trigger"]);
    expect(outboxRows()[before].payload).toEqual({
      distinct_id: String(base.user.id),
      addEmail: "test@example.com",
    });
    expect(triggers().slice(-2)).toEqual([
      {
        idempotencyKey: `refund-approved:refund-request:${id}:user:${base.user.id}`,
        payload: {
          workflow: "refund-approved",
          recipient: {
            distinct_id: String(base.user.id),
            name: "Test User",
          },
          data: { course_title: "Test Course", amount: "$79.00", note: "" },
          link: "/settings",
        },
      },
      {
        idempotencyKey: `refund-approved-instructor:refund-request:${id}:user:${base.instructor.id}`,
        payload: {
          workflow: "refund-approved-instructor",
          recipient: {
            distinct_id: String(base.instructor.id),
            name: "Test Instructor",
          },
          data: {
            course_title: "Test Course",
            buyer_name: "Test User",
            amount: "$79.00",
          },
          link: `/instructor/${base.course.id}`,
        },
      },
    ]);
  });

  it("links a Team Admin buyer to the team page, with the Platform Admin's note", () => {
    const priya = addLearner("Priya");
    const { purchase } = buySeats(priya.id, 2);
    const id = raise(purchase.id, priya.id);

    approveRefundRequest(
      db,
      id,
      platformAdmin.id,
      "Sorry it didn't work out.",
      NOW
    );

    expect(triggers().at(-2)?.payload).toMatchObject({
      workflow: "refund-approved",
      recipient: { distinct_id: String(priya.id) },
      data: { amount: "$158.00", note: "Sorry it didn't work out." },
      link: "/team",
    });
  });

  it("does not notify an Instructor who approved it themselves", () => {
    db.update(schema.courses)
      .set({ instructorId: platformAdmin.id })
      .where(eq(schema.courses.id, base.course.id))
      .run();
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);

    approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(triggers().map((row) => row.idempotencyKey)).not.toContainEqual(
      expect.stringMatching(/^refund-approved-instructor:/)
    );
  });

  it("does not notify a buyer who approved their own Refund Request", () => {
    const purchase = buyForSelf(platformAdmin.id);
    const id = raise(purchase.id, platformAdmin.id);
    const before = triggers().length;

    approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(
      triggers()
        .slice(before)
        .map((row) => row.idempotencyKey)
    ).toEqual([
      `refund-approved-instructor:refund-request:${id}:user:${base.instructor.id}`,
    ]);
  });

  it("writes no rows when the approval is refused", () => {
    const priya = addLearner("Priya");
    const { purchase, seats } = buySeats(priya.id, 2);
    const id = raise(purchase.id, priya.id);
    claimSeat(seats[0].id, addLearner("Ben").id);
    const before = outboxRows().length;

    expect(
      approveRefundRequest(db, id, platformAdmin.id, null, NOW)
    ).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(
      approveRefundRequest(db, 9999, platformAdmin.id, null, NOW)
    ).toMatchObject({
      ok: false,
      status: 404,
    });
    expect(outboxRows()).toHaveLength(before);
  });
});
