import { formatRelativeTime } from "~/lib/utils";

export const MAX_NOTE_LENGTH = 2000;

export type SavedNote = { body: string; updatedAt: string };

export type NoteStatusTone = "muted" | "warning" | "error";

export type NoteEditorState = {
  status: string;
  tone: NoteStatusTone;
  canSave: boolean;
};

export type NoteEditorInput = {
  saved: SavedNote | null;
  draft: string;
  saving: boolean;
  error: string | undefined;
  now: number;
};

export function noteEditorState({
  saved,
  draft,
  saving,
  error,
  now,
}: NoteEditorInput): NoteEditorState {
  // The server trims before it stores, so whitespace alone is not a change.
  const trimmed = draft.trim();
  const dirty = trimmed !== (saved?.body ?? "");
  const canSave = dirty && !saving;

  const result = (status: string, tone: NoteStatusTone): NoteEditorState => ({
    status,
    tone,
    canSave,
  });

  if (saving) return result("Saving…", "muted");
  if (error && dirty) return result(error, "error");
  if (dirty) {
    return saved && trimmed === ""
      ? result("Saving an empty note deletes it.", "warning")
      : result("Unsaved changes", "warning");
  }
  if (saved) {
    const ago = formatRelativeTime(saved.updatedAt, now);
    return result(ago ? `Saved ${ago}` : "Saved", "muted");
  }
  return result("Only you can see your notes.", "muted");
}
