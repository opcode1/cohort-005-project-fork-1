import { describe, it, expect, beforeEach } from "vitest";
import {
  approveRefundRequest,
  checkRefundRequest,
  declineRefundRequest,
  getSeatAvailability,
} from "./refunds.server";
import {
  NOW,
  addLearner,
  base,
  buyForSelf,
  buySeats,
  db,
  getSeat,
  isEnrolled,
  outboxRows,
  platformAdmin,
  raise,
  triggers,
  setUpRefundsTest,
} from "./refunds.server.test-helpers";

beforeEach(setUpRefundsTest);

describe("declining a Refund Request", () => {
  it("needs a note", () => {
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);

    expect(
      declineRefundRequest(db, id, platformAdmin.id, "  ", NOW)
    ).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it("keeps the buyer's Enrollment and lets them raise a new Refund Request", () => {
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);

    const result = declineRefundRequest(
      db,
      id,
      platformAdmin.id,
      "You finished the course.",
      NOW
    );

    expect(result).toEqual({ ok: true });
    expect(isEnrolled(base.user.id)).toBe(true);
    expect(checkRefundRequest(db, purchase.id, base.user.id, NOW).ok).toBe(
      true
    );
  });

  it("notifies the buyer with the Platform Admin's note, and saves no email", () => {
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);
    const before = outboxRows().length;

    declineRefundRequest(
      db,
      id,
      platformAdmin.id,
      "  You finished the course. ",
      NOW
    );

    expect(
      outboxRows()
        .slice(before)
        .map(({ kind }) => kind)
    ).toEqual(["suprsend_user_update", "suprsend_trigger"]);
    expect(outboxRows()[before].payload).toEqual({
      distinct_id: String(base.user.id),
      addEmail: "test@example.com",
    });
    expect(triggers().at(-1)).toEqual({
      idempotencyKey: `refund-declined:refund-request:${id}:user:${base.user.id}`,
      payload: {
        workflow: "refund-declined",
        recipient: {
          distinct_id: String(base.user.id),
          name: "Test User",
        },
        data: {
          course_title: "Test Course",
          amount: "$79.00",
          note: "You finished the course.",
        },
        link: "/settings",
      },
    });
  });

  it("does not notify a buyer who declined their own Refund Request", () => {
    const purchase = buyForSelf(platformAdmin.id);
    const id = raise(purchase.id, platformAdmin.id);
    const before = outboxRows().length;

    declineRefundRequest(db, id, platformAdmin.id, "Changed my mind.", NOW);

    expect(outboxRows()).toHaveLength(before);
  });

  it("writes no rows when the decline is refused", () => {
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);
    const before = outboxRows().length;

    expect(
      declineRefundRequest(db, id, platformAdmin.id, "  ", NOW)
    ).toMatchObject({
      ok: false,
      status: 400,
    });
    expect(
      declineRefundRequest(db, 9999, platformAdmin.id, "No.", NOW)
    ).toMatchObject({
      ok: false,
      status: 404,
    });
    approveRefundRequest(db, id, platformAdmin.id, null, NOW);
    const afterApproval = outboxRows().length;
    expect(afterApproval).toBe(before + 3);

    expect(
      declineRefundRequest(db, id, platformAdmin.id, "No.", NOW)
    ).toMatchObject({
      ok: false,
      status: 409,
    });
    expect(outboxRows()).toHaveLength(afterApproval);
  });

  it("frees a Team Licence's Seats again", () => {
    const priya = addLearner("Priya");
    const { purchase, seats } = buySeats(priya.id, 1);
    const id = raise(purchase.id, priya.id);
    expect(getSeatAvailability(db, getSeat(seats[0].id))).toBe("on_hold");

    declineRefundRequest(db, id, platformAdmin.id, "Seats are in use.", NOW);

    expect(getSeatAvailability(db, getSeat(seats[0].id))).toBe("available");
  });
});
