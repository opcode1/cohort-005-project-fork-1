import {
  readInstructorAnalytics,
  type AnalyticsViewer,
  type Db,
  type InstructorAnalytics,
} from "./lib/analytics";

export type {
  AnalyticsViewer,
  CourseCountryRevenue,
  CourseFunnel,
  CourseProgressSummary,
  FunnelLesson,
  InstructorAnalytics,
  QuizPassRate,
  RefundExposure,
  RevenueSeries,
} from "./lib/analytics";

/**
 * The instructor analytics page's data for `viewer`, as of `now`.
 *
 * `params` are the page's search params, untrusted: `range`, `tab`,
 * `instructor` (honoured for admins only) and `course` (honoured only when the
 * viewer owns it). Reads only `db`: the caller supplies it, so tests can pass
 * an in-memory one.
 */
export function getInstructorAnalytics(
  db: Db,
  viewer: AnalyticsViewer,
  params: URLSearchParams,
  now: Date
): InstructorAnalytics {
  return readInstructorAnalytics(db, viewer, params, now);
}
