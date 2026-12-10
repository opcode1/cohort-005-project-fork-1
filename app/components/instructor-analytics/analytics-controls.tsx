import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/components/ui/select";
import { ANALYTICS_RANGES } from "~/lib/analytics";
import type { InstructorAnalytics } from "~/modules/instructor-analytics/index.server";

export function AnalyticsControls({
  isAdmin,
  instructorId,
  instructors,
  range,
  setParam,
}: Pick<
  InstructorAnalytics,
  "isAdmin" | "instructorId" | "instructors" | "range"
> & {
  setParam: (key: string, value: string | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {isAdmin && (
        <Select
          value={instructorId === null ? "all" : String(instructorId)}
          onValueChange={(value) =>
            setParam("instructor", value === "all" ? null : value)
          }
        >
          {/* SelectValue renders its selected item's text only once the
                  content has mounted, which never happens on the server — so
                  each trigger is given the label outright. */}
          <SelectTrigger aria-label="Instructor" className="w-56">
            <SelectValue>
              {instructors.find((one) => one.id === instructorId)?.name ??
                "All instructors"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All instructors</SelectItem>
            {instructors.map((instructor) => (
              <SelectItem key={instructor.id} value={String(instructor.id)}>
                {instructor.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}

      <Select value={range} onValueChange={(value) => setParam("range", value)}>
        <SelectTrigger aria-label="Date range" className="w-40">
          <SelectValue>
            {ANALYTICS_RANGES.find((option) => option.value === range)?.label}
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          {ANALYTICS_RANGES.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
