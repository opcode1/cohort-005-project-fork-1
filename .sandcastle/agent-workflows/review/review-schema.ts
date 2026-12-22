import { z } from "zod/v4";

// The questions the review leaves for a person, plus any fix that stopped
// short. The workflow posts each one as an inline comment on the pull
// request, on its file and line.
export const reviewSchema = z
  .strictObject({
    comments: z
      .array(
        z.strictObject({
          path: z
            .string()
            .min(1)
            .describe("The file, relative to the repository root."),
          kind: z
            .enum(["question", "stopped-short"])
            .describe(
              "question: a decision the ticket leaves open. stopped-short: a fix you could not finish."
            ),
          line: z
            .number()
            .int()
            .positive()
            .describe(
              "A line in the file as it is now, inside a hunk of the diff against the base. A comment outside the hunks is dropped."
            ),
          body: z
            .string()
            .min(1)
            .describe(
              "In Markdown. A question: the decision the ticket leaves open, quoting the spec line, and the options a person can pick from. A fix that stopped short: the finding, and what stopped it."
            ),
        })
      )
      .describe(
        "One entry per question, plus one per fix that stopped short. Empty is fine."
      ),
  })
  .describe("The review's inline comments.");
