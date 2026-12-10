import { describe, it, expect, beforeEach } from "vitest";
import { approveRefundRequest, getRefundOffer } from "./refunds.server";
import {
  NOW,
  base,
  buyForSelf,
  buySeats,
  db,
  platformAdmin,
  raise,
  setUpRefundsTest,
} from "./refunds.server.test-helpers";

beforeEach(setUpRefundsTest);

describe("the refund offer on the course page", () => {
  it("offers the newest Individual Purchase, not a newer Team Licence", () => {
    const individual = buyForSelf(base.user.id, 3);
    buySeats(base.user.id, 5, 1);

    expect(getRefundOffer(db, base.user.id, base.course.id, NOW)).toMatchObject(
      {
        purchaseId: individual.id,
        amount: 7900,
      }
    );
  });

  it("offers nothing once the purchase has been refunded", () => {
    const purchase = buyForSelf(base.user.id);
    const id = raise(purchase.id, base.user.id);
    approveRefundRequest(db, id, platformAdmin.id, null, NOW);

    expect(getRefundOffer(db, base.user.id, base.course.id, NOW)).toBeNull();
  });
});
