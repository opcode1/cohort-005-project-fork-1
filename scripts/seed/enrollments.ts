import * as schema from "../../app/db/schema";
import { countRows, db } from "./db";
import { daysAgo } from "./helpers";
import type { Course, User } from "./types";

export function seedEnrollments({
  students,
  course1,
  course2,
  course1LessonIds,
}: {
  students: User[];
  course1: Course;
  course2: Course;
  course1LessonIds: number[];
}) {
  // ─── Enrollments ───
  // Varied enrollment patterns:
  // - Emma: enrolled in both courses (nearly complete in course 1, mid-way in course 2)
  // - James: enrolled in course 1 only (completed)
  // - Olivia: enrolled in both courses (just started course 1, mid-way in course 2)
  // - Liam: enrolled in course 2 only (just started, abandoned)
  // - Sophia: enrolled in course 1 only (recently enrolled, barely started)

  db.insert(schema.enrollments)
    .values([
      { userId: students[0].id, courseId: course1.id, enrolledAt: daysAgo(50) },
      { userId: students[0].id, courseId: course2.id, enrolledAt: daysAgo(40) },
      {
        userId: students[1].id,
        courseId: course1.id,
        enrolledAt: daysAgo(45),
        completedAt: daysAgo(10),
      },
      { userId: students[2].id, courseId: course1.id, enrolledAt: daysAgo(35) },
      { userId: students[2].id, courseId: course2.id, enrolledAt: daysAgo(30) },
      { userId: students[3].id, courseId: course2.id, enrolledAt: daysAgo(25) },
      { userId: students[4].id, courseId: course1.id, enrolledAt: daysAgo(15) },
    ])
    .run();

  console.log(`Created ${countRows(schema.enrollments)} enrollments.`);

  // ─── Bookmarks and Notes ───
  // Emma, enrolled in course 1, has flagged two Lessons and written on one.

  db.insert(schema.bookmarks)
    .values([
      {
        userId: students[0].id,
        lessonId: course1LessonIds[2],
        createdAt: daysAgo(12),
      },
      {
        userId: students[0].id,
        lessonId: course1LessonIds[7],
        createdAt: daysAgo(4),
      },
    ])
    .run();
  db.insert(schema.notes)
    .values({
      userId: students[0].id,
      lessonId: course1LessonIds[7],
      body: "Generics: the <T> is a placeholder the caller fills in.\nRewatch the constraint part.",
      createdAt: daysAgo(4),
      updatedAt: daysAgo(2),
    })
    .run();
  console.log(
    `Created ${countRows(schema.bookmarks)} bookmarks and ${countRows(schema.notes)} notes.`
  );

  // ─── Course Ratings ───
  // Star ratings from enrolled students only. Not everyone rates.
  // Course 1 averages 4.3 (4 ratings), course 2 averages 4.5 (2 ratings).

  db.insert(schema.courseRatings)
    .values([
      {
        userId: students[0].id,
        courseId: course1.id,
        rating: 5,
        createdAt: daysAgo(20),
        updatedAt: daysAgo(20),
      },
      {
        userId: students[1].id,
        courseId: course1.id,
        rating: 5,
        createdAt: daysAgo(9),
        updatedAt: daysAgo(9),
      },
      {
        userId: students[2].id,
        courseId: course1.id,
        rating: 4,
        createdAt: daysAgo(18),
        updatedAt: daysAgo(18),
      },
      {
        userId: students[4].id,
        courseId: course1.id,
        rating: 3,
        createdAt: daysAgo(5),
        updatedAt: daysAgo(5),
      },
      {
        userId: students[0].id,
        courseId: course2.id,
        rating: 4,
        createdAt: daysAgo(12),
        updatedAt: daysAgo(12),
      },
      {
        userId: students[3].id,
        courseId: course2.id,
        rating: 5,
        createdAt: daysAgo(8),
        updatedAt: daysAgo(8),
      },
    ])
    .run();

  console.log(`Created ${countRows(schema.courseRatings)} course ratings.`);
}
