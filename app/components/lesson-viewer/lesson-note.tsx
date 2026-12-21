import { useFetcher } from "react-router";
import { Button } from "~/components/ui/button";
import { Card, CardContent } from "~/components/ui/card";
import { Textarea } from "~/components/ui/textarea";
import { NotebookPen } from "lucide-react";
import { useId } from "react";
import { formatRelativeTime } from "~/lib/utils";

export function LessonNote({
  note,
}: {
  note: { body: string; updatedAt: string } | null;
}) {
  const fetcher = useFetcher<{ ok: boolean; error?: string }>();
  const isSaving = fetcher.state !== "idle";
  const error = fetcher.data?.error;
  const headingId = useId();

  return (
    <Card className="mb-8">
      <CardContent className="p-6">
        <div className="mb-4 flex items-center gap-2">
          <NotebookPen className="size-5 text-primary" />
          <h2 id={headingId} className="text-xl font-semibold">
            Your private notes
          </h2>
        </div>

        <fetcher.Form method="post" className="space-y-2">
          <input type="hidden" name="intent" value="save-note" />
          <Textarea
            name="body"
            rows={4}
            defaultValue={note?.body ?? ""}
            placeholder="Only you can read this."
            aria-labelledby={headingId}
            className="resize-y"
          />
          <div className="flex items-center gap-3">
            <Button type="submit" size="sm" disabled={isSaving}>
              {isSaving ? "Saving..." : "Save note"}
            </Button>
            {error ? (
              <span className="text-xs text-destructive">{error}</span>
            ) : (
              note && (
                <span
                  suppressHydrationWarning
                  className="text-xs text-muted-foreground"
                >
                  Last edited {formatRelativeTime(note.updatedAt)}. Clear the
                  box and save to delete it.
                </span>
              )
            )}
          </div>
        </fetcher.Form>
      </CardContent>
    </Card>
  );
}
