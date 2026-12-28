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
  Platform,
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
        <View style={styles.draftBadge}>
          <BookLock size={13} color={tc.accent} />
          <AppText style={styles.draftBadgeText}>Locked · read only</AppText>
        </View>
      );
    }
    if (uploading) {
      return (
        <View style={styles.draftBadge}>
          <CloudUpload size={13} color={tc.textMuted} />
          <AppText style={styles.draftBadgeText}>Uploading files...</AppText>
        </View>
      );
    }
    if (draftState === "saving") {
      return (
        <View style={styles.draftBadge}>
          <CloudUpload size={13} color={tc.textMuted} />
          <AppText style={styles.draftBadgeText}>Saving...</AppText>
        </View>
      );
    }
    if (draftState === "queued") {
      return (
        <View style={styles.draftBadge}>
          <CloudUpload size={13} color={tc.accent} />
          <AppText style={styles.draftBadgeText}>
            Saved on this phone · will sync
          </AppText>
        </View>
      );
    }
    if (draftState === "error") {
      return (
        <TouchableOpacity
          style={[styles.draftBadge, styles.draftBadgeError]}
          onPress={() =>
            requestSave({ title, body, attachments, publish: publishFlag }, "now")
          }
        >
          <AppText style={[styles.draftBadgeText, { color: tc.danger }]}>
            Not saved — tap to retry
          </AppText>
        </TouchableOpacity>
      );
    }
    if (draftState === "saved") {
      return (
        <View style={styles.draftBadge}>
          <Check size={13} color={tc.success} />
          <AppText style={styles.draftBadgeText}>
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
        style={styles.noteCard}
      >
        <View style={styles.noteHeader}>
          <View style={{ flex: 1, paddingRight: 10 }}>
            <View style={styles.titleRow}>
              <AppText type="bold" style={styles.noteTitle} numberOfLines={1}>
                {item.title || "Untitled Note"}
              </AppText>
              {noteIsDraft && !isTrashed && (
                <View style={styles.draftPill}>
                  <AppText type="bold" style={styles.draftPillText}>
                    DRAFT
                  </AppText>
                </View>
              )}
            </View>
            {isFromSafetyNet && (
              <View style={styles.safetyNetPill}>
                <BookLock size={12} color={tc.accent} />
                <AppText style={styles.safetyNetPillText}>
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
              <View style={styles.safetyNetPill}>
                <CloudUpload size={12} color={tc.accent} />
                <AppText style={styles.safetyNetPillText}>
                  Waiting to sync
                </AppText>
              </View>
            )}
          </View>

          <View style={styles.actionRow}>
            {!isTrashed ? (
              <>
                <TouchableOpacity
                  onPress={() => openEditPage(item)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={styles.iconBtn}
                >
                  <Edit3 size={17} color={tc.accent} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setNoteToDelete(item)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={styles.iconBtn}
                >
                  <Trash2 size={17} color={tc.danger} />
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity
                  onPress={() => handleRestoreNote(item._id)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={styles.iconBtn}
                >
                  <RotateCcw size={17} color={tc.success} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setNoteToDelete(item)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  style={styles.iconBtn}
                >
                  <Trash2 size={17} color={tc.danger} />
                </TouchableOpacity>
              </>
            )}
          </View>
        </View>

        <AppText style={styles.noteBody} numberOfLines={4}>
          {item.body ||
            (noteAttachmentCount(item) > 0 ? "Attachments only" : "Empty draft...")}
        </AppText>
        {noteAttachmentCount(item) > 0 && (
          <AppText style={styles.metaText}>
            {noteAttachmentCount(item)} attachment
            {noteAttachmentCount(item) === 1 ? "" : "s"}
          </AppText>
        )}

        <View style={styles.noteFooter}>
          <View style={styles.metaRow}>
            <Clock size={12} color={tc.textMuted} />
            <AppText style={styles.metaText}>
              {new Date(item.updatedAt || item.createdAt).toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </AppText>
          </View>

          {isTrashed && item.purgeAfter && (
            <AppText style={styles.purgeText}>
              Purges {new Date(item.purgeAfter).toLocaleDateString()}
            </AppText>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={22} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Personal Notes
        </AppText>
        <TouchableOpacity
          onPress={() => setPasscodeSheet(true)}
          style={styles.backBtn}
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
      <View style={styles.tabContainer}>
        <TouchableOpacity
          onPress={() => setActiveTab("active")}
          style={[styles.tab, activeTab === "active" && styles.activeTab]}
        >
          <AppText
            type="bold"
            style={[
              styles.tabText,
              activeTab === "active" && styles.activeTabText,
            ]}
          >
            Notes ({ownedActiveNotes.length})
          </AppText>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => setActiveTab("trash")}
          style={[styles.tab, activeTab === "trash" && styles.activeTab]}
        >
          <AppText
            type="bold"
            style={[
              styles.tabText,
              activeTab === "trash" && styles.activeTabText,
            ]}
          >
            Trash · 90d ({ownedTrashedNotes.length})
          </AppText>
        </TouchableOpacity>
      </View>

      {/* LIST */}
      {loading && !refreshing && displayedNotes.length === 0 ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={tc.success} />
        </View>
      ) : (
        <FlatList
          data={displayedNotes}
          keyExtractor={(item) => item._id}
          renderItem={renderNoteItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tc.success}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyState}>
              <FileText size={38} color={tc.placeholder} />
              <AppText style={styles.emptyText}>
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
        <TouchableOpacity style={styles.fab} onPress={openCreatePage}>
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
          <SafeAreaView style={styles.iosEditorScreen} edges={["top", "bottom"]}>
            {/* Top Bar */}
            <View style={styles.iosTopBar}>
              <TouchableOpacity
                onPress={handleCloseEditor}
                style={styles.iosBackBtn}
                activeOpacity={0.75}
              >
                <ChevronLeft size={22} color={tc.primary} />
                <AppText style={styles.iosBackText}>Notes</AppText>
              </TouchableOpacity>

              <View style={styles.iosTopRight}>
                {renderDraftStatus()}
                <TouchableOpacity
                  onPress={handleSaveNote}
                  disabled={
                    closing ||
                    isLocked ||
                    (!body.trim() && attachmentCount(attachments) === 0)
                  }
                  style={[
                    styles.iosDoneBtn,
                    (isLocked ||
                      (!body.trim() && attachmentCount(attachments) === 0)) && {
                      opacity: 0.45,
                    },
                  ]}
                  activeOpacity={0.8}
                >
                  {closing ? (
                    <ActivityIndicator size="small" color="#FFF" />
                  ) : (
                    <AppText type="bold" style={styles.iosDoneText}>
                      Done
                    </AppText>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* Full-Page Paper Canvas */}
            <ScrollView
              style={styles.iosPaperScroll}
              contentContainerStyle={styles.iosPaperContent}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <AppText style={styles.iosTimestamp}>
                {new Date(editingNote?.updatedAt || Date.now()).toLocaleString(
                  [],
                  {
                    dateStyle: "long",
                    timeStyle: "short",
                  },
                )}
              </AppText>

              <TextInput
                style={styles.iosTitleInput}
                value={title}
                onChangeText={handleTitleChange}
                editable={!isLocked}
                placeholder="Title"
                placeholderTextColor={tc.placeholder}
                returnKeyType="next"
              />

              <TextInput
                style={styles.iosBodyInput}
                value={body}
                onChangeText={handleBodyChange}
                editable={!isLocked}
                placeholder="Start typing your note..."
                placeholderTextColor={tc.placeholder}
                multiline
                textAlignVertical="top"
              />

              {isVaultNote && (
                <View style={[styles.safetyNetPill, { marginTop: 14 }]}>
                  <BookLock size={12} color={tc.accent} />
                  <AppText style={styles.safetyNetPillText}>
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
        <View style={styles.overlay}>
          <SafeAreaView
            edges={["bottom"]}
            style={[
              styles.confirmCard,
              sheetBottomPadding(styles.confirmCard, sheetInset),
            ]}
          >
            <AppText type="bold" style={styles.confirmTitle}>
              {activeTab === "trash" ? "Delete Forever?" : "Delete Note?"}
            </AppText>
            <AppText style={styles.confirmSub}>
              {activeTab === "trash"
                ? "Hard delete will permanently remove this note right away."
                : "Trash keeps it for 90 days before automatic purge, or you can hard-delete it permanently."}
            </AppText>

            <View style={styles.confirmActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setNoteToDelete(null)}
              >
                <AppText type="bold" style={{ color: tc.textSecondary }}>
                  Cancel
                </AppText>
              </TouchableOpacity>

              {activeTab !== "trash" && (
                <TouchableOpacity
                  style={styles.trashBtn}
                  onPress={() => handleDeleteNote(false)}
                >
                  <AppText
                    type="bold"
                    style={{ color: "#92400E", fontSize: 13 }}
                  >
                    Trash (90d)
                  </AppText>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.hardDeleteBtn}
                onPress={() => handleDeleteNote(true)}
              >
                <AppText type="bold" style={{ color: "#FFF", fontSize: 13 }}>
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
  container: {
    flex: 1,
    backgroundColor: c.background,
  },
  center: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    backgroundColor: c.background,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: c.surfaceAlt,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitle: {
    fontSize: 18,
    color: c.text,
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: c.card,
    padding: 5,
    marginHorizontal: 18,
    marginTop: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
  },
  tab: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: "center",
  },
  activeTab: {
    backgroundColor: c.text,
  },
  tabText: {
    fontSize: 13,
    color: c.textMuted,
  },
  activeTabText: {
    color: c.background,
  },
  listContent: {
    padding: 18,
    paddingBottom: 110,
    flexGrow: 1,
  },
  noteCard: {
    backgroundColor: c.card,
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: c.border,
  },
  noteHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  noteTitle: {
    fontSize: 16,
    color: c.text,
    flexShrink: 1,
  },
  draftPill: {
    backgroundColor: "#FEF3C7",
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  draftPillText: {
    fontSize: 10,
    color: "#92400E",
    letterSpacing: 0.4,
  },
  safetyNetPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 5,
  },
  safetyNetPillText: {
    fontSize: 11,
    color: c.accent,
    fontWeight: "600",
  },
  actionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  iconBtn: {
    padding: 4,
  },
  noteBody: {
    fontSize: 14,
    color: c.textSecondary,
    lineHeight: 20,
    marginBottom: 12,
  },
  noteFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: c.border,
    paddingTop: 10,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  metaText: {
    fontSize: 12,
    color: c.textMuted,
  },
  purgeText: {
    fontSize: 11,
    color: c.danger,
    fontWeight: "600",
  },
  emptyState: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 32,
    marginTop: 80,
  },
  emptyText: {
    fontSize: 14,
    color: c.placeholder,
    textAlign: "center",
    marginTop: 12,
    lineHeight: 20,
  },
  fab: {
    position: "absolute",
    bottom: Platform.OS === "ios" ? 32 : 24,
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: c.primary,
    justifyContent: "center",
    alignItems: "center",
  },

  // Full-page iOS Notes Editor
  iosEditorScreen: {
    flex: 1,
    backgroundColor: c.background,
  },
  iosTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    backgroundColor: c.background,
    paddingTop: 0
  },
  iosBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingVertical: 4,
    paddingRight: 8,
  },
  iosBackText: {
    fontSize: 16,
    color: c.primary,
  },
  iosTopRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  draftBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 10,
  },
  draftBadgeError: {
    backgroundColor: "#FEE2E2",
  },
  draftBadgeText: {
    fontSize: 11.5,
    color: c.textMuted,
    fontWeight: "600",
  },
  iosDoneBtn: {
    backgroundColor: c.primary,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 12,
  },
  iosDoneText: {
    color: "#FFF",
    fontSize: 14,
  },
  iosPaperScroll: {
    flex: 1,
    backgroundColor: c.background,
  },
  iosPaperContent: {
    paddingHorizontal: 22,
    paddingTop: 14,
    paddingBottom: 120,
    flexGrow: 1,
  },
  iosTimestamp: {
    fontSize: 12.5,
    color: c.textMuted,
    textAlign: "center",
    marginBottom: 14,
  },
  iosTitleInput: {
    fontSize: 26,
    fontWeight: "700",
    color: c.text,
    paddingVertical: 6,
    marginBottom: 10,
    letterSpacing: -0.4,
  },
  iosBodyInput: {
    flex: 1,
    minHeight: 380,
    fontSize: 17,
    lineHeight: 26,
    color: c.text,
    paddingTop: 4,
  },

  // Delete modal
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 24,
  },
  confirmCard: {
    backgroundColor: c.modalBackground,
    borderRadius: 24,
    padding: 24,
    width: "100%",
    maxWidth: 360,
    alignItems: "center",
  },
  confirmTitle: {
    fontSize: 18,
    color: c.text,
    marginBottom: 8,
  },
  confirmSub: {
    fontSize: 13,
    color: c.textMuted,
    textAlign: "center",
    lineHeight: 19,
    marginBottom: 22,
  },
  confirmActions: {
    flexDirection: "row",
    gap: 8,
    width: "100%",
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: c.surfaceAlt,
    alignItems: "center",
  },
  trashBtn: {
    flex: 1.1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: "#FEF3C7",
    alignItems: "center",
  },
  hardDeleteBtn: {
    flex: 1.1,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: c.danger,
    alignItems: "center",
  },
}));

// Same passcode lock as Safety Net (src/services/vaultLock.ts).
export default withVaultLock(NotesPage, { area: "notes" });