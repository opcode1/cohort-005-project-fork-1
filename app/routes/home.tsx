import { Link } from "react-router";
import { useState, useEffect } from "react";
import type { Route } from "./+types/home";
import { Button } from "~/components/ui/button";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from "~/components/ui/card";
import { CourseStatus } from "~/db/schema";
import {
  BookOpen,
  GraduationCap,
  ArrowRight,
  User,
  Moon,
  Sun,
  Sparkles,
  CheckCircle2,
  Layers,
  ListChecks,
  LineChart,
  NotebookPen,
  MessagesSquare,
  Globe,
} from "lucide-react";
import { CourseImage } from "~/components/course-image";
import { DevUI } from "~/components/dev-ui";
import { identity } from "~/lib/identity.server";
import { getCountryTierInfo, COUNTRIES } from "~/lib/ppp";
import { REFUND_WINDOW_DAYS } from "~/lib/refund-rules";
import { eq, like, and, or, sql } from "drizzle-orm";
import { db } from "~/db";
import { courses, categories, users, modules, lessons } from "~/db/schema";

function getAllUsers() {
  return db.select().from(users).all();
}

function getUserById(id: number) {
  return db.select().from(users).where(eq(users.id, id)).get();
}

function getAllCategories() {
  return db.select().from(categories).orderBy(categories.name).all();
}

function buildCourseQuery(
  search: string | null,
  category: string | null,
  status: CourseStatus | null,
  sortBy: string | null,
  limit: number,
  offset: number
) {
  const conditions = [];

  if (status) {
    conditions.push(eq(courses.status, status));
  }

  if (search) {
    const term = `%${search}%`;
    conditions.push(
      or(like(courses.title, term), like(courses.description, term))!
    );
  }

  const query = db
    .select({
      id: courses.id,
      title: courses.title,
      slug: courses.slug,
      description: courses.description,
      salesCopy: courses.salesCopy,
      instructorId: courses.instructorId,
      categoryId: courses.categoryId,
      status: courses.status,
      coverImageUrl: courses.coverImageUrl,
      price: courses.price,
      pppEnabled: courses.pppEnabled,
      createdAt: courses.createdAt,
      updatedAt: courses.updatedAt,
      instructorName: users.name,
      instructorAvatarUrl: users.avatarUrl,
      categoryName: categories.name,
    })
    .from(courses)
    .innerJoin(users, eq(courses.instructorId, users.id))
    .innerJoin(categories, eq(courses.categoryId, categories.id));

  if (category) {
    conditions.push(eq(categories.slug, category));
  }

  const filtered =
    conditions.length > 0 ? query.where(and(...conditions)) : query;

  const sorted =
    sortBy === "title"
      ? filtered.orderBy(courses.title)
      : sortBy === "oldest"
        ? filtered.orderBy(courses.createdAt)
        : filtered.orderBy(sql`${courses.createdAt} DESC`);

  return sorted.limit(limit).offset(offset).all();
}

function getLessonCountForCourse(courseId: number) {
  const courseModules = db
    .select({ id: modules.id })
    .from(modules)
    .where(eq(modules.courseId, courseId))
    .all();

  if (courseModules.length === 0) return 0;

  const count = db
    .select({ count: sql<number>`count(*)` })
    .from(lessons)
    .where(or(...courseModules.map((m) => eq(lessons.moduleId, m.id)))!)
    .get();

  return count?.count ?? 0;
}

const HERO_CARD_POSITIONS = [
  "top-0 left-0 z-30 -rotate-3",
  "top-36 right-0 z-20 rotate-3",
  "bottom-0 left-12 z-10 -rotate-1",
];

const FEATURES = [
  {
    icon: Layers,
    title: "Structured modules",
    description:
      "Each course is broken into modules and bite-sized lessons, so you always know what's next.",
  },
  {
    icon: ListChecks,
    title: "Quizzes that check your understanding",
    description:
      "Test yourself as you go and find the gaps before they slow you down.",
  },
  {
    icon: LineChart,
    title: "Progress you can see",
    description:
      "Continue learning from your dashboard and watch each course fill in as you complete lessons.",
  },
  {
    icon: NotebookPen,
    title: "Your private notes",
    description:
      "Keep notes beside every lesson and bookmark the ones you want to come back to.",
  },
  {
    icon: MessagesSquare,
    title: "Ask the instructor",
    description:
      "Stuck on a lesson? Join the discussion and get answers from the people who wrote it.",
  },
  {
    icon: Globe,
    title: "Fair regional pricing",
    description:
      "Courses with regional pricing adjust to where you live, so they are within reach wherever you are.",
  },
];

export function meta() {
  return [
    { title: "Cadence — Learn at your own pace" },
    {
      name: "description",
      content:
        "A modern course platform for developers. Browse courses, track your progress, and learn at your own pace.",
    },
  ];
}

export async function loader({ request }: Route.LoaderArgs) {
  const courses = buildCourseQuery(
    null,
    null,
    CourseStatus.Published,
    "newest",
    50,
    0
  );
  const featured = courses.slice(0, 3).map((course) => ({
    ...course,
    lessonCount: getLessonCountForCourse(course.id),
  }));
  const categories = getAllCategories();
  const users = getAllUsers();
  const currentUserId = await identity.currentUserId(request);
  const currentUser = currentUserId ? getUserById(currentUserId) : null;
  const devCountry = await identity.devCountry(request);
  const countryTierInfo = getCountryTierInfo(devCountry);

  return {
    featuredCourses: featured,
    totalCourses: courses.length,
    totalCategories: categories.length,
    // The DevUI's user switch lists everyone, so only send it with dev tools.
    devTools: identity.devTools,
    users: identity.devTools
      ? users.map((u) => ({ id: u.id, name: u.name, role: u.role }))
      : [],
    currentUser: currentUser
      ? { id: currentUser.id, name: currentUser.name, role: currentUser.role }
      : null,
    devCountry,
    countryTierInfo,
    countries: COUNTRIES,
  };
}

export default function Home({ loaderData }: Route.ComponentProps) {
  const {
    featuredCourses,
    totalCourses,
    totalCategories,
    devTools,
    users,
    currentUser,
    devCountry,
    countryTierInfo,
    countries,
  } = loaderData;
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    setIsDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggleDarkMode() {
    const next = !isDark;
    setIsDark(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("cadence-theme", next ? "dark" : "light");
    } catch {}
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Link
            to="/"
            className="flex items-center gap-2 text-xl font-bold tracking-tight"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <GraduationCap className="size-4" />
            </span>
            Cadence
          </Link>
          <nav className="flex items-center gap-3 sm:gap-6">
            <Link
              to="/courses"
              className="hidden text-sm font-medium text-muted-foreground transition-colors hover:text-foreground sm:inline"
            >
              Courses
            </Link>
            <button
              onClick={toggleDarkMode}
              className="rounded-md p-2 text-muted-foreground transition-colors hover:text-foreground"
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? (
                <Sun className="size-4" />
              ) : (
                <Moon className="size-4" />
              )}
            </button>
            {currentUser ? (
              <Button asChild size="sm">
                <Link to="/dashboard">Dashboard</Link>
              </Button>
            ) : (
              <>
                <Link
                  to="/login"
                  className="whitespace-nowrap text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  Log In
                </Link>
                <Button asChild size="sm">
                  <Link to="/signup">Sign Up</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <section className="relative overflow-hidden">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 right-[-10%] size-[36rem] rounded-full bg-gradient-to-br from-violet-500/25 via-sky-400/20 to-emerald-400/20 blur-3xl"
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-16 px-6 pt-20 pb-24 lg:grid-cols-[1.1fr_1fr] lg:pt-28">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full border border-border bg-background/70 px-3 py-1 text-xs font-medium text-muted-foreground">
              <Sparkles className="size-3.5 text-violet-500" />
              {totalCourses} courses across {totalCategories} categories
            </span>
            <h1 className="mt-6 text-5xl font-bold tracking-tight sm:text-6xl lg:text-7xl">
              Learn to code,
              <br />
              <span className="bg-gradient-to-r from-violet-600 via-sky-500 to-emerald-500 bg-clip-text text-transparent">
                at your own pace
              </span>
            </h1>
            <p className="mt-6 max-w-xl text-lg text-muted-foreground">
              Structured courses built by experienced instructors. Track your
              progress, take quizzes, and build real-world skills.
            </p>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link to="/courses">
                  Browse Courses
                  <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
              {currentUser ? (
                <Button asChild size="lg" variant="outline">
                  <Link to="/dashboard">Go to your dashboard</Link>
                </Button>
              ) : (
                <Button asChild size="lg" variant="outline">
                  <Link to="/signup">Create a free account</Link>
                </Button>
              )}
            </div>
            <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-sm text-muted-foreground">
              {[
                "Self-paced, no deadlines",
                `${REFUND_WINDOW_DAYS}-day refund window`,
                "Fair regional pricing",
              ].map((promise) => (
                <li key={promise} className="flex items-center gap-2">
                  <CheckCircle2 className="size-4 text-emerald-500" />
                  {promise}
                </li>
              ))}
            </ul>
          </div>

          {featuredCourses.length > 0 && (
            <div className="relative hidden lg:block" aria-hidden>
              <div className="relative mx-auto h-[34rem] w-full max-w-md">
                {featuredCourses.map((course, index) => (
                  <div
                    key={course.id}
                    className={`absolute w-72 overflow-hidden rounded-2xl border border-border bg-card shadow-xl ${HERO_CARD_POSITIONS[index]}`}
                  >
                    <CourseImage
                      src={course.coverImageUrl}
                      alt=""
                      className="aspect-video w-full object-cover"
                    />
                    <div className="p-4">
                      <p className="text-xs font-medium text-muted-foreground">
                        {course.categoryName}
                      </p>
                      <p className="mt-1 font-semibold leading-snug">
                        {course.title}
                      </p>
                      <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                        <BookOpen className="size-3" />
                        {course.lessonCount} lessons
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section className="border-y border-border bg-muted/40 py-24">
        <div className="mx-auto max-w-6xl px-6">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
              What you get
            </p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
              Everything you need to actually finish a course
            </h2>
            <p className="mt-4 text-muted-foreground">
              Not a pile of videos. Every course is a guided path with the tools
              to keep you moving and the support to get you unstuck.
            </p>
          </div>
          <div className="mt-14 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <div key={title}>
                <div className="flex size-11 items-center justify-center rounded-xl bg-background shadow-sm ring-1 ring-border">
                  <Icon className="size-5 text-violet-600 dark:text-violet-400" />
                </div>
                <h3 className="mt-5 font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                  {description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {featuredCourses.length > 0 && (
        <section className="mx-auto max-w-6xl px-6 py-24">
          <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">
                Start here
              </p>
              <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
                Featured Courses
              </h2>
              <p className="mt-2 text-muted-foreground">
                Start learning with our most popular courses
              </p>
            </div>
            <Button asChild variant="outline">
              <Link to="/courses">
                View all {totalCourses} courses
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {featuredCourses.map((course) => (
              <Link
                key={course.id}
                to={`/courses/${course.slug}`}
                className="group"
              >
                <Card className="h-full overflow-hidden pt-0 transition-all group-hover:-translate-y-1 group-hover:shadow-lg">
                  <CourseImage
                    src={course.coverImageUrl}
                    alt={course.title}
                    className="aspect-video w-full object-cover"
                  />
                  <CardHeader>
                    <p className="text-xs font-medium text-muted-foreground">
                      {course.categoryName}
                    </p>
                    <h3 className="font-semibold leading-snug group-hover:text-primary">
                      {course.title}
                    </h3>
                  </CardHeader>
                  <CardContent>
                    <p className="line-clamp-2 text-sm text-muted-foreground">
                      {course.description}
                    </p>
                  </CardContent>
                  <CardFooter className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <User className="size-3" />
                      {course.instructorName ?? "Instructor"}
                    </span>
                    <span className="flex items-center gap-1">
                      <BookOpen className="size-3" />
                      {course.lessonCount} lessons
                    </span>
                  </CardFooter>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="mx-auto max-w-6xl px-6 pb-24">
        <div className="relative overflow-hidden rounded-3xl bg-zinc-950 px-8 py-14 text-white ring-white/10 sm:px-14 dark:ring-1">
          <div
            aria-hidden
            className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-gradient-to-br from-violet-500/40 via-sky-400/30 to-emerald-400/30 blur-3xl"
          />
          <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-xl">
              <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Your next skill is one lesson away.
              </h2>
              <p className="mt-4 text-zinc-300">
                Pick a course, learn on your schedule, and if it isn't right for
                you, ask for a refund within {REFUND_WINDOW_DAYS} days.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                asChild
                size="lg"
                className="bg-white text-zinc-950 hover:bg-zinc-200"
              >
                <Link to="/courses">
                  Browse Courses
                  <ArrowRight className="ml-2 size-4" />
                </Link>
              </Button>
              {!currentUser && (
                <Button
                  asChild
                  size="lg"
                  variant="outline"
                  className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
                >
                  <Link to="/signup">Sign Up</Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-border py-12">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-bold tracking-tight">Cadence</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Learn to code, at your own pace.
            </p>
          </div>
          <nav className="flex gap-6 text-sm text-muted-foreground">
            <Link to="/courses" className="hover:text-foreground">
              Courses
            </Link>
            {currentUser ? (
              <Link to="/dashboard" className="hover:text-foreground">
                Dashboard
              </Link>
            ) : (
              <>
                <Link to="/login" className="hover:text-foreground">
                  Log In
                </Link>
                <Link to="/signup" className="hover:text-foreground">
                  Sign Up
                </Link>
              </>
            )}
          </nav>
        </div>
      </footer>

      {devTools && (
        <DevUI
          users={users}
          currentUser={currentUser}
          devCountry={devCountry}
          countryTierInfo={countryTierInfo}
          countries={countries}
        />
      )}
    </div>
  );
}
