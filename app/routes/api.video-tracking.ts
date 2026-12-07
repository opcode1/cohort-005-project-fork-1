import { data } from "react-router";
import { z } from "zod";
import type { Route } from "./+types/api.video-tracking";
import {
  readViewer,
  requireLessonAccess,
  requireUserId,
} from "~/modules/access/index.server";
import { parseJsonBody } from "~/lib/validation";
import { db } from "~/db";
import { videoWatchEvents } from "~/db/schema";

const videoTrackingSchema = z.object({
  lessonId: z.number(),
  eventType: z.string(),
  positionSeconds: z.number(),
});

export async function action({ request }: Route.ActionArgs) {
  const viewer = await readViewer(request);
  const currentUserId = requireUserId(viewer);

  const parsed = await parseJsonBody(request, videoTrackingSchema);

  if (!parsed.success) {
    throw data("Invalid parameters", { status: 400 });
  }

  const { lessonId, eventType, positionSeconds } = parsed.data;

  // Watched time counts toward the Watch Limit, so only someone who may see
  // the lesson can add to it.
  requireLessonAccess(db, viewer, lessonId);

  db.insert(videoWatchEvents)
    .values({
      userId: currentUserId,
      lessonId,
      eventType,
      positionSeconds,
    })
    .returning()
    .get();

  return { success: true };
}
