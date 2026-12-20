import { useEffect } from "react";
import { useFetcher, useNavigate } from "react-router";
import type { Route } from "./+types/courses.$slug.lessons.$lessonId";
import { identity } from "~/lib/identity.server";
import { getAccess, requireContentAccess } from "~/lib/access.server";
import { CommentThread } from "~/components/comment-thread";
import { postComment } from "~/lib/discussions.server";
import { db } from "~/db";
import { LessonProgressStatus } from "~/db/schema";
import {
  canBookmarkAndNote,
  getNote,
  isBookmarked,
  noteBodySchema,
  saveNote,
  toggleBookmark,
} from "~/lib/bookmarks-notes.server";
import { MAX_NOTE_LENGTH } from "~/modules/note-editor";
import { renderMarkdown } from "~/lib/markdown.server";
import { data, isRouteErrorResponse } from "react-router";
import { z } from "zod";
import { parseFormData, parseParams } from "~/lib/validation";
import {
  getCourseBySlug,
  getCourseWithDetails,
  getLessonById,
  getModuleById,
  getUserById,
  getLessonProgress,
  getLessonProgressForCourse,
  markLessonComplete,
  markLessonInProgress,
  getLastWatchPosition,
  calculateWatchProgress,
  flattenCourseLessons,
} from "~/lib/lesson-viewer.server";
import {
  getCommentById,
  getLessonThread,
  updateComment,
  deleteComment,
  renderThread,
  createCommentSchema,
  deleteCommentSchema,
  editCommentSchema,
} from "~/lib/lesson-comments.server";
import {
  getQuizByLessonId,
  getQuizWithQuestions,
  getBestAttempt,
  computeResult,
} from "~/lib/lesson-quiz.server";
import { useAutoplay } from "~/components/lesson-viewer/use-autoplay";
import { CurriculumSidebar } from "~/components/lesson-viewer/curriculum-sidebar";
import { QuizSection } from "~/components/lesson-viewer/quiz-section";
import { PppBlockedNotice } from "~/components/lesson-viewer/ppp-blocked-notice";
import {
  LessonBreadcrumb,
  LessonNavigation,
} from "~/components/lesson-viewer/lesson-navigation";
import { MarkComplete } from "~/components/lesson-viewer/mark-complete";
import { LessonHeader } from "~/components/lesson-viewer/lesson-header";
import { LessonError } from "~/components/lesson-viewer/lesson-error";
import { LessonBody } from "~/components/lesson-viewer/lesson-body";
import { LessonNote } from "~/components/lesson-viewer/bookmark-and-note";

const lessonParamsSchema = z.object({
  slug: z.string().min(1),
  lessonId: z.coerce.number().int(),
});

const saveNoteSchema = z.object({ body: noteBodySchema });

export function meta({ loaderData }: Route.MetaArgs) {
  const title = loaderData?.lesson?.title ?? "Lesson";
  const courseTitle = loaderData?.course?.title ?? "Course";
  return [{ title: `${title} — ${courseTitle} — Cadence` }];
}

export async function loader({ params, request }: Route.LoaderArgs) {
  const slug = params.slug;
  const lessonId = Number(params.lessonId);

  if (isNaN(lessonId)) {
    throw data("Invalid lesson ID", { status: 400 });
  }

  const course = getCourseBySlug(slug);
  if (!course) {
    throw data("Course not found", { status: 404 });
  }

  const courseWithDetails = getCourseWithDetails(course.id);
  if (!courseWithDetails) {
    throw data("Course not found", { status: 404 });
  }

  const lesson = getLessonById(lessonId);
  if (!lesson) {
    throw data("Lesson not found", { status: 404 });
  }

  const mod = getModuleById(lesson.moduleId);
  if (!mod) {
    throw data("Module not found", { status: 404 });
  }

  // Verify lesson belongs to this course
  if (mod.courseId !== course.id) {
    throw data("Lesson not found in this course", { status: 404 });
  }

  const access = await getAccess(db, request, course.id);
  const currentUserId = access.userId;
  const enrolled = access.enrolled;
  let lessonStatus: string | null = null;
  let lastWatchPosition = 0;
  let watchProgress = 0;
  let lessonProgressMap: Record<number, string> = {};

  if (currentUserId) {
    if (enrolled && access.canViewContent) {
      // Mark lesson as in-progress when viewed
      markLessonInProgress(currentUserId, lessonId);
      const progress = getLessonProgress(currentUserId, lessonId);
      lessonStatus = progress?.status ?? null;

      // Get progress for all lessons in course (for curriculum sidebar)
      const progressRecords = getLessonProgressForCourse(
        currentUserId,
        course.id
      );
      for (const record of progressRecords) {
        lessonProgressMap[record.lessonId] = record.status;
      }

      // Get video watch state for resume and progress display
      if (lesson.videoUrl) {
        lastWatchPosition = getLastWatchPosition(currentUserId, lessonId);
        const videoDurationSeconds = (lesson.durationMinutes ?? 0) * 60;
        if (videoDurationSeconds > 0) {
          watchProgress = calculateWatchProgress(
            currentUserId,
            lessonId,
            videoDurationSeconds
          );
        }
      }
    }
  }

  // PPP Access Guard — resolved by getAccess, which treats a blocked user as
  // having no access to the course's content at all.
  const { pppBlocked, pppBlockedCountry, pppPurchaseCountry, canViewContent } =
    access;

  // Comments are confidential to the course: only people who can read the
  // lesson can read the discussion on it.
  const instructor = getUserById(course.instructorId);
  const comments = canViewContent
    ? await renderThread(getLessonThread(lessonId))
    : [];

  // The Student's own Bookmark and Note on this Lesson. Only a Student taking
  // the Course gets them: not a signed-out visitor, and not staff whose
  // access comes from running the Course.
  const canSave = currentUserId !== null && canBookmarkAndNote(access);
  const bookmarked = canSave && isBookmarked(db, currentUserId, lessonId);
  const note = canSave ? getNote(db, currentUserId, lessonId) : undefined;

  // Lesson bodies aren't a free preview: anyone who can't see the course's
  // content gets the title and a paywall, never the body, video or quiz.
  const contentHtml =
    canViewContent && lesson.content
      ? await renderMarkdown(lesson.content)
      : null;

  // Build prev/next navigation
  const allLessons = flattenCourseLessons(courseWithDetails);
  const currentIndex = allLessons.findIndex((l) => l.id === lessonId);
  const prevLesson = currentIndex > 0 ? allLessons[currentIndex - 1] : null;
  const nextLesson =
    currentIndex < allLessons.length - 1 ? allLessons[currentIndex + 1] : null;

  // Check for quiz attached to this lesson
  const quizRecord = canViewContent ? getQuizByLessonId(lessonId) : undefined;
  let quiz: {
    id: number;
    title: string;
    passingScore: number;
    questions: Array<{
      id: number;
      questionText: string;
      questionType: string;
      position: number;
      options: Array<{ id: number; optionText: string }>;
    }>;
  } | null = null;
  let bestAttempt: { score: number; passed: boolean } | null = null;

  if (quizRecord) {
    const quizData = getQuizWithQuestions(quizRecord.id);
    if (quizData) {
      // Strip isCorrect from options so answers aren't leaked to the client
      quiz = {
        id: quizData.id,
        title: quizData.title,
        passingScore: quizData.passingScore,
        questions: quizData.questions.map((q) => ({
          id: q.id,
          questionText: q.questionText,
          questionType: q.questionType,
          position: q.position,
          options: q.options.map((o) => ({
            id: o.id,
            optionText: o.optionText,
          })),
        })),
      };
    }

    if (currentUserId) {
      const best = getBestAttempt(currentUserId, quizRecord.id);
      if (best) {
        bestAttempt = { score: best.score, passed: best.passed };
      }
    }
  }

  return {
    course: {
      id: courseWithDetails.id,
      title: courseWithDetails.title,
      slug: courseWithDetails.slug,
    },
    curriculum: courseWithDetails.modules.map((m) => ({
      id: m.id,
      title: m.title,
      lessons: m.lessons.map((l) => ({
        id: l.id,
        title: l.title,
      })),
    })),
    module: {
      id: mod.id,
      title: mod.title,
    },
    lesson: canViewContent
      ? lesson
      : { ...lesson, content: null, videoUrl: null, githubRepoUrl: null },
    contentHtml,
    lessonStatus,
    enrolled,
    currentUserId,
    prevLesson,
    nextLesson,
    quiz,
    bestAttempt,
    lastWatchPosition,
    watchProgress,
    lessonProgressMap,
    pppBlocked,
    pppBlockedCountry,
    pppPurchaseCountry,
    comments,
    canViewContent,
    canModerate: access.isStaff,
    instructorName: instructor?.name ?? "your instructor",
    canSave,
    bookmarked,
    note: note ?? null,
  };
}

function requireLessonInCourse(lessonId: number, courseId: number) {
  const lesson = getLessonById(lessonId);
  if (!lesson || getModuleById(lesson.moduleId)?.courseId !== courseId) {
    throw data("Lesson not found in this course", { status: 404 });
  }
}

export async function action({ params, request }: Route.ActionArgs) {
  const { slug, lessonId } = parseParams(params, lessonParamsSchema);

  const course = getCourseBySlug(slug);
  if (!course) {
    throw data("Course not found", { status: 404 });
  }

  const currentUserId = await identity.currentUserId(request);
  if (!currentUserId) {
    throw data("You must be logged in", { status: 401 });
  }

  const formData = await request.formData();
  const intent = formData.get("intent");

  // Comment intents re-check access here rather than relying on the loader —
  // loader guards don't protect actions.
  if (
    intent === "create-comment" ||
    intent === "edit-comment" ||
    intent === "delete-comment"
  ) {
    const access = await requireContentAccess(db, request, course.id);

    try {
      if (intent === "create-comment") {
        const parsed = parseFormData(formData, createCommentSchema);
        if (!parsed.success) {
          return { ok: false, error: "Enter a comment before posting." };
        }
        const result = postComment(
          db,
          currentUserId,
          lessonId,
          parsed.data.parentId ?? null,
          parsed.data.body,
          new Date()
        );
        if (!result.ok) {
          return { ok: false, error: result.error };
        }
        return { ok: true };
      }

      if (intent === "edit-comment") {
        const parsed = parseFormData(formData, editCommentSchema);
        if (!parsed.success) {
          return { ok: false, error: "Enter a comment before saving." };
        }
        // Scope the id to this lesson so a comment elsewhere can't be reached
        // by posting its id to this route.
        const existing = getCommentById(parsed.data.commentId);
        if (!existing || existing.lessonId !== lessonId) {
          throw data("Comment not found", { status: 404 });
        }
        updateComment(parsed.data.commentId, currentUserId, parsed.data.body);
        return { ok: true };
      }

      const parsed = parseFormData(formData, deleteCommentSchema);
      if (!parsed.success) {
        return { ok: false, error: "Could not delete that comment." };
      }
      const existing = getCommentById(parsed.data.commentId);
      if (!existing || existing.lessonId !== lessonId) {
        throw data("Comment not found", { status: 404 });
      }
      deleteComment(parsed.data.commentId, currentUserId, access.isStaff);
      return { ok: true };
    } catch (error) {
      // Service validation failures are user-correctable; anything thrown as a
      // Response (404 above) should keep bubbling.
      if (error instanceof Error) {
        return { ok: false, error: error.message };
      }
      throw error;
    }
  }

  // Bookmarks and Notes take the same content-access bar as the discussion,
  // checked here because loader guards don't protect actions, and only for a
  // Student taking the Course.
  if (intent === "toggle-bookmark" || intent === "save-note") {
    const access = await requireContentAccess(db, request, course.id);
    if (!canBookmarkAndNote(access)) {
      throw data("Bookmarks and Notes are for Students taking this course.", {
        status: 403,
      });
    }
    requireLessonInCourse(lessonId, course.id);

    if (intent === "toggle-bookmark") {
      return {
        ok: true,
        bookmarked: toggleBookmark(db, currentUserId, lessonId, new Date()),
      };
    }

    const parsed = parseFormData(formData, saveNoteSchema);
    if (!parsed.success) {
      return {
        ok: false,
        error:
          parsed.errors.body ??
          `A note can be at most ${MAX_NOTE_LENGTH.toLocaleString("en")} characters.`,
      };
    }
    return saveNote(db, currentUserId, lessonId, parsed.data.body, new Date());
  }

  // Progress and quiz scores take the same bar as reading the lesson, checked
  // here because loader guards don't protect actions.
  if (intent === "mark-complete" || intent === "submit-quiz") {
    await requireContentAccess(db, request, course.id);
    requireLessonInCourse(lessonId, course.id);
  }

  if (intent === "mark-complete") {
    markLessonComplete(currentUserId, lessonId);
    return { success: true };
  }

  if (intent === "submit-quiz") {
    const quizId = Number(formData.get("quizId"));
    if (isNaN(quizId)) {
      throw data("Invalid quiz ID", { status: 400 });
    }
    // Scoring reveals the correct answers, so the quiz must be this lesson's.
    if (getQuizByLessonId(lessonId)?.id !== quizId) {
      throw data("Quiz not found on this lesson", { status: 404 });
    }

    // Collect answers: form fields named "question-{questionId}" with value = optionId
    const selectedAnswers: Record<number, number> = {};
    for (const [key, value] of formData.entries()) {
      if (key.startsWith("question-")) {
        const questionId = Number(key.replace("question-", ""));
        const optionId = Number(value);
        if (!isNaN(questionId) && !isNaN(optionId)) {
          selectedAnswers[questionId] = optionId;
        }
      }
    }

    const result = computeResult(currentUserId, quizId, selectedAnswers);
    if (!result) {
      throw data("Failed to score quiz", { status: 500 });
    }

    return { quizResult: result };
  }

  throw data("Invalid action", { status: 400 });
}

export default function LessonViewer({ loaderData }: Route.ComponentProps) {
  const {
    course,
    curriculum,
    module: mod,
    lesson,
    contentHtml,
    lessonStatus,
    enrolled,
    currentUserId,
    prevLesson,
    nextLesson,
    quiz,
    bestAttempt,
    lastWatchPosition,
    watchProgress,
    lessonProgressMap,
    pppBlocked,
    pppBlockedCountry,
    pppPurchaseCountry,
    comments,
    canViewContent,
    canModerate,
    instructorName,
    canSave,
    bookmarked,
    note,
  } = loaderData;
  const [autoplay, toggleAutoplay] = useAutoplay();
  const fetcher = useFetcher({ key: `mark-complete-${lesson.id}` });
  const quizFetcher = useFetcher({ key: `quiz-${lesson.id}` });
  const navigate = useNavigate();

  const isMarking =
    fetcher.state !== "idle" &&
    fetcher.formData?.get("intent") === "mark-complete";

  const justCompleted = fetcher.data?.success;

  const isCompleted =
    lessonStatus === LessonProgressStatus.Completed || justCompleted;

  // Navigate to next lesson after marking complete
  useEffect(() => {
    if (justCompleted && nextLesson) {
      navigate(`/courses/${course.slug}/lessons/${nextLesson.id}`);
    }
  }, [justCompleted, nextLesson, course.slug, navigate]);

  const quizResult = quizFetcher.data?.quizResult ?? null;
  const isSubmittingQuiz = quizFetcher.state !== "idle";

  if (pppBlocked) {
    return (
      <PppBlockedNotice
        course={course}
        pppPurchaseCountry={pppPurchaseCountry}
        pppBlockedCountry={pppBlockedCountry}
      />
    );
  }

  return (
    <div className="flex">
      {/* Curriculum Sidebar */}
      <CurriculumSidebar
        course={course}
        curriculum={curriculum}
        currentLessonId={lesson.id}
        lessonProgressMap={lessonProgressMap}
        enrolled={enrolled}
      />

      <div className="flex-1 p-6 lg:p-8">
        {/* Breadcrumb */}
        <LessonBreadcrumb course={course} mod={mod} lesson={lesson} />

        <div className="mx-auto max-w-4xl">
          {/* Lesson Title */}
          <LessonHeader
            lesson={lesson}
            canSave={canSave}
            bookmarked={bookmarked}
          />

          <LessonBody
            course={course}
            lesson={lesson}
            contentHtml={contentHtml}
            canViewContent={canViewContent}
            currentUserId={currentUserId}
            enrolled={enrolled}
            lastWatchPosition={lastWatchPosition}
            watchProgress={watchProgress}
            autoplay={autoplay}
            toggleAutoplay={toggleAutoplay}
          />

          {/* Quiz Section */}
          {quiz && enrolled && currentUserId && (
            <QuizSection
              quiz={quiz}
              bestAttempt={bestAttempt}
              quizResult={quizResult}
              quizFetcher={quizFetcher}
              isSubmitting={isSubmittingQuiz}
            />
          )}

          {/* Mark Complete / Up Next */}
          {enrolled && currentUserId && (
            <MarkComplete
              course={course}
              nextLesson={nextLesson}
              isCompleted={isCompleted}
              isMarking={isMarking}
              fetcher={fetcher}
            />
          )}

          {/* The Student's private Note sits beside the discussion: both are
              where they respond to the lesson they just watched. Keyed by
              lesson so the draft resets on navigating to the next one. */}
          {canSave && <LessonNote key={lesson.id} note={note} />}

          {/* Questions & Discussion — confidential to people with access */}
          {canViewContent && (
            <CommentThread
              comments={comments}
              currentUserId={currentUserId}
              canModerate={canModerate}
              canPost
              instructorName={instructorName}
            />
          )}

          {/* Prev/Next Navigation */}
          <LessonNavigation
            course={course}
            prevLesson={prevLesson}
            nextLesson={nextLesson}
          />
        </div>
      </div>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred while loading this lesson.";

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      title = "Lesson not found";
      message =
        "The lesson you're looking for doesn't exist or may have been removed.";
    } else if (error.status === 401) {
      title = "Sign in required";
      message =
        typeof error.data === "string"
          ? error.data
          : "Please select a user from the DevUI panel.";
    } else {
      title = `Error ${error.status}`;
      message = typeof error.data === "string" ? error.data : error.statusText;
    }
  }

  return <LessonError title={title} message={message} />;
}
