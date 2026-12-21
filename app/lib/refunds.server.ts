// ─── Refunds ───
// Everything about Refund Requests: whether a Purchase may be refunded, raising
// a Refund Request, and a Platform Admin deciding one. See GLOSSARY.md for the
// language and docs/adr/0001–0004 for why it works the way it does.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).

// This file is the Refunds entry point in all but location: it predates
// app/modules. Moving it there as an index.server.ts lifts this exemption.
/* oxlint-disable exports/no-re-export */

export {
  getSeatAvailability,
  type PurchaseKind,
  type SeatAvailability,
} from "~/lib/refund-purchases.server";
export {
  calendarDay,
  checkRefundRequest,
  getRefundOffer,
  lastDayOfWindow,
  type Failure,
  type RefundFigures,
  type RefundOffer,
} from "~/lib/refund-eligibility.server";
export {
  raiseRefundRequest,
  type RaiseResult,
} from "~/lib/refund-raising.server";
export {
  listRefundRequestsForBuyer,
  listRefundRequestsForReview,
  listTeamLicences,
  type RefundRequestForReview,
} from "~/lib/refund-listing.server";
export {
  approveRefundRequest,
  declineRefundRequest,
  type DecisionResult,
} from "~/lib/refund-decisions.server";
