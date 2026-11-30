// Refund windows are counted in local calendar days (see refunds.server.ts).
// Pinned so a day boundary falls in the same place on every machine.
process.env.TZ = "UTC";

import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import * as schema from "~/db/schema";
import { CourseStatus, LessonProgressStatus, UserRole } from "~/db/schema";
import { markdown } from "~/lib/text";
import { createTestDb, seedBaseData, type TestDb } from "~/test/setup";
import {
  getInstructorAnalytics,
  type AnalyticsViewer,
} from "./instructor-analytics.server";

const NOW = new Date("2026-10-06T12:00:00.000Z");
const DAY = 86_400_000;

function daysAgo(days: number, from: Date = NOW) {
  return new Date(from.getTime() - days * DAY).toISOString();
}

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let instructor: AnalyticsViewer;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
  instructor = { userId: base.instructor.id, isAdmin: false };
});

function analytics(
  viewer: AnalyticsViewer,
  params: Record<string, string> = {},
  now: Date = NOW
) {
  return getInstructorAnalytics(db, viewer, new URLSearchParams(params), now);
}

// ─── Arrangement ───
// No module records Purchases, Ratings or Quiz Attempts yet, so these insert
// rows directly, as refunds.server.test.ts does.

function person(name: string, role: UserRole = UserRole.Student) {
  return db
    .insert(schema.users)
    .values({ name, email: `${name.toLowerCase()}@example.com`, role })
    .returning()
    .get();
}

function course(
  title: string,
  instructorId: number,
  status: CourseStatus = CourseStatus.Published
) {
  return db
    .insert(schema.courses)
    .values({
      title,
      slug: title.toLowerCase().replaceAll(" ", "-"),
      description: title,
      salesCopy: markdown(title),
      instructorId,
      categoryId: base.category.id,
      status,
    })
    .returning()
    .get();
}

function buy(
  buyerId: number,
  courseId: number,
  amountPaid: number,
  createdAt: string,
  country: string | null = null
) {
  return db
    .insert(schema.purchases)
    .values({ userId: buyerId, courseId, amountPaid, createdAt, country })
    .returning()
    .get();
}

function buySeats(
  buyerId: number,
  courseId: number,
  amountPaid: number,
  seats: number,
  createdAt: string
) {
  const team = db.insert(schema.teams).values({}).returning().get();
  const purchase = buy(buyerId, courseId, amountPaid, createdAt);
  return Array.from({ length: seats }, (_, i) =>
    db
      .insert(schema.coupons)
      .values({
        teamId: team.id,
        courseId,
        code: `SEAT-${purchase.id}-${i}`,
        purchaseId: purchase.id,
      })
      .returning()
      .get()
  );
}

function redeem(coupon: typeof schema.coupons.$inferSelect, userId: number) {
  db.update(schema.coupons)
    .set({ redeemedByUserId: userId, redeemedAt: daysAgo(1) })
    .where(eq(schema.coupons.id, coupon.id))
    .run();
}

function enrol(userId: number, courseId: number, enrolledAt = daysAgo(1)) {
  db.insert(schema.enrollments).values({ userId, courseId, enrolledAt }).run();
}

function rate(
  userId: number,
  courseId: number,
  rating: number,
  createdAt = daysAgo(1)
) {
  db.insert(schema.courseRatings)
    .values({ userId, courseId, rating, createdAt, updatedAt: createdAt })
    .run();
}

/** Modules in order, each a list of lesson titles. Returns lessons in order. */
function curriculum(courseId: number, shape: Record<string, string[]>) {
  return Object.entries(shape).flatMap(([title, lessonTitles], position) => {
    const module = db
      .insert(schema.modules)
      .values({ courseId, title, position })
      .returning()
      .get();
    return lessonTitles.map((lessonTitle, lessonPosition) =>
      db
        .insert(schema.lessons)
        .values({
          moduleId: module.id,
          title: lessonTitle,
          position: lessonPosition,
        })
        .returning()
        .get()
    );
  });
}

function reach(userId: number, lessonId: number, status: LessonProgressStatus) {
  db.insert(schema.lessonProgress).values({ userId, lessonId, status }).run();
}

function comment(
  userId: number,
  lessonId: number,
  options: { parentId?: number; createdAt?: string; deleted?: boolean } = {}
) {
  return db
    .insert(schema.comments)
    .values({
      userId,
      lessonId,
      parentId: options.parentId ?? null,
      body: markdown("?"),
      createdAt: options.createdAt ?? daysAgo(1),
      deletedAt: options.deleted ? daysAgo(0) : null,
    })
    .returning()
    .get();
}

function quiz(lessonId: number, title: string, passingScore: number) {
  return db
    .insert(schema.quizzes)
    .values({ lessonId, title, passingScore })
    .returning()
    .get();
}

function attempt(
  userId: number,
  quizId: number,
  score: number,
  passed: boolean,
  attemptedAt = daysAgo(1)
) {
  db.insert(schema.quizAttempts)
    .values({ userId, quizId, score, passed, attemptedAt })
    .run();
}

// ─── Who sees what ───

describe("whose figures are shown", () => {
  let olive: typeof schema.users.$inferSelect;
  let admin: AnalyticsViewer;

  beforeEach(() => {
    olive = person("Olive", UserRole.Instructor);
    const olivesCourse = course("Olive's Course", olive.id);
    admin = { userId: person("Ada", UserRole.Admin).id, isAdmin: true };

    buy(base.user.id, base.course.id, 5000, daysAgo(1));
    buy(base.user.id, olivesCourse.id, 9000, daysAgo(1));
  });

  it("pins an instructor to their own figures, whatever ?instructor= says", () => {
    const result = analytics(instructor, { instructor: String(olive.id) });

    expect(result.instructorId).toBe(base.instructor.id);
    expect(result.summary.grossCents).toBe(5000);
    expect(result.isAdmin).toBe(false);
    expect(result.instructors).toEqual([]);
  });

  it("shows an admin every instructor's figures when none is picked", () => {
    const result = analytics(admin);

    expect(result.instructorId).toBeNull();
    expect(result.summary.grossCents).toBe(14000);
  });

  it("lets an admin pick one instructor", () => {
    const result = analytics(admin, { instructor: String(olive.id) });

    expect(result.instructorId).toBe(olive.id);
    expect(result.summary.grossCents).toBe(9000);
  });

  it.each(["abc", "0", "-3", "1.5", ""])(
    "reads ?instructor=%s as platform-wide",
    (value) => {
      expect(analytics(admin, { instructor: value }).instructorId).toBeNull();
    }
  );

  it("offers the admin every course owner by name, admins included, and no one else", () => {
    person("Ian", UserRole.Instructor);
    course("Ada's Course", admin.userId);

    expect(analytics(admin).instructors).toEqual([
      { id: admin.userId, name: "Ada" },
      { id: olive.id, name: "Olive" },
      { id: base.instructor.id, name: "Test Instructor" },
    ]);
  });
});

describe("the search params", () => {
  it("falls back to 30 days and the overview for anything unrecognised", () => {
    const result = analytics(instructor, { range: "1y", tab: "funnel" });

    expect(result.range).toBe("30d");
    expect(result.tab).toBe("overview");
  });

  it("reads a known range and the course tab", () => {
    const result = analytics(instructor, { range: "90d", tab: "course" });

    expect(result.range).toBe("90d");
    expect(result.tab).toBe("course");
  });
});

describe("the course picker", () => {
  it("lists every course the viewer owns, sold or not, by title", () => {
    const algebra = course("Algebra", base.instructor.id, CourseStatus.Draft);
    course("Someone Else's", person("Olive", UserRole.Instructor).id);

    expect(analytics(instructor).courseOptions).toEqual([
      { courseId: algebra.id, title: "Algebra" },
      { courseId: base.course.id, title: "Test Course" },
    ]);
  });

  it("fills the course panels for a course the viewer owns", () => {
    const result = analytics(instructor, { course: String(base.course.id) });

    expect(result.selectedCourseId).toBe(base.course.id);
    expect(result.progress).not.toBeNull();
    expect(result.funnel).not.toBeNull();
    expect(result.quizzes).not.toBeNull();
    expect(result.countries).not.toBeNull();
  });

  it("ignores a course the viewer does not own", () => {
    const olives = course("Olive's", person("Olive", UserRole.Instructor).id);

    const result = analytics(instructor, { course: String(olives.id) });

    expect(result.selectedCourseId).toBeNull();
    expect(result.progress).toBeNull();
    expect(result.funnel).toBeNull();
    expect(result.quizzes).toBeNull();
    expect(result.countries).toBeNull();
  });
});

describe("the publish-your-first-course prompt", () => {
  it("shows for an instructor with nothing published", () => {
    const newbie = person("Nia", UserRole.Instructor);
    course("Draft", newbie.id, CourseStatus.Draft);

    expect(analytics({ userId: newbie.id, isAdmin: false }).unpublished).toBe(
      true
    );
  });

  it("hides once a course is published", () => {
    expect(analytics(instructor).unpublished).toBe(false);
  });

  it("never shows on the platform-wide view", () => {
    const admin = { userId: person("Ada", UserRole.Admin).id, isAdmin: true };
    expect(analytics(admin).unpublished).toBe(false);
  });
});

// ─── Revenue ───

describe("revenue", () => {
  it("splits the range's gross into fee and net, counting the start instant as inside", () => {
    const start = new Date(NOW.getTime() - 30 * DAY);
    buy(base.user.id, base.course.id, 1000, start.toISOString());
    buy(
      base.user.id,
      base.course.id,
      2000,
      new Date(start.getTime() - 1).toISOString()
    );
    buy(base.user.id, base.course.id, 3333, daysAgo(2));

    expect(analytics(instructor).summary).toEqual({
      grossCents: 4333,
      feeCents: 867,
      netCents: 3466,
      purchaseCount: 2,
    });
  });

  it("counts everything for all time", () => {
    buy(base.user.id, base.course.id, 1000, daysAgo(400));
    buy(base.user.id, base.course.id, 2000, daysAgo(1));

    expect(analytics(instructor, { range: "all" }).summary.grossCents).toBe(
      3000
    );
  });

  it("breaks revenue down by course, biggest first, leaving out courses with no sales", () => {
    const zeta = course("Zeta", base.instructor.id);
    course("Unsold", base.instructor.id);
    buy(base.user.id, base.course.id, 4000, daysAgo(1));
    buy(base.user.id, zeta.id, 6000, daysAgo(1));
    buy(base.user.id, zeta.id, 3000, daysAgo(2));

    expect(analytics(instructor).courses).toEqual([
      {
        courseId: zeta.id,
        title: "Zeta",
        grossCents: 9000,
        feeCents: 1800,
        netCents: 7200,
        purchaseCount: 2,
      },
      {
        courseId: base.course.id,
        title: "Test Course",
        grossCents: 4000,
        feeCents: 800,
        netCents: 3200,
        purchaseCount: 1,
      },
    ]);
  });
});

describe("revenue over time", () => {
  it("has a point for every day of a fixed range, zero on days with no sales", () => {
    buy(base.user.id, base.course.id, 1000, daysAgo(0));
    buy(base.user.id, base.course.id, 2000, daysAgo(2));

    const series = analytics(instructor, { range: "7d" }).series;

    expect(series.granularity).toBe("day");
    expect(series.points.map((point) => point.bucket)).toEqual([
      "2026-09-29",
      "2026-09-30",
      "2026-10-01",
      "2026-10-02",
      "2026-10-03",
      "2026-10-04",
      "2026-10-05",
      "2026-10-06",
    ]);
    expect(series.points.find((p) => p.bucket === "2026-10-04")).toEqual({
      bucket: "2026-10-04",
      grossCents: 2000,
      netCents: 1600,
    });
    expect(series.points.find((p) => p.bucket === "2026-10-06")).toEqual({
      bucket: "2026-10-06",
      grossCents: 1000,
      netCents: 800,
    });
    expect(series.points.filter((p) => p.grossCents === 0)).toHaveLength(6);
  });

  it("runs all time monthly, from the first sale's month to now", () => {
    buy(base.user.id, base.course.id, 1000, "2026-08-15T10:00:00.000Z");

    const series = analytics(instructor, { range: "all" }).series;

    expect(series).toEqual({
      granularity: "month",
      points: [
        { bucket: "2026-08", grossCents: 1000, netCents: 800 },
        { bucket: "2026-09", grossCents: 0, netCents: 0 },
        { bucket: "2026-10", grossCents: 0, netCents: 0 },
      ],
    });
  });

  it("is empty for all time with no sales", () => {
    expect(analytics(instructor, { range: "all" }).series).toEqual({
      granularity: "month",
      points: [],
    });
  });
});

// ─── Audience ───

describe("buyers and students", () => {
  let lead: typeof schema.users.$inferSelect;
  let sam: typeof schema.users.$inferSelect;
  let sky: typeof schema.users.$inferSelect;
  let solo: typeof schema.users.$inferSelect;

  beforeEach(() => {
    // Lead buys three seats for 3000 and learns nothing; two seats are taken.
    lead = person("Lead");
    sam = person("Sam");
    sky = person("Sky");
    solo = person("Solo");

    const seats = buySeats(lead.id, base.course.id, 3000, 3, daysAgo(2));
    redeem(seats[0], sam.id);
    redeem(seats[1], sky.id);
    enrol(sam.id, base.course.id);
    enrol(sky.id, base.course.id);

    buy(solo.id, base.course.id, 5000, daysAgo(1));
    enrol(solo.id, base.course.id);
  });

  it("counts buyers and students apart, crediting each seat its share of the team purchase", () => {
    expect(analytics(instructor).audience).toEqual({
      buyerCount: 2,
      studentCount: 3,
      revenuePerStudentCents: 2333,
    });
  });

  it("has no revenue per student when nobody is learning", () => {
    const newbie = person("Nia", UserRole.Instructor);
    course("Empty", newbie.id);

    expect(analytics({ userId: newbie.id, isAdmin: false }).audience).toEqual({
      buyerCount: 0,
      studentCount: 0,
      revenuePerStudentCents: null,
    });
  });

  it("ranks top buyers by spend, with their seats and whether they enrolled", () => {
    expect(analytics(instructor).buyers).toEqual([
      {
        userId: solo.id,
        name: "Solo",
        email: "solo@example.com",
        spendCents: 5000,
        purchaseCount: 1,
        seatsBought: 0,
        seatsUnredeemed: 0,
        enrolled: true,
      },
      {
        userId: lead.id,
        name: "Lead",
        email: "lead@example.com",
        spendCents: 3000,
        purchaseCount: 1,
        seatsBought: 3,
        seatsUnredeemed: 1,
        enrolled: false,
      },
    ]);
  });

  it("shows at most ten top buyers", () => {
    for (let i = 0; i < 11; i++) {
      buy(person(`Buyer${i}`).id, base.course.id, 100 + i, daysAgo(1));
    }

    expect(analytics(instructor).buyers).toHaveLength(10);
  });
});

describe("ratings", () => {
  it("averages the range's ratings to one decimal place", () => {
    rate(person("A").id, base.course.id, 5);
    rate(person("B").id, base.course.id, 4);
    rate(person("C").id, base.course.id, 4);
    rate(person("D").id, base.course.id, 1, daysAgo(60));

    expect(analytics(instructor).ratings).toEqual({ average: 4.3, count: 3 });
  });

  it("has no average without ratings", () => {
    expect(analytics(instructor).ratings).toEqual({ average: null, count: 0 });
  });
});

// ─── Questions ───

describe("unanswered questions", () => {
  let lessonId: number;
  let admin: typeof schema.users.$inferSelect;

  beforeEach(() => {
    [{ id: lessonId }] = curriculum(base.course.id, { Basics: ["Intro"] });
    admin = person("Ada", UserRole.Admin);
  });

  it("counts a question until the instructor or an admin replies, splitting at the range start", () => {
    const student = base.user.id;
    const other = person("Other").id;

    comment(student, lessonId); // unanswered, recent
    comment(student, lessonId, { createdAt: daysAgo(60) }); // unanswered, old

    const byInstructor = comment(student, lessonId);
    comment(base.instructor.id, lessonId, { parentId: byInstructor.id });

    const byAdmin = comment(student, lessonId);
    comment(admin.id, lessonId, { parentId: byAdmin.id });

    const byPeer = comment(student, lessonId);
    comment(other, lessonId, { parentId: byPeer.id });

    const retracted = comment(student, lessonId);
    comment(base.instructor.id, lessonId, {
      parentId: retracted.id,
      deleted: true,
    });

    expect(analytics(instructor).questions).toEqual({ inRange: 3, older: 1 });
  });

  it("ignores deleted questions and questions asked by staff", () => {
    comment(base.user.id, lessonId, { deleted: true });
    comment(base.instructor.id, lessonId);
    comment(admin.id, lessonId);

    expect(analytics(instructor).questions).toEqual({ inRange: 0, older: 0 });
  });

  it("counts every question as in range for all time", () => {
    comment(base.user.id, lessonId, { createdAt: daysAgo(400) });

    expect(analytics(instructor, { range: "all" }).questions).toEqual({
      inRange: 1,
      older: 0,
    });
  });

  it("only counts the viewer's own courses, but every course for the platform", () => {
    const olive = person("Olive", UserRole.Instructor);
    const [{ id: olivesLesson }] = curriculum(course("Olive's", olive.id).id, {
      M: ["L"],
    });
    comment(base.user.id, lessonId);
    comment(base.user.id, olivesLesson);

    expect(analytics(instructor).questions.inRange).toBe(1);
    expect(
      analytics({ userId: admin.id, isAdmin: true }).questions.inRange
    ).toBe(2);
  });
});

// ─── Course tab ───

describe("the course tab", () => {
  let l1: typeof schema.lessons.$inferSelect;
  let l2: typeof schema.lessons.$inferSelect;
  let l3: typeof schema.lessons.$inferSelect;
  let ava: number;
  let ben: number;
  let cat: number;

  beforeEach(() => {
    [l1, l2, l3] = curriculum(base.course.id, {
      "Module 1": ["Lesson 1", "Lesson 2"],
      "Module 2": ["Lesson 3"],
    });
    ava = person("Ava").id; // finished
    ben = person("Ben").id; // done 1, opened 2
    cat = person("Cat").id; // enrolled, never started
    const drifter = person("Drifter").id; // working through it, never enrolled

    for (const id of [ava, ben, cat]) enrol(id, base.course.id);
    for (const lesson of [l1, l2, l3]) {
      reach(ava, lesson.id, LessonProgressStatus.Completed);
    }
    reach(ben, l1.id, LessonProgressStatus.Completed);
    reach(ben, l2.id, LessonProgressStatus.InProgress);
    reach(drifter, l3.id, LessonProgressStatus.Completed);
  });

  const courseTab = () =>
    analytics(instructor, { tab: "course", course: String(base.course.id) });

  it("averages each enrolee's share of completed lessons", () => {
    expect(courseTab().progress).toEqual({
      enrolledCount: 3,
      totalLessons: 3,
      averageProgressPercent: 44,
      finishedCount: 1,
    });
  });

  it("shows how far enrolees got, lesson by lesson, and where they dropped", () => {
    const funnel = courseTab().funnel;

    expect(funnel).toEqual({
      enrolledCount: 3,
      modules: [
        {
          moduleId: l1.moduleId,
          title: "Module 1",
          reachedCount: 2,
          dropWithin: 0,
          lessons: [
            {
              lessonId: l1.id,
              title: "Lesson 1",
              reachedCount: 2,
              dropFromPrevious: 1,
            },
            {
              lessonId: l2.id,
              title: "Lesson 2",
              reachedCount: 2,
              dropFromPrevious: 0,
            },
          ],
        },
        {
          moduleId: l3.moduleId,
          title: "Module 2",
          reachedCount: 1,
          dropWithin: 0,
          lessons: [
            {
              lessonId: l3.id,
              title: "Lesson 3",
              reachedCount: 1,
              dropFromPrevious: 1,
            },
          ],
        },
      ],
    });
  });

  it("rates each quiz on every student's best attempt in the range", () => {
    const checkIn = quiz(l1.id, "Check-in", 0.7);
    const final = quiz(l3.id, "Final", 0.8);
    attempt(ava, checkIn.id, 0.5, false);
    attempt(ava, checkIn.id, 0.9, true);
    attempt(ben, checkIn.id, 0.6, false);
    attempt(cat, checkIn.id, 0.95, true, daysAgo(60));

    expect(courseTab().quizzes).toEqual([
      {
        quizId: checkIn.id,
        title: "Check-in",
        moduleTitle: "Module 1",
        lessonTitle: "Lesson 1",
        passingScorePercent: 70,
        studentCount: 2,
        passedCount: 1,
        passRatePercent: 50,
        averageBestScorePercent: 75,
      },
      {
        quizId: final.id,
        title: "Final",
        moduleTitle: "Module 2",
        lessonTitle: "Lesson 3",
        passingScorePercent: 80,
        studentCount: 0,
        passedCount: 0,
        passRatePercent: null,
        averageBestScorePercent: null,
      },
    ]);
  });

  it("breaks the range's revenue down by country, and how much came at a discount", () => {
    buy(ava, base.course.id, 10000, daysAgo(1), "US");
    buy(ben, base.course.id, 10000, daysAgo(2), "US");
    buy(cat, base.course.id, 5000, daysAgo(3), "IN");
    buy(person("Nobody").id, base.course.id, 4000, daysAgo(4));
    buy(ava, base.course.id, 99999, daysAgo(60), "US");

    expect(courseTab().countries).toEqual({
      grossCents: 29000,
      netCents: 23200,
      purchaseCount: 4,
      discountedGrossCents: 5000,
      discountedNetCents: 4000,
      discountedSharePercent: 17,
      rows: [
        {
          country: "US",
          grossCents: 20000,
          netCents: 16000,
          purchaseCount: 2,
          sharePercent: 69,
          averagePaidCents: 10000,
          discountPercent: 0,
        },
        {
          country: "IN",
          grossCents: 5000,
          netCents: 4000,
          purchaseCount: 1,
          sharePercent: 17,
          averagePaidCents: 5000,
          discountPercent: 50,
        },
        {
          country: null,
          grossCents: 4000,
          netCents: 3200,
          purchaseCount: 1,
          sharePercent: 14,
          averagePaidCents: 4000,
          discountPercent: null,
        },
      ],
    });
  });
});

// ─── Refund exposure ───

describe("refund exposure", () => {
  it("counts a purchase made today, with the full fourteen days left", () => {
    buy(base.user.id, base.course.id, 2000, "2026-10-06T09:00:00.000Z");

    const exposure = analytics(instructor).refundExposure;

    expect(exposure.purchaseCount).toBe(1);
    expect(exposure.courses[0].daysLeft).toBe(14);
    expect(exposure.closingTodayCount).toBe(0);
  });

  it("flags a purchase on the last day of its window as closing today", () => {
    buy(base.user.id, base.course.id, 2000, "2026-09-22T08:00:00.000Z");

    const exposure = analytics(instructor).refundExposure;

    expect(exposure.courses[0].daysLeft).toBe(0);
    expect(exposure.closingTodayCount).toBe(1);
  });

  it("drops a purchase once its window has closed", () => {
    buy(base.user.id, base.course.id, 2000, "2026-09-21T23:00:00.000Z");

    expect(analytics(instructor).refundExposure.purchaseCount).toBe(0);
  });

  it("keeps the whole of the last day, however late the purchase was made", () => {
    buy(base.user.id, base.course.id, 2000, "2026-09-22T23:30:00.000Z");

    const lastMinute = new Date("2026-10-06T23:59:00.000Z");
    const nextMorning = new Date("2026-10-07T00:00:00.000Z");

    expect(
      analytics(instructor, {}, lastMinute).refundExposure.purchaseCount
    ).toBe(1);
    expect(
      analytics(instructor, {}, nextMorning).refundExposure.purchaseCount
    ).toBe(0);
  });

  it("totals what is still refundable, as a share of the range's gross, grouped by course", () => {
    const zeta = course("Zeta", base.instructor.id);
    // The more urgent purchase goes in first, so the newer one must not win.
    buy(base.user.id, base.course.id, 1000, daysAgo(11));
    buy(base.user.id, base.course.id, 2000, daysAgo(0));
    buy(base.user.id, zeta.id, 5000, daysAgo(13));
    buy(base.user.id, base.course.id, 4000, daysAgo(20)); // window closed

    expect(analytics(instructor).refundExposure).toEqual({
      grossCents: 8000,
      netCents: 6400,
      purchaseCount: 3,
      sharePercent: 67,
      closingTodayCount: 0,
      courses: [
        {
          courseId: zeta.id,
          title: "Zeta",
          grossCents: 5000,
          purchaseCount: 1,
          daysLeft: 1,
        },
        // The course's headline is its most urgent purchase.
        {
          courseId: base.course.id,
          title: "Test Course",
          grossCents: 3000,
          purchaseCount: 2,
          daysLeft: 3,
        },
      ],
    });
  });

  it("is empty, at a zero share, with no sales", () => {
    expect(analytics(instructor).refundExposure).toEqual({
      grossCents: 0,
      netCents: 0,
      purchaseCount: 0,
      sharePercent: 0,
      closingTodayCount: 0,
      courses: [],
    });
  });

  it("only looks at purchases inside the selected range", () => {
    // Still refundable, but older than the 7-day range, so not counted.
    buy(base.user.id, base.course.id, 2000, daysAgo(10));

    expect(
      analytics(instructor, { range: "7d" }).refundExposure.purchaseCount
    ).toBe(0);
    expect(
      analytics(instructor, { range: "30d" }).refundExposure.purchaseCount
    ).toBe(1);
  });

  it("only counts the viewer's own courses", () => {
    const olive = person("Olive", UserRole.Instructor);
    buy(base.user.id, course("Olive's", olive.id).id, 2000, daysAgo(1));

    expect(analytics(instructor).refundExposure.purchaseCount).toBe(0);
  });

  it("shrinks as time passes over the same purchases", () => {
    buy(base.user.id, base.course.id, 2000, daysAgo(0));

    expect(analytics(instructor).refundExposure.courses[0].daysLeft).toBe(14);
    expect(
      analytics(instructor, {}, new Date(NOW.getTime() + 10 * DAY))
        .refundExposure.courses[0].daysLeft
    ).toBe(4);
    expect(
      analytics(instructor, {}, new Date(NOW.getTime() + 15 * DAY))
        .refundExposure.purchaseCount
    ).toBe(0);
  });
});
