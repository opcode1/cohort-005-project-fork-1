export const MAX_NOTE_LENGTH = 2000;

export type SavedNote = { body: string; updatedAt: string };

export type NoteStatusTone = "muted" | "warning" | "error";

export type NoteEditorState = {
  status: string;
  tone: NoteStatusTone;
  canSave: boolean;
  length: number;
  tooLong: boolean;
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
  const length = trimmed.length;
  const tooLong = length > MAX_NOTE_LENGTH;
  const dirty = trimmed !== (saved?.body ?? "");
  const canSave = dirty && !tooLong && !saving;

  const result = (status: string, tone: NoteStatusTone): NoteEditorState => ({
    status,
    tone,
    canSave,
    length,
    tooLong,
  });

  if (saving) return result("Saving…", "muted");
  if (tooLong) {
    const over = length - MAX_NOTE_LENGTH;
    return result(
      `${over.toLocaleString("en")} ${over === 1 ? "character" : "characters"} over the limit.`,
      "error"
    );
  }
  if (error && dirty) return result(error, "error");
  if (dirty) {
    return saved && length === 0
      ? result("Saving an empty note deletes it.", "warning")
      : result("Unsaved changes", "warning");
  }
  if (saved) {
    const ago = savedAgo(saved.updatedAt, now);
    return result(ago ? `Saved ${ago}` : "Saved", "muted");
  }
  return result("Only you can see your notes.", "muted");
}

function savedAgo(iso: string, now: number): string {
  const elapsed = now - new Date(iso).getTime();
  if (Number.isNaN(elapsed)) return "";
  if (elapsed < 60_000) return "just now";

  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;

  return `on ${new Date(iso).toLocaleDateString("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })}`;
}
