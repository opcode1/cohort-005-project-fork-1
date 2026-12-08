import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import path from "path";
import { fileURLToPath } from "url";
import * as schema from "../app/db/schema";
import { seedCategories } from "./seed/catalogue";
import { seedComments } from "./seed/comments";
import { seedCourse1 } from "./seed/course-1-typescript";
import { seedCourse2 } from "./seed/course-2-rest-apis";
import { seedCourse3 } from "./seed/course-3-design-systems";
import { seedCourse4 } from "./seed/course-4-data-visualisation";
import { seedCourse5 } from "./seed/course-5-docker-kubernetes";
import { db, sqlite } from "./seed/db";
import { seedEnrollments } from "./seed/enrollments";
import { seedGeneratedHistory } from "./seed/generated-history";
import { seedProgress } from "./seed/progress";
import { seedPurchases } from "./seed/purchases";
import { seedQuizzes } from "./seed/quizzes";
import { seedRefunds } from "./seed/refunds";
import { printSummary } from "./seed/summary";
import { seedTeamPurchases } from "./seed/team-purchases";
import { seedUsers } from "./seed/users";
import { seedWatchSessions, watchEventRows } from "./seed/watch-events";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsFolder = path.resolve(__dirname, "../drizzle");

// Each section lives in scripts/seed/, one module per concept, and runs in
// the order below: ids, timestamps and the PRNG sequence all depend on it.

// ─── Seed Data ───

async function seed() {
  console.log("Seeding database...");

  // Drop and recreate tables for a clean seed
  sqlite.exec(`
    DROP TABLE IF EXISTS outbox;
    DROP TABLE IF EXISTS bookmarks;
    DROP TABLE IF EXISTS notes;
    DROP TABLE IF EXISTS comments;
    DROP TABLE IF EXISTS course_ratings;
    DROP TABLE IF EXISTS video_watch_events;
    DROP TABLE IF EXISTS quiz_answers;
    DROP TABLE IF EXISTS quiz_attempts;
    DROP TABLE IF EXISTS quiz_options;
    DROP TABLE IF EXISTS quiz_questions;
    DROP TABLE IF EXISTS quizzes;
    DROP TABLE IF EXISTS lesson_progress;
    DROP TABLE IF EXISTS coupons;
    DROP TABLE IF EXISTS team_members;
    DROP TABLE IF EXISTS teams;
    DROP TABLE IF EXISTS refunds;
    DROP TABLE IF EXISTS purchases;
    DROP TABLE IF EXISTS enrollments;
    DROP TABLE IF EXISTS lessons;
    DROP TABLE IF EXISTS modules;
    DROP TABLE IF EXISTS courses;
    DROP TABLE IF EXISTS categories;
    DROP TABLE IF EXISTS users;
    DROP TABLE IF EXISTS __drizzle_migrations;
  `);

  // Create tables using the same Drizzle migrations as the live database
  migrate(db, { migrationsFolder });

  console.log("Tables created.");

  const {
    admin,
    instructor1,
    instructor2,
    students,
    bossy,
    cohort,
    studentByEmail,
  } = seedUsers();
  const catBySlug = seedCategories();

  const { course1, course1LessonIds } = seedCourse1({ instructor1, catBySlug });
  const { course2, course2LessonIds } = seedCourse2({ instructor2, catBySlug });
  const { course3, course3LessonIds } = seedCourse3({ instructor1, catBySlug });
  seedCourse4({ instructor2, catBySlug });
  seedCourse5({ instructor2, catBySlug });

  const {
    quiz1,
    quiz2,
    quiz3,
    quiz1OptionIds,
    quiz2OptionIds,
    quiz3OptionIds,
  } = seedQuizzes({ course1LessonIds, course2LessonIds });

  seedEnrollments({ students, course1, course2, course1LessonIds });
  seedComments({
    admin,
    instructor1,
    instructor2,
    students,
    course1LessonIds,
    course2LessonIds,
  });
  seedProgress({
    students,
    course1LessonIds,
    course2LessonIds,
    quiz1,
    quiz2,
    quiz3,
    quiz1OptionIds,
    quiz2OptionIds,
    quiz3OptionIds,
  });
  seedWatchSessions({ students, course1LessonIds, course2LessonIds });
  seedPurchases({ students, bossy, studentByEmail, course1, course2 });
  seedGeneratedHistory({
    cohort,
    course1,
    course1LessonIds,
    course2,
    course2LessonIds,
    course3,
    course3LessonIds,
  });
  const { novakLicence } = seedTeamPurchases({
    studentByEmail,
    course1,
    course3,
  });
  seedRefunds({
    studentByEmail,
    course1,
    course1LessonIds,
    course3,
    novakLicence,
  });

  // ─── Flush watch events ───
  // Batched: the heartbeat makes these by far the largest table, and one
  // statement per row would dominate the seed's runtime.

  const WATCH_EVENT_CHUNK = 400;
  for (let i = 0; i < watchEventRows.length; i += WATCH_EVENT_CHUNK) {
    db.insert(schema.videoWatchEvents)
      .values(watchEventRows.slice(i, i + WATCH_EVENT_CHUNK))
      .run();
  }

  console.log(`Created ${watchEventRows.length} video watch events.`);

  printSummary();
}

seed().catch(console.error);
