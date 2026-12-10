import { useState } from "react";
import { Link, useFetcher, useNavigate } from "react-router";
import { toast } from "sonner";
import type { Route } from "./+types/instructor.$courseId.lessons.$lessonId.quiz";
import { requireStaff } from "~/lib/access.server";
import { QuestionType } from "~/db/schema";
import { db } from "~/db";
import { Button } from "~/components/ui/button";
import { ArrowLeft, ArrowRight, Trash2, AlertTriangle } from "lucide-react";
import type { DropResult } from "@hello-pangea/dnd";
import { data, isRouteErrorResponse } from "react-router";
import { z } from "zod";
import { parseFormData, parseParams } from "~/lib/validation";
import {
  getCourseById,
  getModuleById,
  getLessonById,
  getQuizByLessonId,
  getQuizWithQuestions,
  createQuiz,
  deleteQuiz,
  createQuestion,
  createOption,
} from "~/lib/quiz-builder.server";
import type {
  WizardOption,
  WizardQuestion,
  WizardState,
} from "~/components/quiz-builder/wizard-types";
import { StepIndicator } from "~/components/quiz-builder/step-indicator";
import { renderStep1 } from "~/components/quiz-builder/settings-step";
import { renderStep2 } from "~/components/quiz-builder/questions-step";
import { renderStep3 } from "~/components/quiz-builder/answers-step";
import { renderStep4 } from "~/components/quiz-builder/review-step";

const quizParamsSchema = z.object({
  courseId: z.coerce.number().int(),
  lessonId: z.coerce.number().int(),
});

const wizardDataSchema = z.object({
  title: z.string().trim().min(1, "Quiz title is required."),
  passingScore: z.number(),
  questions: z
    .array(
      z.object({
        id: z.string(),
        text: z.string(),
        type: z.nativeEnum(QuestionType),
        options: z.array(
          z.object({
            id: z.string(),
            text: z.string(),
            isCorrect: z.boolean(),
          })
        ),
      })
    )
    .min(1, "At least one question is required."),
});

const quizActionSchema = z.discriminatedUnion("intent", [
  z.object({
    intent: z.literal("save-quiz"),
    wizardData: z.string(),
  }),
  z.object({
    intent: z.literal("delete-quiz"),
  }),
]);

function generateId() {
  return Math.random().toString(36).slice(2, 10);
}

// ─── Meta ───

export function meta({ loaderData }: Route.MetaArgs) {
  const lessonTitle = loaderData?.lesson?.title ?? "Lesson";
  const hasQuiz = !!loaderData?.existingQuiz;
  return [
    {
      title: `${hasQuiz ? "Edit" : "Create"} Quiz: ${lessonTitle} — Cadence`,
    },
  ];
}

// ─── Loader ───

export async function loader({ params, request }: Route.LoaderArgs) {
  const courseId = parseInt(params.courseId, 10);
  if (isNaN(courseId)) {
    throw data("Invalid course ID.", { status: 400 });
  }

  await requireStaff(db, request, courseId);

  const course = getCourseById(courseId);
  if (!course) {
    throw data("Course not found.", { status: 404 });
  }

  const lessonId = parseInt(params.lessonId, 10);
  if (isNaN(lessonId)) {
    throw data("Invalid lesson ID.", { status: 400 });
  }

  const lesson = getLessonById(lessonId);
  if (!lesson) {
    throw data("Lesson not found.", { status: 404 });
  }

  const mod = getModuleById(lesson.moduleId);
  if (!mod || mod.courseId !== courseId) {
    throw data("Lesson not found in this course.", { status: 404 });
  }

  // Load existing quiz if present
  const existingQuizBasic = getQuizByLessonId(lessonId);
  const existingQuiz = existingQuizBasic
    ? getQuizWithQuestions(existingQuizBasic.id)
    : null;

  return { course, lesson, module: mod, existingQuiz };
}

// ─── Action ───

export async function action({ params, request }: Route.ActionArgs) {
  const { courseId, lessonId } = parseParams(params, quizParamsSchema);

  await requireStaff(db, request, courseId);

  const course = getCourseById(courseId);
  if (!course) {
    throw data("Course not found.", { status: 404 });
  }

  const lesson = getLessonById(lessonId);
  if (!lesson) {
    throw data("Lesson not found.", { status: 404 });
  }

  const mod = getModuleById(lesson.moduleId);
  if (!mod || mod.courseId !== courseId) {
    throw data("Lesson not found in this course.", { status: 404 });
  }

  const formData = await request.formData();
  const parsed = parseFormData(formData, quizActionSchema);

  if (!parsed.success) {
    return data(
      { error: Object.values(parsed.errors)[0] ?? "Invalid input." },
      { status: 400 }
    );
  }

  const { intent } = parsed.data;

  if (intent === "save-quiz") {
    let wizardData: z.infer<typeof wizardDataSchema>;
    try {
      const raw = JSON.parse(parsed.data.wizardData);
      const wizardResult = wizardDataSchema.safeParse(raw);
      if (!wizardResult.success) {
        return data({ error: "Invalid quiz data." }, { status: 400 });
      }
      wizardData = wizardResult.data;
    } catch {
      return data({ error: "Invalid quiz data." }, { status: 400 });
    }

    // Delete existing quiz if present
    const existingQuiz = getQuizByLessonId(lessonId);
    if (existingQuiz) {
      deleteQuiz(existingQuiz.id);
    }

    // Create the quiz
    const quiz = createQuiz(
      lessonId,
      wizardData.title.trim(),
      wizardData.passingScore / 100
    );

    // Create questions and options
    for (let qi = 0; qi < wizardData.questions.length; qi++) {
      const q = wizardData.questions[qi];
      const question = createQuestion(quiz.id, q.text.trim(), q.type, qi + 1);

      for (const opt of q.options) {
        createOption(question.id, opt.text.trim(), opt.isCorrect);
      }
    }

    return { success: true };
  }

  if (intent === "delete-quiz") {
    const existingQuiz = getQuizByLessonId(lessonId);
    if (existingQuiz) {
      deleteQuiz(existingQuiz.id);
    }
    return { success: true, deleted: true };
  }

  throw data("Invalid action.", { status: 400 });
}

// ─── Component ───

export default function QuizBuilderWizard({
  loaderData,
}: Route.ComponentProps) {
  const { course, lesson, module: mod, existingQuiz } = loaderData;
  const fetcher = useFetcher();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);

  // Initialize wizard state from existing quiz or defaults
  const [wizard, setWizard] = useState<WizardState>(() => {
    if (existingQuiz) {
      return {
        title: existingQuiz.title,
        passingScore: Math.round(existingQuiz.passingScore * 100),
        questions: existingQuiz.questions.map((q) => ({
          id: generateId(),
          text: q.questionText,
          type: q.questionType as QuestionType,
          options: q.options.map((o) => ({
            id: generateId(),
            text: o.optionText,
            isCorrect: o.isCorrect,
          })),
        })),
      };
    }
    return {
      title: "",
      passingScore: 70,
      questions: [],
    };
  });

  const isEditing = !!existingQuiz;

  // Toast on success
  const fetcherData = fetcher.data as
    | { success?: boolean; deleted?: boolean; error?: string }
    | undefined;

  if (fetcher.state === "idle" && fetcherData?.success) {
    if (fetcherData.deleted) {
      toast.success("Quiz deleted.");
      navigate(`/instructor/${course.id}/lessons/${lesson.id}`);
    } else {
      toast.success("Quiz saved.");
      navigate(`/instructor/${course.id}/lessons/${lesson.id}`);
    }
  }

  // ─── Step 2: Questions ───
  function addQuestion() {
    setWizard((prev) => ({
      ...prev,
      questions: [
        ...prev.questions,
        {
          id: generateId(),
          text: "",
          type: QuestionType.MultipleChoice,
          options: [
            { id: generateId(), text: "", isCorrect: true },
            { id: generateId(), text: "", isCorrect: false },
          ],
        },
      ],
    }));
  }

  function removeQuestion(questionId: string) {
    setWizard((prev) => ({
      ...prev,
      questions: prev.questions.filter((q) => q.id !== questionId),
    }));
  }

  function updateQuestion(
    questionId: string,
    updates: Partial<WizardQuestion>
  ) {
    setWizard((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => {
        if (q.id !== questionId) return q;
        const updated = { ...q, ...updates };
        // When switching to TrueFalse, reset options to True/False
        if (
          updates.type === QuestionType.TrueFalse &&
          q.type !== QuestionType.TrueFalse
        ) {
          updated.options = [
            { id: generateId(), text: "True", isCorrect: true },
            { id: generateId(), text: "False", isCorrect: false },
          ];
        }
        // When switching to MultipleChoice from TrueFalse, add blank options
        if (
          updates.type === QuestionType.MultipleChoice &&
          q.type !== QuestionType.MultipleChoice
        ) {
          updated.options = [
            { id: generateId(), text: "", isCorrect: true },
            { id: generateId(), text: "", isCorrect: false },
          ];
        }
        return updated;
      }),
    }));
  }

  function handleQuestionDragEnd(result: DropResult) {
    if (!result.destination) return;
    const fromIndex = result.source.index;
    const toIndex = result.destination.index;
    if (fromIndex === toIndex) return;

    setWizard((prev) => {
      const reordered = [...prev.questions];
      const [moved] = reordered.splice(fromIndex, 1);
      reordered.splice(toIndex, 0, moved);
      return { ...prev, questions: reordered };
    });
  }

  // ─── Step 3: Answers ───
  function addOption(questionId: string) {
    setWizard((prev) => ({
      ...prev,
      questions: prev.questions.map((q) =>
        q.id === questionId
          ? {
              ...q,
              options: [
                ...q.options,
                { id: generateId(), text: "", isCorrect: false },
              ],
            }
          : q
      ),
    }));
  }

  function removeOption(questionId: string, optionId: string) {
    setWizard((prev) => ({
      ...prev,
      questions: prev.questions.map((q) =>
        q.id === questionId
          ? { ...q, options: q.options.filter((o) => o.id !== optionId) }
          : q
      ),
    }));
  }

  function updateOption(
    questionId: string,
    optionId: string,
    updates: Partial<WizardOption>
  ) {
    setWizard((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => {
        if (q.id !== questionId) return q;
        return {
          ...q,
          options: q.options.map((o) => {
            if (o.id !== optionId) return o;
            return { ...o, ...updates };
          }),
        };
      }),
    }));
  }

  function setCorrectOption(questionId: string, optionId: string) {
    setWizard((prev) => ({
      ...prev,
      questions: prev.questions.map((q) => {
        if (q.id !== questionId) return q;
        return {
          ...q,
          options: q.options.map((o) => ({
            ...o,
            isCorrect: o.id === optionId,
          })),
        };
      }),
    }));
  }

  // ─── Navigation ───
  function canGoNext() {
    if (step === 1) return wizard.title.trim().length > 0;
    if (step === 2) return wizard.questions.length > 0;
    if (step === 3) return true;
    return false;
  }

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      {/* Breadcrumb */}
      <nav className="mb-6 text-sm text-muted-foreground">
        <Link to="/instructor" className="hover:text-foreground">
          My Courses
        </Link>
        <span className="mx-2">/</span>
        <Link to={`/instructor/${course.id}`} className="hover:text-foreground">
          {course.title}
        </Link>
        <span className="mx-2">/</span>
        <Link
          to={`/instructor/${course.id}/lessons/${lesson.id}`}
          className="hover:text-foreground"
        >
          {lesson.title}
        </Link>
        <span className="mx-2">/</span>
        <span className="text-foreground">
          {isEditing ? "Edit Quiz" : "Create Quiz"}
        </span>
      </nav>

      <Link
        to={`/instructor/${course.id}/lessons/${lesson.id}`}
        className="mb-4 inline-flex items-center text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="mr-1 size-4" />
        Back to Lesson Editor
      </Link>

      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">
            {isEditing ? "Edit Quiz" : "Create Quiz"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Lesson: {lesson.title}
          </p>
        </div>
        {isEditing && (
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive"
            onClick={() => {
              if (
                confirm(
                  "Are you sure you want to delete this quiz? All student attempts will be lost."
                )
              ) {
                fetcher.submit({ intent: "delete-quiz" }, { method: "post" });
              }
            }}
          >
            <Trash2 className="mr-1.5 size-4" />
            Delete Quiz
          </Button>
        )}
      </div>

      {/* Step indicator */}
      <StepIndicator currentStep={step} onStepClick={setStep} />

      {/* Step content */}
      {step === 1 && renderStep1({ wizard, setWizard })}
      {step === 2 &&
        renderStep2({
          wizard,
          addQuestion,
          removeQuestion,
          updateQuestion,
          handleQuestionDragEnd,
        })}
      {step === 3 &&
        renderStep3({
          wizard,
          addOption,
          removeOption,
          updateOption,
          setCorrectOption,
        })}
      {step === 4 && renderStep4({ wizard, fetcher, isEditing, fetcherData })}

      {/* Step navigation */}
      <div className="mt-6 flex items-center justify-between">
        <Button
          variant="outline"
          onClick={() => setStep((s) => s - 1)}
          disabled={step === 1}
        >
          <ArrowLeft className="mr-1.5 size-4" />
          Previous
        </Button>
        {step < 4 && (
          <Button onClick={() => setStep((s) => s + 1)} disabled={!canGoNext()}>
            Next
            <ArrowRight className="ml-1.5 size-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  let title = "Something went wrong";
  let message = "An unexpected error occurred while loading the quiz builder.";

  if (isRouteErrorResponse(error)) {
    if (error.status === 404) {
      title = "Not found";
      message = "The quiz, lesson, or course you're looking for doesn't exist.";
    } else if (error.status === 401) {
      title = "Sign in required";
      message =
        typeof error.data === "string"
          ? error.data
          : "Please select a user from the DevUI panel.";
    } else if (error.status === 403) {
      title = "Access denied";
      message =
        typeof error.data === "string"
          ? error.data
          : "You don't have permission to access this page.";
    } else {
      title = `Error ${error.status}`;
      message = typeof error.data === "string" ? error.data : error.statusText;
    }
  }

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="text-center">
        <AlertTriangle className="mx-auto mb-4 size-12 text-muted-foreground" />
        <h1 className="mb-2 text-2xl font-bold">{title}</h1>
        <p className="mb-6 text-muted-foreground">{message}</p>
        <div className="flex items-center justify-center gap-3">
          <Link to="/instructor">
            <Button variant="outline">My Courses</Button>
          </Link>
          <Link to="/">
            <Button>Go Home</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
