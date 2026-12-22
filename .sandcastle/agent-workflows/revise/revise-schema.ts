import { z } from "zod/v4";

// One reply per answered question. The workflow posts each under its
// question's thread and resolves the thread.
export const reviseSchema = z
  .strictObject({
    replies: z
      .array(
        z.strictObject({
          question: z
            .number()
            .int()
            .positive()
            .describe("The question's number, as /tmp/answers.md numbers it."),
          body: z
            .string()
            .min(1)
            .describe(
              "The reply, in Markdown: what you changed and its commit, or why the answer needed no change."
            ),
        })
      )
      .describe("One entry per question in /tmp/answers.md."),
  })
  .describe("The replies to the review's questions.");
