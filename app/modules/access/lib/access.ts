import { data } from "react-router";
import { and, eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import {
  UserRole,
  courses,
  enrollments,
  lessons,
  modules,
  purchases,
  users,
} from "~/db/schema";
import { checkPppAccess } from "~/lib/ppp";

export type Db = BetterSQLite3Database<typeof schema>;

/** Who is asking, as read from the request. */
export type Viewer = {
  /** From the session. Null when nobody is signed in. */
  userId: number | null;
  /** Two-letter code, or null when the country is unknown. */
  country: string | null;
};

export type CourseAccess = {
  /** Null when signed out, or when the session names a user who doesn't exist. */
  userId: number | null;
  isPlatformAdmin: boolean;
  /** The Instructor who owns this course. */
  isOwningInstructor: boolean;
  /** A Course Manager: the owning Instructor or a Platform Admin. */
  canManageCourse: boolean;
  enrolled: boolean;
  pppBlocked: boolean;
  pppBlockedCountry: string | null;
  pppPurchaseCountry: string | null;
  /**
   * May they read the course's content (lesson bodies, comments)?
   * Course Managers always can. Students need an Enrollment that isn't
   * blocked by PPP.
   */
  canViewContent: boolean;
};

/** Access for someone the require* guards have confirmed is signed in. */
export type SignedInAccess = CourseAccess & { userId: number };

const SIGNED_OUT: CourseAccess = {
  userId: null,
  isPlatformAdmin: false,
  isOwningInstructor: false,
  canManageCourse: false,
  enrolled: false,
  pppBlocked: false,
  pppBlockedCountry: null,
  pppPurchaseCountry: null,
  canViewContent: false,
};

const SIGN_IN = "Select a user from the DevUI panel.";

function findUser(db: Db, userId: number) {
  return db.select().from(users).where(eq(users.id, userId)).get();
}

function findCourse(db: Db, courseId: number) {
  return db.select().from(courses).where(eq(courses.id, courseId)).get();
}

function isEnrolled(db: Db, userId: number, courseId: number) {
  return !!db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, userId), eq(enrollments.courseId, courseId))
    )
    .get();
}

function findPurchaseCountry(db: Db, userId: number, courseId: number) {
  return (
    db
      .select({ country: purchases.country })
      .from(purchases)
      .where(
        and(eq(purchases.userId, userId), eq(purchases.courseId, courseId))
      )
      .get()?.country ?? null
  );
}

// Never throws: the lesson page renders a paywall for signed-out and
// unenrolled visitors rather than erroring. The require* functions are built
// on it for the routes that should just reject.
export function getCourseAccess(
  db: Db,
  viewer: Viewer,
  courseId: number
): CourseAccess {
  if (viewer.userId === null) return SIGNED_OUT;
  const user = findUser(db, viewer.userId);
  if (!user) return SIGNED_OUT;

  const course = findCourse(db, courseId);
  const isPlatformAdmin = user.role === UserRole.Admin;
  // Owning a course takes the Instructor role too: an owner demoted to
  // Student no longer speaks for it.
  const isOwningInstructor =
    user.role === UserRole.Instructor && course?.instructorId === user.id;
  const canManageCourse = !!course && (isPlatformAdmin || isOwningInstructor);
  const enrolled = isEnrolled(db, user.id, courseId);

  // PPP only restricts Students who bought at a discount: Course Managers are
  // exempt.
  const ppp =
    enrolled && !canManageCourse && course
      ? checkPppAccess(
          course.price,
          course.pppEnabled,
          findPurchaseCountry(db, user.id, courseId),
          viewer.country
        )
      : { blocked: false, blockedCountry: null, purchaseCountry: null };

  return {
    userId: user.id,
    isPlatformAdmin,
    isOwningInstructor,
    canManageCourse,
    enrolled,
    pppBlocked: ppp.blocked,
    pppBlockedCountry: ppp.blockedCountry,
    pppPurchaseCountry: ppp.purchaseCountry,
    canViewContent: canManageCourse || (enrolled && !ppp.blocked),
  };
}

export function requireUserId(viewer: Viewer): number {
  if (viewer.userId === null) throw data(SIGN_IN, { status: 401 });
  return viewer.userId;
}

// Signed in as a user who no longer exists counts as signed out.
function signedInAccess(
  db: Db,
  viewer: Viewer,
  courseId: number
): SignedInAccess {
  const access = getCourseAccess(db, viewer, courseId);
  const { userId } = access;
  if (userId === null) throw data(SIGN_IN, { status: 401 });
  return { ...access, userId };
}

export function requireContentAccess(
  db: Db,
  viewer: Viewer,
  courseId: number
): SignedInAccess {
  const access = signedInAccess(db, viewer, courseId);
  if (!access.canViewContent) {
    throw data("You must be enrolled in this course.", { status: 403 });
  }
  return access;
}

export function requireCourseManager(
  db: Db,
  viewer: Viewer,
  courseId: number
): SignedInAccess {
  const access = signedInAccess(db, viewer, courseId);
  if (!findCourse(db, courseId)) {
    throw data("Course not found.", { status: 404 });
  }
  if (!access.canManageCourse) {
    throw data("Only this course's instructor can do that.", { status: 403 });
  }
  return access;
}

function findLessonCourseId(db: Db, lessonId: number) {
  return db
    .select({ courseId: modules.courseId })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .where(eq(lessons.id, lessonId))
    .get()?.courseId;
}

export function requireLessonAccess(
  db: Db,
  viewer: Viewer,
  lessonId: number
): SignedInAccess & { courseId: number } {
  requireUserId(viewer);
  const courseId = findLessonCourseId(db, lessonId);
  if (courseId === undefined) {
    throw data("Lesson not found.", { status: 404 });
  }
  return { ...requireContentAccess(db, viewer, courseId), courseId };
}

function requireRole(
  db: Db,
  viewer: Viewer,
  roles: UserRole[],
  refusal: string
): { userId: number; role: UserRole } {
  const userId = requireUserId(viewer);
  const user = findUser(db, userId);
  if (!user || !roles.includes(user.role)) {
    throw data(refusal, { status: 403 });
  }
  return { userId, role: user.role };
}

export function requirePlatformAdmin(db: Db, viewer: Viewer) {
  const { userId } = requireRole(
    db,
    viewer,
    [UserRole.Admin],
    "Only Platform Admins can access this page."
  );
  return { userId };
}

export function requireInstructor(db: Db, viewer: Viewer) {
  const { userId } = requireRole(
    db,
    viewer,
    [UserRole.Instructor],
    "Only instructors can do that."
  );
  return { userId };
}

export function requireInstructorOrPlatformAdmin(db: Db, viewer: Viewer) {
  const { userId, role } = requireRole(
    db,
    viewer,
    [UserRole.Instructor, UserRole.Admin],
    "Only instructors can access this page."
  );
  return { userId, isPlatformAdmin: role === UserRole.Admin };
}
