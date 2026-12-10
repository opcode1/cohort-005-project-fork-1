import { describe, it, expect, beforeEach } from "vitest";
import * as schema from "~/db/schema";
import { LessonProgressStatus } from "~/db/schema";
import { checkRefundRequest, raiseRefundRequest } from "./refunds.server";
import {
  NOW,
  addLearner,
  addPlatformAdmin,
  base,
  buyForSelf,
  buySeats,
  claimSeat,
  db,
  emails,
  lessonIds,
  outboxRows,
  platformAdmin,
  raise,
  triggers,
  setUpRefundsTest,
} from "./refunds.server.test-helpers";

beforeEach(setUpRefundsTest);

describe("raising a Refund Request", () => {
  it("lets the buyer raise one on an Individual Purchase inside the window", () => {
    const purchase = buyForSelf(base.user.id);

    const result = raiseRefundRequest(
      db,
      purchase.id,
      base.user.id,
      "Nope.",
      NOW
    );

    expect(result).toMatchObject({ ok: true, kind: "individual_purchase" });
  });

  it("saves a Refund requested email to the buyer, due at once", () => {
    const purchase = buyForSelf(base.user.id);

    const result = raiseRefundRequest(
      db,
      purchase.id,
      base.user.id,
      "Nope.",
      NOW
    );

    expect(result).not.toHaveProperty("email");
    expect(emails()).toEqual([
      {
        kind: "email",
        status: "pending",
        createdAt: NOW.toISOString(),
        nextAttemptAt: NOW.toISOString(),
        payload: {
          to: "test@example.com",
          subject: "Refund requested — Test Course",
          body: expect.stringContaining(
            "The refund is for $79.00, the amount you paid."
          ),
        },
      },
    ]);
  });

  it("notifies every Platform Admin, on feed and push, with a link to the Refunds page", () => {
    const sam = addPlatformAdmin("Sam");
    const purchase = buyForSelf(base.user.id);

    const id = raise(purchase.id, base.user.id);

    expect(triggers()).toEqual(
      [platformAdmin, sam].map((admin) => ({
        idempotencyKey: `refund-raised:refund-request:${id}:user:${admin.id}`,
        payload: {
          workflow: "refund-raised",
          recipient: {
            distinct_id: String(admin.id),
            name: admin.name,
          },
          data: {
            course_title: "Test Course",
            buyer_name: "Test User",
            amount: "$79.00",
          },
          link: "/admin/refunds",
        },
      }))
    );
  });

  it("does not notify a Platform Admin who raised the Refund Request", () => {
    const sam = addPlatformAdmin("Sam");
    const purchase = buyForSelf(platformAdmin.id);

    const id = raise(purchase.id, platformAdmin.id);

    expect(triggers().map((row) => row.idempotencyKey)).toEqual([
      `refund-raised:refund-request:${id}:user:${sam.id}`,
    ]);
  });

  it("writes no rows when the Refund Request is refused", () => {
    const purchase = buyForSelf(base.user.id);
    raise(purchase.id, base.user.id);
    const before = outboxRows().length;

    const result = raiseRefundRequest(
      db,
      purchase.id,
      base.user.id,
      "Again.",
      NOW
    );

    expect(result).toMatchObject({ ok: false, status: 409 });
    expect(outboxRows()).toHaveLength(before);
  });

  it("refuses anyone but the buyer", () => {
    const purchase = buyForSelf(base.user.id);
    const someoneElse = addLearner("Ben");

    expect(
      checkRefundRequest(db, purchase.id, someoneElse.id, NOW)
    ).toMatchObject({ ok: false, status: 404 });
  });

  it("allows only one Open Refund Request per Purchase", () => {
    const purchase = buyForSelf(base.user.id);
    raise(purchase.id, base.user.id);

    expect(
      checkRefundRequest(db, purchase.id, base.user.id, NOW)
    ).toMatchObject({ ok: false, status: 409 });
  });

  it("keeps the fourteenth day open and closes the fifteenth", () => {
    const onDay14 = buyForSelf(base.user.id, 14);
    const onDay15 = buyForSelf(addLearner("Ben").id, 15);

    expect(checkRefundRequest(db, onDay14.id, onDay14.userId, NOW).ok).toBe(
      true
    );
    expect(
      checkRefundRequest(db, onDay15.id, onDay15.userId, NOW)
    ).toMatchObject({ ok: false, error: "The 14-day window has closed." });
  });

  it("refuses a buyer who has completed half the lessons", () => {
    const purchase = buyForSelf(base.user.id);
    db.insert(schema.lessonProgress)
      .values(
        lessonIds.slice(0, 2).map((lessonId) => ({
          userId: base.user.id,
          lessonId,
          status: LessonProgressStatus.Completed,
        }))
      )
      .run();

    expect(
      checkRefundRequest(db, purchase.id, base.user.id, NOW)
    ).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses a buyer who has watched two hours", () => {
    const purchase = buyForSelf(base.user.id);
    db.insert(schema.videoWatchEvents)
      .values([
        {
          userId: base.user.id,
          lessonId: lessonIds[0],
          eventType: "progress",
          positionSeconds: 3600,
        },
        {
          userId: base.user.id,
          lessonId: lessonIds[1],
          eventType: "progress",
          positionSeconds: 3600,
        },
      ])
      .run();

    expect(
      checkRefundRequest(db, purchase.id, base.user.id, NOW)
    ).toMatchObject({ ok: false, status: 403 });
  });

  it("refuses a Team Licence with a Claimed Seat", () => {
    const teamAdmin = addLearner("Priya");
    const { purchase, seats } = buySeats(teamAdmin.id, 3);
    claimSeat(seats[0].id, addLearner("Ben").id);

    expect(
      checkRefundRequest(db, purchase.id, teamAdmin.id, NOW)
    ).toMatchObject({
      ok: false,
      status: 403,
    });
  });
});
