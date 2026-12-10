import type * as schema from "../../app/db/schema";

// Row types the seed sections pass to each other.
export type User = typeof schema.users.$inferSelect;
export type Category = typeof schema.categories.$inferSelect;
export type Course = typeof schema.courses.$inferSelect;
export type Quiz = typeof schema.quizzes.$inferSelect;
export type QuizOptionIds = {
  questionId: number;
  optionId: number;
  correct: boolean;
}[];
