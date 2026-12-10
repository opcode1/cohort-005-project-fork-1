import { Link } from "react-router";
import { StatCard } from "~/components/instructor-analytics/stat-card";
import { formatMoney } from "~/lib/analytics";
import type { InstructorAnalytics } from "~/modules/instructor-analytics/index.server";

export function AudienceStats({
  audience,
  questions,
  ratings,
}: Pick<InstructorAnalytics, "audience" | "questions" | "ratings">) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <StatCard
        label="Buyers"
        value={audience.buyerCount}
        hint="People who paid. A team buying several seats counts once."
        emptyHint="Nobody has bought in this period."
      />
      <StatCard
        label="Enrolled students"
        value={audience.studentCount}
        hint={`Students with access, seats included.${
          audience.revenuePerStudentCents === null
            ? ""
            : ` ${formatMoney(
                audience.revenuePerStudentCents
              )} of revenue each.`
        }`}
        emptyHint="Nobody has enrolled in this period."
      />
      <StatCard
        label="Unanswered questions"
        value={questions.inRange}
        hint={
          questions.older > 0
            ? `Plus ${questions.older} from before this period.`
            : "Students waiting on a reply."
        }
        // Quiet this period is only good news if the backlog is empty
        // too, so the older count keeps its place in the empty copy.
        emptyHint={
          questions.older > 0
            ? `None this period, but ${questions.older} still waiting from before.`
            : "Nothing is waiting on you."
        }
        action={
          questions.inRange + questions.older > 0 ? (
            <Link
              to="/instructor/questions"
              className="mt-3 inline-block text-xs font-medium text-primary hover:underline"
            >
              Answer them
            </Link>
          ) : null
        }
      />
      <StatCard
        label="Course rating"
        value={ratings.average === null ? "—" : `${ratings.average} ★`}
        hint={`Across ${ratings.count} ${
          ratings.count === 1 ? "rating" : "ratings"
        }.`}
        emptyHint="Nobody has rated your courses in this period."
      />
    </div>
  );
}
