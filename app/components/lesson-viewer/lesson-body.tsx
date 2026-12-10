import { Link } from "react-router";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { YouTubePlayer } from "~/components/youtube-player";
import { LessonNote } from "~/components/lesson-viewer/bookmark-and-note";

export function LessonBody({
  course,
  lesson,
  contentHtml,
  canViewContent,
  currentUserId,
  enrolled,
  lastWatchPosition,
  watchProgress,
  autoplay,
  toggleAutoplay,
  canSave,
  note,
}: {
  course: { slug: string };
  lesson: {
    id: number;
    title: string;
    videoUrl: string | null;
    durationMinutes: number | null;
  };
  contentHtml: string | null;
  canViewContent: boolean;
  currentUserId: number | null;
  enrolled: boolean;
  lastWatchPosition: number;
  watchProgress: number;
  autoplay: boolean;
  toggleAutoplay: () => void;
  canSave: boolean;
  note: { body: string; updatedAt: string } | null;
}) {
  return (
    <>
      {/* YouTube Video */}
      {lesson.videoUrl && (
        <YouTubePlayer
          videoUrl={lesson.videoUrl}
          lessonId={lesson.id}
          title={lesson.title}
          startPosition={lastWatchPosition}
          durationMinutes={lesson.durationMinutes}
          watchProgress={watchProgress}
          trackingEnabled={enrolled && !!currentUserId}
          autoplay={autoplay}
          onToggleAutoplay={toggleAutoplay}
        />
      )}

      {/* The Student's private Note, under the video */}
      {canSave && <LessonNote note={note} />}

      {/* Lesson Content */}
      {contentHtml && (
        <div
          className="prose prose-neutral dark:prose-invert mb-8 max-w-none"
          dangerouslySetInnerHTML={{ __html: contentHtml }}
        />
      )}

      {!canViewContent ? (
        <Card className="mb-8">
          <CardContent className="space-y-4 py-12 text-center">
            <p className="text-muted-foreground">
              {currentUserId
                ? "Enroll in this course to watch this lesson."
                : "Sign in and enroll in this course to watch this lesson."}
            </p>
            <Link to={`/courses/${course.slug}`}>
              <Button>View course</Button>
            </Link>
          </CardContent>
        </Card>
      ) : (
        !contentHtml &&
        !lesson.videoUrl && (
          <Card className="mb-8">
            <CardContent className="py-12 text-center text-muted-foreground">
              No content has been added to this lesson yet.
            </CardContent>
          </Card>
        )
      )}
    </>
  );
}
