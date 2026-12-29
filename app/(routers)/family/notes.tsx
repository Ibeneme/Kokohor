import React, {
  useEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { withVaultLock } from "@/src/components/VaultLockGate";
import PasscodeSettingsSheet from "@/src/components/PasscodeSettingsSheet";
import {
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  ScrollView,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Plus,
  ChevronLeft,
  LockKeyhole,
  BookLock,
  Clock,
  Trash2,
  Edit3,
  RotateCcw,
  FileText,
  Check,
  CloudUpload,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  getPrivateNotes,
  getTrashedPrivateNotes,
  saveNote,
  flushPendingNotes,
  restorePrivateNote,
  deletePrivateNote,
  isLocalNoteId,
  newNoteClientId,
  noteAttachmentCount,
  PrivateNote,
} from "@/src/redux/slices/notesSlice";
import {
  AttachmentsPanel,
  Attachments,
  EMPTY_ATTACHMENTS,
  attachmentsOf,
  attachmentCount,
} from "@/src/components/AttachmentsPanel";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";
import {
  useModalBottomInset,
  sheetBottomPadding,
} from "@/src/hooks/useBottomInset";

const DRAFT_AUTOSAVE_MS = 900;

type DraftSaveState = "idle" | "saving" | "saved" | "queued" | "error";

interface Snapshot {
  title: string;
  body: string;
  attachments: Attachments;
  publish: boolean;
}

const snapshotKey = (s: Snapshot) =>
  JSON.stringify([s.title, s.body, s.attachments, s.publish]);

const NotesPage = () => {
  const [passcodeSheet, setPasscodeSheet] = useState(false);
  const styles = useStyles();
  const tc = useTheme().colors;
  const sheetInset = useModalBottomInset();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  // Opened from a circle's "Personal Notes" module (familyId), or from a
  // link / notification pointing at one note (noteId).
  const params = useLocalSearchParams<{
    familyId?: string;
    familyName?: string;
    noteId?: string;
  }>();
  const familyId = params.familyId ? String(params.familyId) : "";

  const {
    notes = [],
    trashedNotes = [],
    pending = [],
    loading,
  } = useSelector((state: RootState) => state.notes);
  const { user } = useSelector((state: RootState) => state.user);
  const currentUserId = String(user?._id || (user as any)?.id || "");

  const [activeTab, setActiveTab] = useState<"active" | "trash">("active");
  const [refreshing, setRefreshing] = useState(false);

  // Full-page iOS-style editor state
  const [editorVisible, setEditorVisible] = useState(false);
  const [editingNote, setEditingNote] = useState<PrivateNote | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<Attachments>(EMPTY_ATTACHMENTS);
  const [uploading, setUploading] = useState(false);
  const [draftState, setDraftState] = useState<DraftSaveState>("idle");
  const [saveError, setSaveError] = useState("");
  const [isDraft, setIsDraft] = useState(false);
  const [closing, setClosing] = useState(false);

  // Delete modal state
  const [noteToDelete, setNoteToDelete] = useState<PrivateNote | null>(null);

  const autosaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Identity of the note in the editor. Refs, not state: the save loop
  // must always see the newest values, even mid-request.
  const noteIdRef = useRef<string | null>(null);
  const clientIdRef = useRef<string>(newNoteClientId());
  const baseUpdatedAtRef = useRef<string | null>(null);
  const savedKeyRef = useRef<string>("");
  const wantedRef = useRef<Snapshot | null>(null);
  const savingRef = useRef<Promise<PrivateNote | null> | null>(null);
  const latestRef = useRef<Snapshot>({
    title: "",
    body: "",
    attachments: EMPTY_ATTACHMENTS,
    publish: false,
  });

  const isLocked = Boolean(editingNote?.locked);
  const isVaultNote = Boolean(editingNote?.sourceSafetyNetId);

  const loadAllNotes = useCallback(async () => {
    try {
      await Promise.all([
        dispatch(getPrivateNotes()).unwrap(),
        dispatch(getTrashedPrivateNotes()).unwrap(),
      ]);
      dispatch(flushPendingNotes());
    } catch {
      // Offline or server error: the cached list stays on screen.
    }
  }, [dispatch]);

  useEffect(() => {
    if (!currentUserId) {
      dispatch(fetchUserProfile());
    }
    loadAllNotes();
  }, [currentUserId, dispatch, loadAllNotes]);

  const clearAutosaveTimer = () => {
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearAutosaveTimer();
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAllNotes();
    setRefreshing(false);
  }, [loadAllNotes]);

  const ownedActiveNotes = useMemo(() => {
    if (!currentUserId) return [];
    return (notes || []).filter(
      (n) => !n.deletedAt && String(n.ownerId) === currentUserId,
    );
  }, [notes, currentUserId]);

  const ownedTrashedNotes = useMemo(() => {
    if (!currentUserId) return [];
    return (trashedNotes || []).filter(
      (n) => String(n.ownerId) === currentUserId,
    );
  }, [trashedNotes, currentUserId]);

  const displayedNotes =
    activeTab === "active" ? ownedActiveNotes : ownedTrashedNotes;

  const pendingIds = useMemo(
    () => new Set((pending || []).map((p) => p.localId)),
    [pending],
  );

  /**
   * Saves whatever is newest in the editor.
   *
   * Saves are serialised: while one request is in flight, later edits only
   * replace `wantedRef`, and the loop sends the newest one when the current
   * request returns. (Before, a save that arrived while another was running
   * was simply dropped — so tapping "Done" during an autosave reported
   * "Could not save", closing the editor could lose the last words typed,
   * and two overlapping first saves could create the note twice.)
   */
  const flushSave = useCallback((): Promise<PrivateNote | null> => {
    if (savingRef.current) return savingRef.current;

    const run = async (): Promise<PrivateNote | null> => {
      let last: PrivateNote | null = null;
      while (wantedRef.current) {
        const snap = wantedRef.current;
        wantedRef.current = null;
        const key = snapshotKey(snap);
        if (key === savedKeyRef.current) continue;

        const cleanTitle = snap.title.trim();
        const empty =
          !cleanTitle && !snap.body.trim() && attachmentCount(snap.attachments) === 0;
        // Nothing written yet and nothing saved yet: don't create a blank note.
        if (empty && !noteIdRef.current) continue;

        setDraftState("saving");
        try {
          const result: any = await dispatch(
            saveNote({
              noteId: noteIdRef.current,
              clientId: clientIdRef.current,
              baseUpdatedAt: baseUpdatedAtRef.current,
              payload: {
                title: cleanTitle || "Untitled Note",
                body: snap.body,
                ...snap.attachments,
                isDraft: !snap.publish,
                status: snap.publish ? "saved" : "draft",
                ...(familyId && !noteIdRef.current ? { familyId } : {}),
              },
            }),
          ).unwrap();

          if (result.outcome === "saved" || result.outcome === "queued") {
            last = result.note;
            noteIdRef.current = result.note._id;
            if (result.outcome === "saved") {
              baseUpdatedAtRef.current = result.note.updatedAt;
            }
            savedKeyRef.current = key;
            setEditingNote(result.note);
            setIsDraft(!snap.publish);
            setSaveError("");
            setDraftState(result.outcome === "queued" ? "queued" : "saved");
          } else if (result.outcome === "conflict") {
            // Changed on another device (or by its Safety Net) since it was
            // opened. Never overwrite silently, never discard what was typed.
            const keepMine = await new Promise<boolean>((resolve) =>
              appAlert(
                "This note changed elsewhere",
                "A newer version of this note was saved from another device or its Safety Net. Which one do you want to keep?",
                [
                  { text: "Use the newer one", onPress: () => resolve(false) },
                  { text: "Keep what I wrote", onPress: () => resolve(true) },
                ],
              ),
            );
            baseUpdatedAtRef.current = result.note.updatedAt;
            if (keepMine) {
              wantedRef.current = wantedRef.current || snap;
            } else {
              const server: PrivateNote = result.note;
              const next = attachmentsOf(server);
              setTitle(server.title === "Untitled Note" ? "" : server.title || "");
              setBody(server.body || "");
              setAttachments(next);
              setEditingNote(server);
              latestRef.current = {
                title: server.title || "",
                body: server.body || "",
                attachments: next,
                publish: !server.isDraft,
              };
              savedKeyRef.current = snapshotKey(latestRef.current);
              wantedRef.current = null;
              setDraftState("saved");
              last = server;
            }
          } else {
            // Locked to a Safety Net.
            if (result.note) setEditingNote(result.note);
            setSaveError(result.message || "This note is locked and can't be edited.");
            setDraftState("error");
            wantedRef.current = null;
            return null;
          }
        } catch (err: any) {
          setSaveError(
            typeof err === "string" ? err : err?.message || "Couldn't save this note.",
          );
          setDraftState("error");
          // Keep the unsent text as the next thing to save.
          wantedRef.current = wantedRef.current || snap;
          return null;
        }
      }
      return last;
    };

    const p = run().finally(() => {
      savingRef.current = null;
    });
    savingRef.current = p;
    return p;
  }, [dispatch, familyId]);

  /** Queue the current editor content for saving (now, or after a pause). */
  const requestSave = useCallback(
    (snap: Snapshot, when: "now" | "debounced") => {
      latestRef.current = snap;
      wantedRef.current = snap;
      clearAutosaveTimer();
      if (when === "now") return flushSave();
      setDraftState((prev) => (prev === "error" ? prev : "saving"));
      autosaveTimerRef.current = setTimeout(() => {
        flushSave();
      }, DRAFT_AUTOSAVE_MS);
      return null;
    },
    [flushSave],
  );

  // A vault note is never a draft; a saved note stays saved while editing.
  const publishFlag = isVaultNote || !isDraft;

  const handleTitleChange = (val: string) => {
    setTitle(val);
    requestSave({ title: val, body, attachments, publish: publishFlag }, "debounced");
  };

  const handleBodyChange = (val: string) => {
    setBody(val);
    requestSave({ title, body: val, attachments, publish: publishFlag }, "debounced");
  };

  const handleAttachmentsChange = (next: Attachments) => {
    setAttachments(next);
    // An uploaded file is saved to the note right away, not on the next keystroke.
    requestSave({ title, body, attachments: next, publish: publishFlag }, "now");
  };

  const startEditor = (note: PrivateNote | null) => {
    clearAutosaveTimer();
    wantedRef.current = null;
    const noteAttachments = attachmentsOf(note);
    const noteTitle = note ? (note.title === "Untitled Note" ? "" : note.title || "") : "";
    const noteBody = note?.body || "";
    const noteIsDraft = note
      ? Boolean(note.isDraft) || note.status === "draft"
      : true;

    noteIdRef.current = note?._id || null;
    clientIdRef.current = note?.clientId || newNoteClientId();
    baseUpdatedAtRef.current =
      note && !isLocalNoteId(note._id) && !note.pendingSync ? note.updatedAt : null;
    latestRef.current = {
      title: noteTitle,
      body: noteBody,
      attachments: noteAttachments,
      publish: !noteIsDraft,
    };
    savedKeyRef.current = note ? snapshotKey(latestRef.current) : "";

    setEditingNote(note);
    setTitle(noteTitle);
    setBody(noteBody);
    setAttachments(noteAttachments);
    setIsDraft(noteIsDraft);
    setSaveError("");
    setUploading(false);
    setDraftState(note ? (note.pendingSync ? "queued" : "saved") : "idle");
    setEditorVisible(true);
  };

  const openCreatePage = () => startEditor(null);
  const openEditPage = (note: PrivateNote) => startEditor(note);

  // Deep link / notification: open the note it points at once it's loaded.
  const openedParamRef = useRef<string | null>(null);
  useEffect(() => {
    const wanted = params.noteId ? String(params.noteId) : "";
    if (!wanted || openedParamRef.current === wanted) return;
    const hit = notes.find((n) => n._id === wanted);
    if (hit) {
      openedParamRef.current = wanted;
      startEditor(hit);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.noteId, notes]);

  const confirmWhileUploading = () =>
    appAlert(
      "Files are still uploading",
      "Wait for the upload to finish (or cancel it) so the files are saved with this note.",
    );

  const handleCloseEditor = async () => {
    if (closing) return;
    if (uploading) return confirmWhileUploading();
    if (isLocked) {
      setEditorVisible(false);
      return;
    }
    setClosing(true);
    try {
      // Whatever is on screen is saved before the editor goes away.
      await requestSave({ title, body, attachments, publish: publishFlag }, "now");
      if (wantedRef.current) {
        // The save failed for a real reason (not offline — that is queued).
        const leave = await new Promise<boolean>((resolve) =>
          appAlert(
            "Note not saved",
            `${saveError || "This note couldn't be saved."} Close anyway and lose the latest changes?`,
            [
              { text: "Keep editing", style: "cancel", onPress: () => resolve(false) },
              { text: "Discard changes", style: "destructive", onPress: () => resolve(true) },
            ],
          ),
        );
        if (!leave) return;
        wantedRef.current = null;
      }
      setEditorVisible(false);
    } finally {
      setClosing(false);
    }
  };

  const handleSaveNote = async () => {
    if (uploading) return confirmWhileUploading();
    if (!body.trim() && attachmentCount(attachments) === 0) {
      appAlert("Empty Note", "Write something or attach a file before saving.");
      return;
    }
    setClosing(true);
    try {
      await requestSave({ title, body, attachments, publish: true }, "now");
      if (wantedRef.current) {
        appAlert("Couldn't save", saveError || "Please try again.");
        return;
      }
      setEditorVisible(false);
    } finally {
      setClosing(false);
    }
  };

  const handleDeleteNote = async (permanent: boolean) => {
    if (!noteToDelete) return;
    const targetId = noteToDelete._id;
    try {
      await dispatch(
        deletePrivateNote({ noteId: targetId, permanent }),
      ).unwrap();
      setNoteToDelete(null);
    } catch (err: any) {
      setNoteToDelete(null);
      appAlert(
        "Couldn't delete",
        typeof err === "string" ? err : err?.message || "Failed to delete note.",
      );
    }
  };

  const handleRestoreNote = async (noteId: string) => {
    try {
      await dispatch(restorePrivateNote(noteId)).unwrap();
    } catch (err: any) {
      appAlert(
        "Couldn't restore",
        typeof err === "string" ? err : err?.message || "Failed to restore note.",
      );
    }
  };

  const renderDraftStatus = () => {
    if (isLocked) {
      return (
        <View className="flex-row items-center gap-1 bg-surface-alt px-2 py-[5px] rounded-[10px]">
          <BookLock size={13} color={tc.accent} />
          <AppText className="text-[11.5px] text-text-muted font-semibold">Locked · read only</AppText>
        </View>
      );
    }
    if (uploading) {
      return (
        <View className="flex-row items-center gap-1 bg-surface-alt px-2 py-[5px] rounded-[10px]">
          <CloudUpload size={13} color={tc.textMuted} />
          <AppText className="text-[11.5px] text-text-muted font-semibold">Uploading files...</AppText>
        </View>
      );
    }
    if (draftState === "saving") {
      return (
        <View className="flex-row items-center gap-1 bg-surface-alt px-2 py-[5px] rounded-[10px]">
          <CloudUpload size={13} color={tc.textMuted} />
          <AppText className="text-[11.5px] text-text-muted font-semibold">Saving...</AppText>
        </View>
      );
    }
    if (draftState === "queued") {
      return (
        <View className="flex-row items-center gap-1 bg-surface-alt px-2 py-[5px] rounded-[10px]">
          <CloudUpload size={13} color={tc.accent} />
          <AppText className="text-[11.5px] text-text-muted font-semibold">
            Saved on this phone · will sync
          </AppText>
        </View>
      );
    }
    if (draftState === "error") {
      return (
        <TouchableOpacity
          className="flex-row items-center gap-1 bg-[#FEE2E2] px-2 py-[5px] rounded-[10px]"
          onPress={() =>
            requestSave({ title, body, attachments, publish: publishFlag }, "now")
          }
        >
          <AppText className="text-[11.5px] text-text-muted font-semibold" style={{ color: tc.danger }}>
            Not saved — tap to retry
          </AppText>
        </TouchableOpacity>
      );
    }
    if (draftState === "saved") {
      return (
        <View className="flex-row items-center gap-1 bg-surface-alt px-2 py-[5px] rounded-[10px]">
          <Check size={13} color={tc.success} />
          <AppText className="text-[11.5px] text-text-muted font-semibold">
            {isDraft && !isVaultNote ? "Draft saved" : "Saved"}
          </AppText>
        </View>
      );
    }
    return null;
  };

  const renderNoteItem = ({ item }: { item: PrivateNote }) => {
    const isFromSafetyNet = item.sourceType === "safety_net";
    const isTrashed = activeTab === "trash" || Boolean(item.deletedAt);
    const noteIsDraft =
      Boolean((item as any).isDraft) || (item as any).status === "draft";

    return (
      <TouchableOpacity
        activeOpacity={0.8}
        disabled={isTrashed}
        onPress={() => openEditPage(item)}
        className="bg-card rounded-[18px] p-4 mb-3.5 border border-border"
      >
        <View className="flex-row justify-between items-start mb-2">
          <View className="flex-1 pr-2.5">
            <View className="flex-row items-center gap-2">
              <AppText type="bold" className="text-[16px] text-text shrink" numberOfLines={1}>
                {item.title || "Untitled Note"}
              </AppText>
              {noteIsDraft && !isTrashed && (
                <View className="bg-[#FEF3C7] px-[7px] py-0.5 rounded-[6px]">
                  <AppText type="bold" className="text-[10px] text-[#92400E] tracking-[0.4px]">
                    DRAFT
                  </AppText>
                </View>
              )}
            </View>
            {isFromSafetyNet && (
              <View className="flex-row items-center gap-[5px] mt-[5px]">
                <BookLock size={12} color={tc.accent} />
                <AppText className="text-[11px] text-accent font-semibold">
                  {item.safetyNetRole === "recipient"
                    ? "Delivered by a Safety Net · Locked"
                    : item.safetyNetStatus === "RELEASED"
                      ? "Safety Net opened · Locked"
                      : item.locked
                        ? "Locked to a sealed Safety Net"
                        : `Locked to Safety Net${
                            item.triggerDate
                              ? ` · opens ${new Date(item.triggerDate).toLocaleDateString()}`
                              : ""
                          }`}
                </AppText>
              </View>
            )}
            {(item.pendingSync || pendingIds.has(item._id)) && (
              <View className="flex-row items-center gap-[5px] mt-[5px]">
                <CloudUpload size={12} color={tc.accent} />
                <AppText className="text-[11px] text-accent font-semibold">
                  Waiting to sync
                </AppText>
              </View>
            )}
          </View>

          <View className="flex-row items-center gap-2.5">
            {!isTrashed ? (
              <>
                <TouchableOpacity
                  onPress={() => openEditPage(item)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  className="p-1"
                >
                  <Edit3 size={17} color={tc.accent} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setNoteToDelete(item)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  className="p-1"
                >
                  <Trash2 size={17} color={tc.danger} />
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity
                  onPress={() => handleRestoreNote(item._id)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  className="p-1"
                >
                  <RotateCcw size={17} color={tc.success} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setNoteToDelete(item)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  className="p-1"
                >
                  <Trash2 size={17} color={tc.danger} />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        <AppText className="text-[14px] text-text-secondary leading-[20px] mb-3" numberOfLines={4}>
          {item.body ||
            (noteAttachmentCount(item) > 0 ? "Attachments only" : "Empty draft...")}
        </AppText>
        {noteAttachmentCount(item) > 0 && (
          <AppText className="text-[12px] text-text-muted">
            {noteAttachmentCount(item)} attachment
            {noteAttachmentCount(item) === 1 ? "" : "s"}
          </AppText>
        )}

        <View className="flex-row justify-between items-center border-t border-t-border pt-2.5">
          <View className="flex-row items-center gap-[5px]">
            <Clock size={12} color={tc.textMuted} />
            <AppText className="text-[12px] text-text-muted">
              {new Date(item.updatedAt || item.createdAt).toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </AppText>
          </View>

          {isTrashed && item.purgeAfter && (
            <AppText className="text-[11px] text-danger font-semibold">
              Purges {new Date(item.purgeAfter).toLocaleDateString()}
            </AppText>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
      {/* HEADER */}
      <View className="flex-row items-center justify-between px-4 py-3.5 border-b border-b-border bg-background">
        <TouchableOpacity onPress={() => router.back()} className="w-9.5 h-9.5 rounded-[19px] bg-surface-alt justify-center items-center">
          <ChevronLeft size={22} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-text">
          Personal Notes
        </AppText>
        <TouchableOpacity
          onPress={() => setPasscodeSheet(true)}
          className="w-9.5 h-9.5 rounded-[19px] bg-surface-alt justify-center items-center"
          accessibilityLabel="Passcode settings"
        >
          <LockKeyhole size={20} color={tc.text} />
        </TouchableOpacity>
      </View>
      <PasscodeSettingsSheet
        visible={passcodeSheet}
        onClose={() => setPasscodeSheet(false)}
        showNotesToggle
      />

      {/* ACTIVE / TRASH TABS */}
      <View className="flex-row bg-card p-[5px] mx-4.5 mt-3 rounded-[14px] border border-border">
        <TouchableOpacity
          onPress={() => setActiveTab("active")}
          className={`flex-1 py-2.5 rounded-[10px] items-center ${activeTab === "active" ? "bg-text" : ""}`}
        >
          <AppText
            type="bold"
            className={`text-[13px] ${activeTab === "active" ? "text-background" : "text-text-muted"}`}
          >
            Notes ({ownedActiveNotes.length})
          </AppText>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab("trash")}
          className={`flex-1 py-2.5 rounded-[10px] items-center ${activeTab === "trash" ? "bg-text" : ""}`}
        >
          <AppText
            type="bold"
            className={`text-[13px] ${activeTab === "trash" ? "text-background" : "text-text-muted"}`}
          >
            Trash · 90d ({ownedTrashedNotes.length})
          </AppText>
        </TouchableOpacity>
      </View>

      {/* LIST */}
      {loading && !refreshing && displayedNotes.length === 0 ? (
        <View className="flex-1 justify-center items-center">
          <ActivityIndicator size="large" color={tc.success} />
        </View>
      ) : (
        <FlatList
          data={displayedNotes}
          keyExtractor={(item) => item._id}
          renderItem={renderNoteItem}
          contentContainerClassName="p-4.5 pb-27.5 grow"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tc.success}
            />
          }
          ListEmptyComponent={
            <View className="flex-1 justify-center items-center px-8 mt-20">
              <FileText size={38} color={tc.placeholder} />
              <AppText className="text-[14px] text-placeholder text-center mt-3 leading-[20px]">
                {activeTab === "active"
                  ? "No notes yet. Tap + to start writing — notes save automatically, even offline, and are only ever visible to you."
                  : "Trash is empty. Deleted items stay here for 90 days."}
              </AppText>
            </View>
          }
        />
      )}

      {/* CREATE FAB */}
      {activeTab === "active" && (
        <TouchableOpacity className="absolute bottom-6 ios:bottom-8 right-5 w-14.5 h-14.5 rounded-[29px] bg-primary justify-center items-center" onPress={openCreatePage}>
          <Plus size={26} color="#FFF" />
        </TouchableOpacity>
      )}

      {/* FULL-PAGE iOS NOTES STYLE EDITOR */}
      <Modal
        visible={editorVisible}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={handleCloseEditor}
      >
        <KeyboardAvoider>
          <SafeAreaView className="flex-1 bg-background" edges={["top", "bottom"]}>
            {/* Top Bar */}
            <View className="flex-row items-center justify-between px-3.5 py-2.5 border-b border-b-border bg-background pt-0">
              <TouchableOpacity
                onPress={handleCloseEditor}
                className="flex-row items-center gap-0.5 py-1 pr-2"
                activeOpacity={0.75}
              >
                <ChevronLeft size={22} color={tc.primary} />
                <AppText className="text-[16px] text-primary">Notes</AppText>
              </TouchableOpacity>

              <View className="flex-row items-center gap-2.5">
                {renderDraftStatus()}
                <TouchableOpacity
                  onPress={handleSaveNote}
                  disabled={
                    closing ||
                    isLocked ||
                    (!body.trim() && attachmentCount(attachments) === 0)
                  }
                  className={`bg-primary px-3.5 py-[7px] rounded-[12px] ${(isLocked ||
                      (!body.trim() && attachmentCount(attachments) === 0)) ? "opacity-45" : ""}`}
                  activeOpacity={0.8}
                >
                  {closing ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <AppText type="bold" className="text-white text-[14px]">
                      Done
                    </AppText>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Full-Page Paper Canvas */}
            <ScrollView
              className="flex-1 bg-background"
              contentContainerClassName="px-5.5 pt-3.5 pb-30 grow"
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <AppText className="text-[12.5px] text-text-muted text-center mb-3.5">
                {new Date(editingNote?.updatedAt || Date.now()).toLocaleString(
                  [],
                  {
                    dateStyle: "long",
                    timeStyle: "short",
                  },
                )}
              </AppText>

              <TextInput
                className="text-[26px] font-bold text-text py-1.5 mb-2.5 tracking-[-0.4px]"
                value={title}
                onChangeText={handleTitleChange}
                editable={!isLocked}
                placeholder="Title"
                placeholderTextColor={tc.placeholder}
                returnKeyType="next"
              />

              <TextInput
                className="flex-1 min-h-95 text-[17px] leading-[26px] text-text pt-1"
                value={body}
                onChangeText={handleBodyChange}
                editable={!isLocked}
                placeholder="Start typing your note..."
                placeholderTextColor={tc.placeholder}
                multiline
                textAlignVertical="top"
              />

              {isVaultNote && (
                <View className="flex-row items-center gap-[5px] mt-3.5">
                  <BookLock size={12} color={tc.accent} />
                  <AppText className="text-[11px] text-accent font-semibold">
                    {isLocked
                      ? "This note is locked to its Safety Net and can't be changed."
                      : "Locked to a Safety Net — changes here update the vault too."}
                  </AppText>
                </View>
              )}

              <AttachmentsPanel
                value={attachments}
                onChange={handleAttachmentsChange}
                onBusyChange={setUploading}
                scope="notes"
                readOnly={isLocked}
              />
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoider>
      </Modal>

      {/* DELETE MODAL (90-DAY TRASH OR HARD DELETE) */}
      <Modal
        visible={Boolean(noteToDelete)}
        transparent
        animationType="fade"
        onRequestClose={() => setNoteToDelete(null)}
      >
        <View className="flex-1 bg-[rgba(0,0,0,0.55)] justify-center items-center p-6">
          <SafeAreaView
            edges={["bottom"]}
            className="bg-modal-background rounded-[24px] p-6 w-full max-w-90 items-center"
            style={sheetBottomPadding(styles.confirmCard, sheetInset)}
          >
            <AppText type="bold" className="text-[18px] text-text mb-2">
              {activeTab === "trash" ? "Delete Forever?" : "Delete Note?"}
            </AppText>
            <AppText className="text-[13px] text-text-muted text-center leading-[19px] mb-5.5">
              {activeTab === "trash"
                ? "Hard delete will permanently remove this note right away."
                : "Trash keeps it for 90 days before automatic purge, or you can hard-delete it permanently."}
            </AppText>

            <View className="flex-row gap-2 w-full">
              <TouchableOpacity
                className="flex-1 py-[13px] rounded-[12px] bg-surface-alt items-center"
                onPress={() => setNoteToDelete(null)}
              >
                <AppText type="bold" style={{ color: tc.textSecondary }}>
                  Cancel
                </AppText>
              </TouchableOpacity>

              {activeTab !== "trash" && (
                <TouchableOpacity
                  className="flex-[1.1] py-[13px] rounded-[12px] bg-[#FEF3C7] items-center"
                  onPress={() => handleDeleteNote(false)}
                >
                  <AppText
                    type="bold"
                    className="text-[#92400E] text-[13px]"
                  >
                    Trash (90d)
                  </AppText>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                className="flex-[1.1] py-[13px] rounded-[12px] bg-danger items-center"
                onPress={() => handleDeleteNote(true)}
              >
                <AppText type="bold" className="text-white text-[13px]">
                  Hard Delete
                </AppText>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => ({

  confirmCard: {
    backgroundColor: c.modalBackground,
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
  },
}));

// Same passcode lock as Safety Net (src/services/vaultLock.ts).
export default withVaultLock(NotesPage, { area: "notes" });