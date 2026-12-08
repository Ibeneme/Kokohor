import { createSlice, createAsyncThunk, PayloadAction } from "@reduxjs/toolkit";
import axiosInstance from "../services/axiosInstance";

// --- Interfaces ---

export type PrivateNoteSourceType = "manual" | "safety_net";
export type PrivateNoteStatus = "draft" | "saved";

export interface NoteDocument {
    url: string;
    name: string;
    mimeType?: string;
    size?: number;
    /** Folder the file was uploaded from (folder uploads are grouped by it). */
    folder?: string;
}

type FamilyRef = string | { _id: string; name?: string; title?: string; familyName?: string } | null;

export interface PrivateNote {
    _id: string;
    ownerId: string;
    title: string;
    body: string;
    imageUrls: string[];
    audioUrls: string[];
    videoUrls: string[];
    documents?: NoteDocument[];
    sourceType: PrivateNoteSourceType;
    sourceSafetyNetId: string | null;
    sourceFamilyId: FamilyRef;
    familyId?: FamilyRef;
    triggerDate: string | null;
    /** Mirror of the linked vault's status. */
    safetyNetStatus?: "PENDING" | "RELEASED" | "CANCELLED" | null;
    /** "creator" = the vault author's own copy; "recipient" = delivered copy. */
    safetyNetRole?: "creator" | "recipient" | null;
    /** Read-only: an opened vault, a sealed vault, or a delivered copy. */
    locked?: boolean;
    isPrivateOnly: boolean;
    isDraft?: boolean;
    status?: PrivateNoteStatus;
    clientId?: string | null;
    deletedAt: string | null;
    purgeAfter: string | null;
    createdAt: string;
    updatedAt: string;
    /** Client only: saved on this device, not yet on the server. */
    pendingSync?: boolean;
}

export interface NotePayload {
    title?: string;
    body?: string;
    imageUrls?: string[];
    audioUrls?: string[];
    videoUrls?: string[];
    documents?: NoteDocument[];
    triggerDate?: string | null;
    isDraft?: boolean;
    status?: PrivateNoteStatus;
    familyId?: string | null;
}

/** A save made while offline, waiting to be sent. Persisted with the slice. */
export interface PendingNoteSave {
    /** Local id of the note in `notes` (server id, or `local:<clientId>`). */
    localId: string;
    /** Server id once known; null for a note that only exists on this device. */
    noteId: string | null;
    clientId: string;
    payload: NotePayload;
    queuedAt: number;
    lastError?: string | null;
}

interface NotesState {
    notes: PrivateNote[];
    trashedNotes: PrivateNote[];
    selectedNote: PrivateNote | null;
    pending: PendingNoteSave[];
    loading: boolean;
    isSubmitting: boolean;
    error: string | null;
}

const initialState: NotesState = {
    notes: [],
    trashedNotes: [],
    selectedNote: null,
    pending: [],
    loading: false,
    isSubmitting: false,
    error: null,
};

const extractOwnerId = (ownerId: any): string => {
    if (!ownerId) return "";
    if (typeof ownerId === "string") return ownerId;
    return ownerId._id ? String(ownerId._id) : String(ownerId);
};

const isOwnedByUser = (note: PrivateNote, userId?: string): boolean => {
    if (!userId) return false;
    return extractOwnerId(note.ownerId) === String(userId);
};

const currentUserIdOf = (getState: () => unknown): string => {
    const user = (getState() as any)?.user?.user;
    return String(user?._id || user?.id || "");
};

// The axios instance rejects with `{ status, message, data, type, offline }`
// (see services/axiosInstance.ts), not with an AxiosError.
const messageOf = (error: any, fallback: string): string =>
    error?.data?.message || error?.response?.data?.message || error?.message || fallback;

export const isNetworkFailure = (error: any): boolean =>
    error?.type === "NETWORK" || error?.offline === true;

export const isLocalNoteId = (id?: string | null) => !!id && id.startsWith("local:");

export const newNoteClientId = (): string =>
    `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

export const noteAttachmentCount = (n: Partial<PrivateNote>) =>
    (n.imageUrls?.length || 0) + (n.audioUrls?.length || 0) + (n.videoUrls?.length || 0) + (n.documents?.length || 0);

// --- Async Thunks ---

// 1. Create Private Note or Draft
export const createPrivateNote = createAsyncThunk(
    "notes/create",
    async (payload: NotePayload & { clientId?: string }, { getState, rejectWithValue }) => {
        try {
            const response = await axiosInstance.post("/notes", payload);
            const note: PrivateNote = response.data.note || response.data;
            if (!isOwnedByUser(note, currentUserIdOf(getState))) {
                return rejectWithValue("Unauthorized note owner");
            }
            return note;
        } catch (error: any) {
            return rejectWithValue(messageOf(error, "Failed to create note"));
        }
    }
);

// 2. Get All Active Private Notes (strictly owned by current user)
export const getPrivateNotes = createAsyncThunk(
    "notes/getAll",
    async (_, { getState, rejectWithValue }) => {
        try {
            const currentUserId = currentUserIdOf(getState);
            const response = await axiosInstance.get("/notes");
            const list: PrivateNote[] = Array.isArray(response.data)
                ? response.data
                : response.data?.notes || [];
            return list.filter((n) => isOwnedByUser(n, currentUserId) && !n.deletedAt);
        } catch (error: any) {
            return rejectWithValue(messageOf(error, "Failed to fetch notes"));
        }
    }
);

// 3. Get Trashed Private Notes (90-day retention)
export const getTrashedPrivateNotes = createAsyncThunk(
    "notes/getTrash",
    async (_, { getState, rejectWithValue }) => {
        try {
            const currentUserId = currentUserIdOf(getState);
            const response = await axiosInstance.get("/notes/trash");
            const list: PrivateNote[] = Array.isArray(response.data)
                ? response.data
                : response.data?.notes || [];
            return list.filter((n) => isOwnedByUser(n, currentUserId));
        } catch (error: any) {
            return rejectWithValue(messageOf(error, "Failed to fetch trashed notes"));
        }
    }
);

// 4. Get Private Note By ID
export const getPrivateNoteById = createAsyncThunk(
    "notes/getById",
    async (noteId: string, { getState, rejectWithValue }) => {
        try {
            const response = await axiosInstance.get(`/notes/${noteId}`);
            const note: PrivateNote = response.data.note || response.data;
            if (!isOwnedByUser(note, currentUserIdOf(getState))) {
                return rejectWithValue("Note not found");
            }
            return note;
        } catch (error: any) {
            return rejectWithValue(messageOf(error, "Failed to load note"));
        }
    }
);

// 5. Update Private Note
export const updatePrivateNote = createAsyncThunk(
    "notes/update",
    async (
        { noteId, updates }: { noteId: string; updates: NotePayload & { baseUpdatedAt?: string; force?: boolean } },
        { getState, rejectWithValue }
    ) => {
        try {
            const response = await axiosInstance.put(`/notes/${noteId}`, updates);
            const note: PrivateNote = response.data.note || response.data;
            if (!isOwnedByUser(note, currentUserIdOf(getState))) {
                return rejectWithValue("Unauthorized note owner");
            }
            return note;
        } catch (error: any) {
            return rejectWithValue(messageOf(error, "Failed to update note"));
        }
    }
);

export type SaveNoteResult =
    | { outcome: "saved"; note: PrivateNote }
    /** No connection: kept on this device and queued. */
    | { outcome: "queued"; note: PrivateNote }
    /** The note changed somewhere else since it was opened. */
    | { outcome: "conflict"; note: PrivateNote; message: string }
    /** Read-only (locked to a Safety Net). */
    | { outcome: "locked"; note: PrivateNote | null; message: string };

/**
 * The one way the editor saves a note.
 *
 *  - creates or updates depending on whether the note has a server id;
 *  - `clientId` makes the create idempotent (a retry never duplicates);
 *  - `baseUpdatedAt` lets the server refuse to overwrite a newer copy;
 *  - with no connection the note is kept on the device, shown in the list
 *    as "waiting to sync", and sent by `flushPendingNotes` later.
 */
export const saveNote = createAsyncThunk(
    "notes/save",
    async (
        arg: {
            noteId: string | null;
            clientId: string;
            payload: NotePayload;
            baseUpdatedAt?: string | null;
            force?: boolean;
        },
        { getState, dispatch, rejectWithValue }
    ): Promise<SaveNoteResult | ReturnType<typeof rejectWithValue>> => {
        const currentUserId = currentUserIdOf(getState);
        const serverId = arg.noteId && !isLocalNoteId(arg.noteId) ? arg.noteId : null;
        try {
            const response = serverId
                ? await axiosInstance.put(`/notes/${serverId}`, {
                      ...arg.payload,
                      ...(arg.baseUpdatedAt ? { baseUpdatedAt: arg.baseUpdatedAt } : {}),
                      ...(arg.force ? { force: true } : {}),
                  })
                : await axiosInstance.post("/notes", { ...arg.payload, clientId: arg.clientId });
            const note: PrivateNote = response.data.note || response.data;
            if (!isOwnedByUser(note, currentUserId)) return rejectWithValue("Unauthorized note owner");
            dispatch(notesSlice.actions.noteSaved({ note, clientId: arg.clientId }));
            return { outcome: "saved", note };
        } catch (error: any) {
            if (isNetworkFailure(error)) {
                const state = (getState() as any).notes as NotesState;
                const localId = serverId || `local:${arg.clientId}`;
                const existing = state.notes.find((n) => n._id === localId);
                const nowIso = new Date().toISOString();
                const note: PrivateNote = {
                    _id: localId,
                    ownerId: currentUserId,
                    imageUrls: [],
                    audioUrls: [],
                    videoUrls: [],
                    documents: [],
                    sourceType: "manual",
                    sourceSafetyNetId: null,
                    sourceFamilyId: null,
                    triggerDate: null,
                    isPrivateOnly: true,
                    deletedAt: null,
                    purgeAfter: null,
                    createdAt: nowIso,
                    ...(existing || {}),
                    ...(arg.payload as any),
                    title: arg.payload.title || existing?.title || "Untitled Note",
                    body: arg.payload.body ?? existing?.body ?? "",
                    clientId: arg.clientId,
                    updatedAt: existing?.updatedAt || nowIso,
                    pendingSync: true,
                };
                dispatch(
                    notesSlice.actions.noteQueued({
                        note,
                        save: {
                            localId,
                            noteId: serverId,
                            clientId: arg.clientId,
                            payload: arg.payload,
                            queuedAt: Date.now(),
                        },
                    })
                );
                return { outcome: "queued", note };
            }
            if (error?.status === 409 && error?.data?.note) {
                return { outcome: "conflict", note: error.data.note, message: messageOf(error, "") };
            }
            if (error?.status === 423) {
                return { outcome: "locked", note: error?.data?.note || null, message: messageOf(error, "") };
            }
            return rejectWithValue(messageOf(error, "Failed to save note"));
        }
    }
);

let flushing = false;

/** Sends every save queued while offline, oldest first. Safe to call often. */
export const flushPendingNotes = createAsyncThunk(
    "notes/flushPending",
    async (_, { getState, dispatch }) => {
        if (flushing) return { sent: 0, left: ((getState() as any).notes as NotesState).pending.length };
        flushing = true;
        let sent = 0;
        try {
            const queue = [...((getState() as any).notes as NotesState).pending].sort(
                (a, b) => a.queuedAt - b.queuedAt
            );
            const currentUserId = currentUserIdOf(getState);
            for (const item of queue) {
                try {
                    const response = item.noteId
                        ? // Offline edits are sent without a base version: the
                          // user wrote them knowingly on this device.
                          await axiosInstance.put(`/notes/${item.noteId}`, { ...item.payload, force: true })
                        : await axiosInstance.post("/notes", { ...item.payload, clientId: item.clientId });
                    const note: PrivateNote = response.data.note || response.data;
                    if (isOwnedByUser(note, currentUserId)) {
                        dispatch(notesSlice.actions.noteSaved({ note, clientId: item.clientId, localId: item.localId }));
                        sent++;
                    }
                } catch (error: any) {
                    if (isNetworkFailure(error)) break; // still offline: keep the rest queued
                    // The server refused it (deleted elsewhere, locked ...).
                    // Keep the text on the device and say why.
                    dispatch(
                        notesSlice.actions.pendingFailed({
                            localId: item.localId,
                            error: messageOf(error, "Couldn't sync this note."),
                        })
                    );
                }
            }
        } finally {
            flushing = false;
        }
        return { sent, left: ((getState() as any).notes as NotesState).pending.length };
    }
);

// 5b. Restore Private Note from 90-day Trash
export const restorePrivateNote = createAsyncThunk(
    "notes/restore",
    async (noteId: string, { getState, rejectWithValue }) => {
        try {
            const response = await axiosInstance.post(`/notes/${noteId}/restore`);
            const note: PrivateNote = response.data.note || response.data;
            if (!isOwnedByUser(note, currentUserIdOf(getState))) {
                return rejectWithValue("Unauthorized note owner");
            }
            return note;
        } catch (error: any) {
            return rejectWithValue(messageOf(error, "Failed to restore note"));
        }
    }
);

// 6. Delete Private Note (soft delete to 90-day Trash by default, or hard delete with permanent: true)
export const deletePrivateNote = createAsyncThunk(
    "notes/delete",
    async (arg: string | { noteId: string; permanent?: boolean }, { dispatch, rejectWithValue }) => {
        const noteId = typeof arg === "string" ? arg : arg.noteId;
        const permanent = typeof arg === "string" ? false : Boolean(arg.permanent);

        // A note that only exists on this device: nothing to tell the server.
        if (isLocalNoteId(noteId)) {
            dispatch(notesSlice.actions.removePrivateNoteLocal(noteId));
            return { noteId, permanent: true };
        }
        try {
            await axiosInstance.delete(`/notes/${noteId}`, {
                params: permanent ? { permanent: "true" } : undefined,
            });
            return { noteId, permanent };
        } catch (error: any) {
            return rejectWithValue(
                isNetworkFailure(error)
                    ? "You're offline. Connect to delete this note."
                    : messageOf(error, "Failed to delete note")
            );
        }
    }
);

// --- Slice ---

/** Puts a note in the right list (active / trash) and out of the other. */
function place(state: NotesState, note: PrivateNote) {
    if (note.deletedAt) {
        state.notes = state.notes.filter((n) => n._id !== note._id);
        const tIdx = state.trashedNotes.findIndex((n) => n._id === note._id);
        if (tIdx !== -1) state.trashedNotes[tIdx] = note;
        else state.trashedNotes.unshift(note);
    } else {
        state.trashedNotes = state.trashedNotes.filter((n) => n._id !== note._id);
        const idx = state.notes.findIndex((n) => n._id === note._id);
        if (idx !== -1) state.notes[idx] = note;
        else state.notes.unshift(note);
    }
    if (state.selectedNote?._id === note._id) state.selectedNote = note;
}

function removeEverywhere(state: NotesState, noteId: string) {
    state.notes = state.notes.filter((n) => n._id !== noteId);
    state.trashedNotes = state.trashedNotes.filter((n) => n._id !== noteId);
    state.pending = state.pending.filter((p) => p.localId !== noteId && p.noteId !== noteId);
    if (state.selectedNote?._id === noteId) state.selectedNote = null;
}

const notesSlice = createSlice({
    name: "notes",
    initialState,
    reducers: {
        clearNotesError: (state) => {
            state.error = null;
        },
        clearSelectedNote: (state) => {
            state.selectedNote = null;
        },
        upsertPrivateNoteLocal: (
            state,
            action: PayloadAction<{ note: PrivateNote; currentUserId: string }>
        ) => {
            const { note, currentUserId } = action.payload;
            if (!isOwnedByUser(note, currentUserId)) return;
            // Never let a server echo overwrite text still waiting to sync.
            if (state.pending.some((p) => p.noteId === note._id)) return;
            place(state, note);
        },
        removePrivateNoteLocal: (state, action: PayloadAction<string>) => {
            removeEverywhere(state, action.payload);
        },
        noteSaved: (
            state,
            action: PayloadAction<{ note: PrivateNote; clientId: string; localId?: string }>
        ) => {
            const { note, clientId } = action.payload;
            const localId = action.payload.localId || `local:${clientId}`;
            // The device-only placeholder is replaced by the real note.
            if (localId !== note._id) {
                state.notes = state.notes.filter((n) => n._id !== localId);
                if (state.selectedNote?._id === localId) state.selectedNote = note;
            }
            state.pending = state.pending.filter(
                (p) => p.clientId !== clientId && p.localId !== localId && p.noteId !== note._id
            );
            place(state, note);
        },
        noteQueued: (state, action: PayloadAction<{ note: PrivateNote; save: PendingNoteSave }>) => {
            const { note, save } = action.payload;
            // One queued save per note: the newest text wins.
            state.pending = [...state.pending.filter((p) => p.localId !== save.localId), save];
            place(state, note);
        },
        pendingFailed: (state, action: PayloadAction<{ localId: string; error: string }>) => {
            const item = state.pending.find((p) => p.localId === action.payload.localId);
            if (item) item.lastError = action.payload.error;
        },
        resetNotesState: () => initialState,
    },
    extraReducers: (builder) => {
        builder
            .addCase(getPrivateNotes.fulfilled, (state, action) => {
                state.loading = false;
                // Keep what is still only on this device: device-only notes,
                // and the unsent text of notes edited offline.
                const pendingIds = new Set(state.pending.map((p) => p.localId));
                const localOnly = state.notes.filter((n) => isLocalNoteId(n._id) && pendingIds.has(n._id));
                const merged = action.payload.map((n) =>
                    pendingIds.has(n._id) ? state.notes.find((l) => l._id === n._id) || n : n
                );
                state.notes = [...localOnly, ...merged];
            })
            .addCase(getTrashedPrivateNotes.fulfilled, (state, action) => {
                state.loading = false;
                state.trashedNotes = action.payload;
            })
            .addCase(getPrivateNoteById.fulfilled, (state, action) => {
                state.loading = false;
                state.selectedNote = action.payload;
            })
            .addCase(createPrivateNote.fulfilled, (state, action) => {
                place(state, action.payload);
            })
            .addCase(updatePrivateNote.fulfilled, (state, action) => {
                place(state, action.payload);
            })
            .addCase(restorePrivateNote.fulfilled, (state, action) => {
                place(state, action.payload);
            })
            .addCase(deletePrivateNote.fulfilled, (state, action) => {
                const { noteId, permanent } = action.payload;
                const target =
                    state.notes.find((n) => n._id === noteId) ||
                    state.trashedNotes.find((n) => n._id === noteId) ||
                    state.selectedNote;

                if (permanent || !target) {
                    removeEverywhere(state, noteId);
                    return;
                }
                state.pending = state.pending.filter((p) => p.noteId !== noteId);
                place(state, {
                    ...target,
                    deletedAt: target.deletedAt || new Date().toISOString(),
                    purgeAfter:
                        target.purgeAfter || new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString(),
                });
                if (state.selectedNote?._id === noteId) state.selectedNote = null;
            })

            // Loading flags — for THIS slice's thunks only. These matchers used
            // to match every `/pending` and `/rejected` action in the app, so
            // any unrelated request (a profile fetch, a feed refresh) flipped
            // the Notes screen into its loading spinner or disabled "Done"
            // until some later notes request happened to finish.
            .addMatcher(
                (action): action is PayloadAction => action.type.startsWith("notes/") && action.type.endsWith("/pending"),
                (state, action) => {
                    if (/^notes\/(create|update|delete|restore|save)\//.test(action.type)) state.isSubmitting = true;
                    else if (/^notes\/(getAll|getTrash|getById)\//.test(action.type)) state.loading = true;
                    state.error = null;
                }
            )
            .addMatcher(
                (action): action is PayloadAction =>
                    action.type.startsWith("notes/") &&
                    (action.type.endsWith("/fulfilled") || action.type.endsWith("/rejected")),
                (state, action) => {
                    if (/^notes\/(create|update|delete|restore|save)\//.test(action.type)) state.isSubmitting = false;
                    else if (/^notes\/(getAll|getTrash|getById)\//.test(action.type)) state.loading = false;
                    if (action.type.endsWith("/rejected")) {
                        state.error = (action.payload as unknown as string) || "An unexpected error occurred";
                    }
                }
            );
    },
});

/**
 * Applies a `kokohor:notes:changed` socket event (sent to the owner's own
 * room whenever a note changes on the server — including when a Safety Net
 * creates, updates, locks, trashes or deletes its linked note).
 */
export const applyNoteEvent =
    (event: { action?: string; note?: PrivateNote; noteId?: string }) =>
    (dispatch: any, getState: () => unknown) => {
        if (!event) return;
        if (event.action === "delete" && event.noteId) {
            dispatch(notesSlice.actions.removePrivateNoteLocal(event.noteId));
        } else if (event.note?._id) {
            dispatch(
                notesSlice.actions.upsertPrivateNoteLocal({
                    note: event.note,
                    currentUserId: currentUserIdOf(getState),
                })
            );
        }
    };

export const {
    clearNotesError,
    clearSelectedNote,
    upsertPrivateNoteLocal,
    removePrivateNoteLocal,
    resetNotesState,
} = notesSlice.actions;
export default notesSlice.reducer;
