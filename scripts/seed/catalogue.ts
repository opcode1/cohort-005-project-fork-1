import * as schema from "../../app/db/schema";
import { db } from "./db";
import { daysAgo } from "./helpers";

export function seedCategories() {
  // ─── Categories ───

  const categoriesData = db
    .insert(schema.categories)
    .values([
      { name: "Programming", slug: "programming" },
      { name: "Design", slug: "design" },
      { name: "Data Science", slug: "data-science" },
      { name: "DevOps", slug: "devops" },
      { name: "Marketing", slug: "marketing" },
    ])
    .returning()
    .all();

  const catBySlug = Object.fromEntries(categoriesData.map((c) => [c.slug, c]));

  console.log(`Created ${categoriesData.length} categories.`);

  return catBySlug;
}

// ─── Course content ───

type LessonSpec = {
  title: string;
  duration: number;
  videoUrl?: string;
  githubRepoUrl?: string;
  content?: string;
};

type ModuleSpec = { title: string; lessons: LessonSpec[] };

// Inserts a course's modules and lessons in order and returns the lesson ids,
// flattened module by module. Positions are 1-based.
export function insertCourseContent(
  courseId: number,
  moduleSpecs: ModuleSpec[],
  startDaysAgo: number
): number[] {
  const lessonIds: number[] = [];

  for (let mi = 0; mi < moduleSpecs.length; mi++) {
    const modData = moduleSpecs[mi];
    const [mod] = db
      .insert(schema.modules)
      .values({
        courseId,
        title: modData.title,
        position: mi + 1,
        createdAt: daysAgo(startDaysAgo - mi),
      })
      .returning()
      .all();

    for (let li = 0; li < modData.lessons.length; li++) {
      const lessonData = modData.lessons[li];
      const [lesson] = db
        .insert(schema.lessons)
        .values({
          moduleId: mod.id,
          title: lessonData.title,
          content: lessonData.content ?? null,
          videoUrl: lessonData.videoUrl ?? null,
          githubRepoUrl: lessonData.githubRepoUrl ?? null,
          position: li + 1,
          durationMinutes: lessonData.duration,
          createdAt: daysAgo(startDaysAgo - mi),
        })
        .returning()
        .all();
      lessonIds.push(lesson.id);
    }
  }

  return lessonIds;
}
