import * as schema from "../../app/db/schema";
import {
  LessonProgressStatus,
  RefundStatus,
  OutboxStatus,
} from "../../app/db/schema";
import { refundRequestedConfirmation } from "../../app/lib/confirmations.server";
import type { Person } from "../../app/lib/person";
import { db } from "./db";
import { daysAgo } from "./helpers";
import type { seedTeamPurchases } from "./team-purchases";
import type { Course, User } from "./types";

export function seedRefunds({
  studentByEmail,
  course1,
  course1LessonIds,
  course3,
  novakLicence,
}: {
  studentByEmail: (email: string) => User;
  course1: Course;
  course1LessonIds: number[];
  course3: Course;
  novakLicence: ReturnType<typeof seedTeamPurchases>["novakLicence"];
}) {
  // ─── Liam's Refund Request ───
  // One learner with an Open Refund Request. The dates count back from
  // today, so the fourteen-day refund window is still open whenever you seed.

  const liam = studentByEmail("liam@example.com");
  const [liamPurchase] = db
    .insert(schema.purchases)
    .values({
      userId: liam.id,
      courseId: course1.id,
      amountPaid: 7900,
      country: null,
      createdAt: daysAgo(9),
    })
    .returning()
    .all();
  db.insert(schema.enrollments)
    .values({
      userId: liam.id,
      courseId: course1.id,
      enrolledAt: daysAgo(9),
    })
    .run();
  db.insert(schema.lessonProgress)
    .values([
      ...course1LessonIds.slice(0, 3).map((lessonId, i) => ({
        userId: liam.id,
        lessonId,
        status: LessonProgressStatus.Completed,
        completedAt: daysAgo(8 - i),
      })),
      {
        userId: liam.id,
        lessonId: course1LessonIds[3],
        status: LessonProgressStatus.InProgress,
        completedAt: null,
      },
    ])
    .run();
  db.insert(schema.courseRatings)
    .values({
      userId: liam.id,
      courseId: course1.id,
      rating: 4,
      createdAt: daysAgo(6),
      updatedAt: daysAgo(6),
    })
    .run();
  db.insert(schema.refunds)
    .values({
      purchaseId: liamPurchase.id,
      status: RefundStatus.Open,
      reason: "Bought the wrong one, I meant the advanced course.",
      requestedAt: daysAgo(4),
    })
    .run();

  console.log("Created Liam's Refund Request.");

  // ─── Marta's Refund Request ───
  // A Team Licence with no Claimed Seats, so a Platform Admin can approve it.
  // Its Seats are on hold while the request is open.

  db.insert(schema.refunds)
    .values({
      purchaseId: novakLicence.purchase.id,
      status: RefundStatus.Open,
      reason:
        "Our design team was reorganised and nobody needs these seats now.",
      requestedAt: daysAgo(1),
    })
    .run();

  console.log("Created Marta's Refund Request on her Team Licence.");

  // ─── Outbox ───
  // The Refund requested Confirmations the two Refund Requests above caused,
  // already sent, so the dispatcher has nothing to send on boot.

  function sentRefundRequestedEmail(
    buyer: Person,
    course: { title: string },
    amountPaid: number,
    requestedAt: string
  ) {
    return {
      ...refundRequestedConfirmation(buyer, course, amountPaid),
      status: OutboxStatus.Sent,
      attempts: 1,
      createdAt: requestedAt,
      nextAttemptAt: requestedAt,
      retryWindowStartedAt: requestedAt,
      sentAt: requestedAt,
    };
  }

  db.insert(schema.outbox)
    .values([
      sentRefundRequestedEmail(liam, course1, 7900, daysAgo(4)),
      sentRefundRequestedEmail(
        studentByEmail("marta.novak@student.dev"),
        course3,
        novakLicence.purchase.amountPaid,
        daysAgo(1)
      ),
    ])
    .run();

  console.log("Created the outbox's sent Refund requested emails.");
}
