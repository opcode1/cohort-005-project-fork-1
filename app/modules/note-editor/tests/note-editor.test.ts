import { describe, expect, it } from "vitest";
import { MAX_NOTE_LENGTH, noteEditorState } from "../index";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const saved = {
  body: "Generics are type parameters.",
  updatedAt: "2026-12-20T11:55:00Z",
};
const base = {
  saved: null,
  draft: "",
  saving: false,
  error: undefined,
  now: NOW,
};

describe("noteEditorState", () => {
  it("says the note is private when there is none and nothing typed", () => {
    expect(noteEditorState(base)).toEqual({
      status: "Only you can see your notes.",
      tone: "muted",
      canSave: false,
      length: 0,
      tooLong: false,
    });
  });

  it("shows when an unchanged note was saved, using the given clock", () => {
    const state = noteEditorState({ ...base, saved, draft: saved.body });
    expect(state.status).toBe("Saved 5m ago");
    expect(state.tone).toBe("muted");
    expect(state.canSave).toBe(false);
  });

  it.each([
    ["2026-12-20T11:59:30Z", "Saved just now"],
    ["2026-12-20T11:59:00Z", "Saved 1m ago"],
    ["2026-12-20T11:00:00Z", "Saved 1h ago"],
    ["2026-12-19T12:00:00Z", "Saved 1d ago"],
    ["2026-11-21T12:00:00Z", "Saved 29d ago"],
    ["2026-11-20T12:00:00Z", "Saved on Nov 20, 2026"],
  ])("saved at %s reads %s", (updatedAt, status) => {
    const note = { body: "x", updatedAt };
    expect(noteEditorState({ ...base, saved: note, draft: "x" }).status).toBe(
      status
    );
  });

  it("flags typed changes as unsaved and lets them be saved", () => {
    const state = noteEditorState({ ...base, saved, draft: "New thought" });
    expect(state).toMatchObject({
      status: "Unsaved changes",
      tone: "warning",
      canSave: true,
    });
  });

  it("ignores whitespace the server would trim away", () => {
    const state = noteEditorState({
      ...base,
      saved,
      draft: `  ${saved.body}\n`,
    });
    expect(state.canSave).toBe(false);
    expect(state.length).toBe(saved.body.length);
  });

  it("does not offer to save whitespace when there is no note", () => {
    expect(noteEditorState({ ...base, draft: "   " }).canSave).toBe(false);
  });

  it("warns that clearing a saved note deletes it", () => {
    const state = noteEditorState({ ...base, saved, draft: "" });
    expect(state).toMatchObject({
      status: "Saving an empty note deletes it.",
      tone: "warning",
      canSave: true,
    });
  });

  it("blocks a note over the limit and says by how much", () => {
    const one = noteEditorState({
      ...base,
      draft: "a".repeat(MAX_NOTE_LENGTH + 1),
    });
    expect(one).toMatchObject({
      status: "1 character over the limit.",
      tone: "error",
      canSave: false,
      tooLong: true,
    });
    const many = noteEditorState({
      ...base,
      draft: "a".repeat(MAX_NOTE_LENGTH + 1500),
    });
    expect(many.status).toBe("1,500 characters over the limit.");
  });

  it("allows a note exactly at the limit", () => {
    const state = noteEditorState({
      ...base,
      draft: "a".repeat(MAX_NOTE_LENGTH),
    });
    expect(state).toMatchObject({ tooLong: false, canSave: true });
  });

  it("shows saving while a save is in flight and blocks another", () => {
    const state = noteEditorState({
      ...base,
      saved,
      draft: "New",
      saving: true,
    });
    expect(state).toMatchObject({
      status: "Saving…",
      tone: "muted",
      canSave: false,
    });
  });

  it("shows the server's error until the note is saved", () => {
    const state = noteEditorState({
      ...base,
      saved,
      draft: "New",
      error: "Nope.",
    });
    expect(state).toMatchObject({
      status: "Nope.",
      tone: "error",
      canSave: true,
    });
  });

  it("drops a stale error once the draft matches what is saved", () => {
    const state = noteEditorState({
      ...base,
      saved,
      draft: saved.body,
      error: "Nope.",
    });
    expect(state.status).toBe("Saved 5m ago");
  });

  it("shows no time for an unreadable timestamp", () => {
    const note = { body: "x", updatedAt: "not a date" };
    expect(noteEditorState({ ...base, saved: note, draft: "x" }).status).toBe(
      "Saved"
    );
  });
});
