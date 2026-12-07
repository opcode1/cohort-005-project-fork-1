import {
  getCourseAccess as decideCourseAccess,
  requireContentAccess as decideContentAccess,
  requireCourseManager as decideCourseManager,
  requireInstructor as decideInstructor,
  requireLessonAccess as decideLessonAccess,
  requireInstructorOrPlatformAdmin as decideInstructorOrPlatformAdmin,
  requirePlatformAdmin as decidePlatformAdmin,
  requireUserId as decideUserId,
  type CourseAccess,
  type Db,
  type SignedInAccess,
  type Viewer,
} from "./lib/access";
import { readViewer as readViewerFromRequest } from "./lib/viewer";

export type { CourseAccess, SignedInAccess, Viewer } from "./lib/access";

/**
 * Who is asking: the signed-in user and their country, read from the session
 * and request headers. The only part of the module that touches the request;
 * everything else takes the Viewer it returns.
 */
export function readViewer(request: Request): Promise<Viewer> {
  return readViewerFromRequest(request);
}

/**
 * What `viewer` may do on the course. Never throws, so pages can render a
 * paywall for people without access. Reads only `db`, which the caller
 * supplies.
 */
export function getCourseAccess(
  db: Db,
  viewer: Viewer,
  courseId: number
): CourseAccess {
  return decideCourseAccess(db, viewer, courseId);
}

/** Throws 401 unless someone is signed in. Returns their user id. */
export function requireUserId(viewer: Viewer): number {
  return decideUserId(viewer);
}

/**
 * Throws 401 when signed out, 403 when the viewer can't see the course's
 * content. Use in actions too: loader guards don't protect actions.
 */
export function requireContentAccess(
  db: Db,
  viewer: Viewer,
  courseId: number
): SignedInAccess {
  return decideContentAccess(db, viewer, courseId);
}

/**
 * Throws 401 when signed out, 404 when the course doesn't exist, and 403
 * unless the viewer is a Course Manager.
 */
export function requireCourseManager(
  db: Db,
  viewer: Viewer,
  courseId: number
): SignedInAccess {
  return decideCourseManager(db, viewer, courseId);
}

/**
 * Throws unless the viewer is an Instructor or a Platform Admin, without tying
 * them to a course: for pages that span all of someone's courses.
 */
export function requireInstructorOrPlatformAdmin(
  db: Db,
  viewer: Viewer
): { userId: number; isPlatformAdmin: boolean } {
  return decideInstructorOrPlatformAdmin(db, viewer);
}

/** Throws 401 when signed out, 403 unless the viewer is a Platform Admin. */
export function requirePlatformAdmin(
  db: Db,
  viewer: Viewer
): { userId: number } {
  return decidePlatformAdmin(db, viewer);
}

/**
 * Throws 401 when signed out, 403 unless the viewer is an Instructor. Only
 * Instructors create courses: a Platform Admin manages courses but doesn't
 * own them.
 */
export function requireInstructor(db: Db, viewer: Viewer): { userId: number } {
  return decideInstructor(db, viewer);
}

/**
 * Throws 401 when signed out, 404 when the lesson doesn't exist, and 403
 * when the viewer can't see its course's content. For writes that name a
 * lesson by id (progress, Watched time), so they can't reach other courses.
 */
export function requireLessonAccess(
  db: Db,
  viewer: Viewer,
  lessonId: number
): SignedInAccess & { courseId: number } {
  return decideLessonAccess(db, viewer, lessonId);
}
