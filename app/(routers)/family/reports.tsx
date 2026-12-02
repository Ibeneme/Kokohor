import React, { useEffect, useState, useCallback, useMemo } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Plus,
  Trash2,
  Edit,
  X,
  FileText,
  ArrowLeft,
  Clock,
  MessageSquare,
  Send,
  AlertTriangle,
  Search,
  CheckCheck,
  CheckCircle2,
  Ban,
  PauseCircle,
  PlayCircle,
  UserPlus,
  ChevronDown,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  fetchFamilyFeed,
  createContent,
  updateContent,
  deleteContent,
  addFeedComment,
  FeedContent,
} from "@/src/redux/slices/feedSlice";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import { useModalBottomInset, sheetBottomPadding } from "@/src/hooks/useBottomInset";

const ReportsPage = () => {
  const sheetInset = useModalBottomInset();
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    familyId?: string;
    members?: string;
    userId?: string;
    familyName?: string;
  }>();

  const familyId = params.familyId || "";
  const currentUserId = params.userId || "";
  const familyName = params.familyName || "";

  const members = (() => {
    try {
      return params.members ? JSON.parse(params.members) : [];
    } catch {
      return [];
    }
  })();

  const STATUS_OPTIONS = [
    { label: "In Progress", icon: PlayCircle, color: colors.warning },
    { label: "Completed", icon: CheckCircle2, color: colors.success },
    { label: "Blocked", icon: Ban, color: colors.danger },
    { label: "On Hold", icon: PauseCircle, color: colors.textMuted },
    { label: "Under Review", icon: Clock, color: colors.accent },
  ];

  const dispatch = useDispatch<AppDispatch>();
  const { byId, familyIds } = useSelector((state: RootState) => state.feed);

  const reports = useMemo(() => {
    const ids = (familyId && familyIds[familyId]) || [];
    return ids
      .map((id) => byId[id])
      .filter((c): c is FeedContent => !!c && c.type === "report")
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [byId, familyIds, familyId]);

  useFeedSocket({ familyIds: familyId ? [familyId] : [] });

  // UI States
  const [tab, setTab] = useState<"sent" | "received">("sent");
  const [modalVisible, setModalVisible] = useState(false);
  const [commentModalVisible, setCommentModalVisible] = useState(false);
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [memberDropdownVisible, setMemberDropdownVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Expanded State for "Read More"
  const [expandedReports, setExpandedReports] = useState<Set<string>>(
    new Set()
  );

  // Search State
  const [searchQuery, setSearchQuery] = useState("");
  const [isSearchVisible, setIsSearchVisible] = useState(false);

  // Form & Comment State
  const [editingId, setEditingId] = useState<string | null>(null);
  const [reportToDelete, setReportToDelete] = useState<string | null>(null);
  const [activeReport, setActiveReport] = useState<FeedContent | null>(null);
  const [commentText, setCommentText] = useState("");
  const [isSendingComment, setIsSendingComment] = useState(false);

  const [form, setForm] = useState({
    reportName: "",
    workDone: "",
    status: "In Progress",
    completionPercentage: "0",
    sharedWith: [] as string[],
  });

  useEffect(() => {
    if (familyId) dispatch(fetchFamilyFeed({ familyId, type: "report" }));
  }, [familyId, dispatch]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    dispatch(fetchFamilyFeed({ familyId, type: "report" })).finally(() => {
      setRefreshing(false);
      setCommentText("");
    });
  }, [familyId, dispatch]);

  useEffect(() => {
    if (activeReport) {
      const updated = reports.find((r) => r._id === activeReport._id);
      if (updated) setActiveReport(updated);
    }
  }, [reports]);

  const toggleExpand = (id: string) => {
    setExpandedReports((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const filteredReports = reports.filter((report) => {
    const author =
      typeof report.author === "object" ? report.author : null;
    const isSender = author?._id === currentUserId;
    const isSharedWithMe =
      report.meta?.sharedWith?.includes(currentUserId) ?? false;
    const matchesSearch = (report.title || "")
      .toLowerCase()
      .includes(searchQuery.toLowerCase());
    const isCorrectTab =
      tab === "sent" ? isSender : isSharedWithMe && !isSender;
    return isCorrectTab && matchesSearch;
  });

  const openEditModal = (report?: FeedContent) => {
    if (report) {
      setEditingId(report._id);
      setForm({
        reportName: report.title || "",
        workDone: report.body || "",
        status: report.meta?.status || "In Progress",
        completionPercentage: String(report.meta?.completionPercentage ?? 0),
        sharedWith: report.meta?.sharedWith || [],
      });
    } else {
      setEditingId(null);
      setForm({
        reportName: "",
        workDone: "",
        status: "In Progress",
        completionPercentage: "0",
        sharedWith: [],
      });
    }
    setModalVisible(true);
  };

  const handleSaveReport = async () => {
    if (!form.reportName.trim() || !form.workDone.trim()) {
      return appAlert("Missing Info", "Title and details are required.");
    }
    setIsSubmitting(true);
    const meta = {
      status: form.status,
      completionPercentage: Number(form.completionPercentage),
      sharedWith: form.sharedWith,
    };
    try {
      if (editingId) {
        await dispatch(
          updateContent({
            id: editingId,
            changes: { title: form.reportName, body: form.workDone, meta },
          })
        ).unwrap();
      } else {
        await dispatch(
          createContent({
            type: "report",
            family: familyId,
            visibility: "family",
            title: form.reportName,
            body: form.workDone,
            meta,
          })
        ).unwrap();
      }
      setModalVisible(false);
      onRefresh();
    } catch (err) {
      appAlert("Error", "Failed to save report.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePostComment = async () => {
    if (!commentText.trim() || !activeReport) return;
    setIsSendingComment(true);
    try {
      await dispatch(
        addFeedComment({ contentId: activeReport._id, text: commentText })
      ).unwrap();
      setCommentText("");
    } catch (err) {
      appAlert("Error", "Failed to add comment.");
    } finally {
      setIsSendingComment(false);
    }
  };

  const confirmDelete = async () => {
    if (!reportToDelete) return;
    try {
      await dispatch(deleteContent(reportToDelete)).unwrap();
      setDeleteModalVisible(false);
      setReportToDelete(null);
      onRefresh();
    } catch (err) {
      appAlert("Error", "Could not delete.");
    }
  };

  const toggleMemberSelection = (id: string) => {
    setForm((prev) => ({
      ...prev,
      sharedWith: prev.sharedWith.includes(id)
        ? prev.sharedWith.filter((x) => x !== id)
        : [...prev.sharedWith, id],
    }));
  };

  const getStatusVisuals = (status: string) => {
    switch (status) {
      case "Completed":
        return { color: colors.success, bg: colors.success + "26" };
      case "Blocked":
        return { color: colors.danger, bg: colors.danger + "26" };
      case "On Hold":
        return { color: colors.textMuted, bg: colors.border + "66" };
      case "Under Review":
        return { color: colors.accent, bg: colors.accent + "26" };
      default:
        return { color: colors.warning, bg: colors.warning + "26" };
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      {/* NAVBAR */}
      <View style={[styles.navBar, { backgroundColor: colors.surface, borderBottomColor: colors.divider }]}>
        <TouchableOpacity onPress={() => router.back()} style={styles.navIcon}>
          <ArrowLeft size={24} color={colors.text} />
        </TouchableOpacity>
        {!isSearchVisible ? (
          <>
            <AppText type="bold" style={[styles.navTitle, { color: colors.text }]}>
              {familyName} Reports
            </AppText>
            <TouchableOpacity
              onPress={() => setIsSearchVisible(true)}
              style={styles.navIcon}
            >
              <Search size={22} color={colors.text} />
            </TouchableOpacity>
          </>
        ) : (
          <View style={[styles.searchContainer, { backgroundColor: colors.inputBackground }]}>
            <TextInput
              style={[styles.searchInput, { color: colors.text }]}
              placeholder="Search reports..."
              placeholderTextColor={colors.placeholder}
              autoFocus
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            <TouchableOpacity
              onPress={() => {
                setIsSearchVisible(false);
                setSearchQuery("");
              }}
            >
              <X size={20} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* TABS */}
      <View style={styles.tabWrapper}>
        <View style={[styles.tabBackground as any, { backgroundColor: colors.inputBackground }]}>
          {["sent", "received"].map((t: any) => (
            <TouchableOpacity
              key={t}
              style={[
                styles.tabItem,
                tab === t && [styles.tabActive, { backgroundColor: colors.card }],
              ]}
              onPress={() => setTab(t)}
            >
              <AppText
                type="bold"
                style={[
                  styles.tabTextBase,
                  { color: tab === t ? colors.text : colors.textMuted },
                ]}
              >
                {t.toUpperCase()}
              </AppText>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <FlatList
        data={filteredReports}
        keyExtractor={(item) => item._id}
        renderItem={({ item }) => {
          const author = typeof item.author === "object" ? item.author : null;
          const status = item.meta?.status || "In Progress";
          const completionPercentage = item.meta?.completionPercentage ?? 0;
          const workDone = item.body || "";
          const visuals = getStatusVisuals(status);
          const isExpanded = expandedReports.has(item._id);
          const needsReadMore = workDone.length > 100;

          return (
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View
                style={[styles.cardAccent, { backgroundColor: visuals.color }]}
              />
              <View style={styles.cardBody}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <AppText type="bold" style={[styles.reportTitle, { color: colors.text }]}>
                      {item.title}
                    </AppText>
                    <View style={styles.dateRow}>
                      <Clock size={12} color={colors.textMuted} />
                      <AppText style={[styles.dateLabel, { color: colors.textMuted }]}>
                        {new Date(item.createdAt).toLocaleDateString()}
                      </AppText>
                    </View>
                  </View>
                  <View
                    style={[styles.statusPill, { backgroundColor: visuals.bg }]}
                  >
                    <AppText
                      style={[styles.statusPillText, { color: visuals.color }]}
                    >
                      {status}
                    </AppText>
                  </View>
                </View>

                {/* WORK DONE SECTION WITH READ MORE */}
                <View style={styles.contentSection}>
                  <AppText
                    style={[styles.reportPreview, { color: colors.textMuted }]}
                    numberOfLines={isExpanded ? undefined : 3}
                  >
                    {workDone}
                  </AppText>
                  {needsReadMore && (
                    <TouchableOpacity
                      onPress={() => toggleExpand(item._id)}
                      style={styles.readMoreBtn}
                    >
                      <AppText type="bold" style={[styles.readMoreText, { color: colors.primary }]}>
                        {isExpanded ? "Show Less" : "Read More..."}
                      </AppText>
                    </TouchableOpacity>
                  )}
                </View>

                <View style={styles.progressRow}>
                  <View style={[styles.progressTrack, { backgroundColor: colors.border }]}>
                    <View
                      style={[
                        styles.progressIndicator,
                        {
                          width: `${completionPercentage}%`,
                          backgroundColor: visuals.color,
                        },
                      ]}
                    />
                  </View>
                  <AppText style={[styles.progressValue, { color: colors.text }]}>
                    {completionPercentage}%
                  </AppText>
                </View>
                <View style={[styles.cardActions, { borderTopColor: colors.divider }]}>
                  <TouchableOpacity
                    style={styles.commentTrigger}
                    onPress={() => {
                      setActiveReport(item);
                      setCommentModalVisible(true);
                    }}
                  >
                    <MessageSquare size={18} color={colors.textMuted} />
                    <AppText style={[styles.commentStats, { color: colors.textMuted }]}>
                      {item.comments?.filter((c) => !c.isDeleted).length || 0}
                    </AppText>
                  </TouchableOpacity>
                  {author?._id === currentUserId && (
                    <View style={styles.ownerControls}>
                      <TouchableOpacity
                        onPress={() => openEditModal(item)}
                        style={styles.iconButton}
                      >
                        <Edit size={18} color={colors.textMuted} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setReportToDelete(item._id);
                          setDeleteModalVisible(true);
                        }}
                        style={styles.iconButton}
                      >
                        <Trash2 size={18} color={colors.danger} />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </View>
            </View>
          );
        }}
        contentContainerStyle={styles.scrollList}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      />

      <TouchableOpacity
        style={[styles.floatingButton, { backgroundColor: colors.text }]}
        onPress={() => openEditModal()}
      >
        <Plus size={28} color={colors.background} />
      </TouchableOpacity>

      {/* CREATE / EDIT MODAL */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior="padding"
          style={[styles.fullOverlay, { backgroundColor: colors.overlay }]}
        >
          <View style={[styles.bottomSheet, { backgroundColor: colors.modalBackground }, sheetBottomPadding(styles.bottomSheet, sheetInset)]}>
            <View style={[styles.sheetHeader, { borderBottomColor: colors.divider }]}>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={24} color={colors.text} />
              </TouchableOpacity>
              <AppText type="bold" style={[styles.sheetTitle, { color: colors.text }]}>
                {editingId ? "Update Report" : "New Report"}
              </AppText>
              <TouchableOpacity onPress={handleSaveReport}>
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <AppText type="bold" style={{ color: colors.primary }}>
                    Save
                  </AppText>
                )}
              </TouchableOpacity>
            </View>

            <ScrollView
              style={styles.sheetBody}
              showsVerticalScrollIndicator={false}
            >
              <AppText style={[styles.inputLabel, { color: colors.text }]}>Report Title *</AppText>
              <TextInput
                style={[styles.textInput, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
                value={form.reportName}
                onChangeText={(t) => setForm({ ...form, reportName: t })}
                placeholder="Enter title..."
                placeholderTextColor={colors.placeholder}
              />
              <AppText style={[styles.inputLabel, { color: colors.text }]}>Work Details *</AppText>
              <TextInput
                style={[styles.textInput, styles.longInput, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
                value={form.workDone}
                onChangeText={(t) => setForm({ ...form, workDone: t })}
                multiline
                placeholder="What did you achieve?"
                placeholderTextColor={colors.placeholder}
              />
              <AppText style={[styles.inputLabel, { color: colors.text }]}>Status</AppText>
              <View style={styles.statusGrid}>
                {STATUS_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.label}
                    onPress={() => setForm({ ...form, status: opt.label })}
                    style={[
                      styles.statusItem,
                      { borderColor: colors.border },
                      form.status === opt.label && {
                        borderColor: opt.color,
                        backgroundColor: opt.color + "15",
                      },
                    ]}
                  >
                    <opt.icon
                      size={18}
                      color={form.status === opt.label ? opt.color : colors.textMuted}
                    />
                    <AppText
                      style={[
                        styles.statusItemText,
                        { color: colors.textMuted },
                        form.status === opt.label && {
                          color: opt.color,
                          fontWeight: "bold",
                        },
                      ]}
                    >
                      {opt.label}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </View>
              <AppText style={[styles.inputLabel, { color: colors.text }]}>
                Completion ({form.completionPercentage}%)
              </AppText>
              <TextInput
                style={[styles.textInput, { backgroundColor: colors.inputBackground, borderColor: colors.border, color: colors.text }]}
                keyboardType="numeric"
                value={form.completionPercentage}
                onChangeText={(t) =>
                  setForm({ ...form, completionPercentage: t })
                }
                placeholderTextColor={colors.placeholder}
              />
              <AppText style={[styles.inputLabel, { color: colors.text }]}>Shared With</AppText>
              <TouchableOpacity
                style={[styles.dropdownTrigger, { backgroundColor: colors.inputBackground, borderColor: colors.border }]}
                onPress={() => setMemberDropdownVisible(!memberDropdownVisible)}
              >
                <View style={styles.rowCenter}>
                  <UserPlus size={18} color={colors.textMuted} />
                  <AppText style={[styles.dropdownPlaceholder, { color: colors.textMuted }]}>
                    {form.sharedWith.length > 0
                      ? `${form.sharedWith.length} Members Selected`
                      : "Select team members"}
                  </AppText>
                </View>
                <ChevronDown size={20} color={colors.textMuted} />
              </TouchableOpacity>
              {memberDropdownVisible && (
                <View style={[styles.dropdownContent, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  {members
                    .filter((m: any) => m._id !== currentUserId)
                    .map((m: any) => {
                      const isSelected = form.sharedWith.includes(m._id);
                      return (
                        <TouchableOpacity
                          key={m._id}
                          style={[styles.dropdownItem, { borderBottomColor: colors.divider }]}
                          onPress={() => toggleMemberSelection(m._id)}
                        >
                          <AppText style={[styles.memberItemText, { color: colors.text }]}>
                            {m.firstName} {m.lastName}
                          </AppText>
                          <View
                            style={[
                              styles.checkbox,
                              { borderColor: colors.border },
                              isSelected && { backgroundColor: colors.text, borderColor: colors.text },
                            ]}
                          >
                            {isSelected && (
                              <CheckCircle2 size={16} color={colors.background} />
                            )}
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                </View>
              )}
              <View style={styles.chipContainer}>
                {members
                  .filter((m: any) => form.sharedWith.includes(m._id))
                  .map((m: any) => (
                    <View key={m._id} style={[styles.selectedChip, { backgroundColor: colors.text }]}>
                      <AppText style={[styles.chipText, { color: colors.background }]}>{m.firstName}</AppText>
                      <TouchableOpacity
                        onPress={() => toggleMemberSelection(m._id)}
                      >
                        <X size={14} color={colors.background} />
                      </TouchableOpacity>
                    </View>
                  ))}
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* FEEDBACK (COMMENTS) MODAL */}
      <Modal visible={commentModalVisible} transparent animationType="slide">
        <View style={[styles.fullOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.bottomSheet, { height: "80%", backgroundColor: colors.modalBackground }, sheetBottomPadding(styles.bottomSheet, sheetInset)]}>
            <View style={[styles.sheetHeader, { borderBottomColor: colors.divider }]}>
              <AppText type="bold" style={[styles.sheetTitle, { color: colors.text }]}>
                Feedback
              </AppText>
              <TouchableOpacity onPress={() => setCommentModalVisible(false)}>
                <X size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={activeReport?.comments?.filter((c) => !c.isDeleted) || []}
              keyExtractor={(item) => item._id}
              contentContainerStyle={{ padding: 20 }}
              renderItem={({ item }) => {
                const commentAuthor =
                  typeof item.author === "object" ? item.author : null;
                const isMine = commentAuthor?._id === currentUserId;
                const authorName = commentAuthor
                  ? `${commentAuthor.firstName} ${commentAuthor.lastName}`
                  : "Unknown User";

                return (
                  <View
                    style={[
                      styles.commentBubble,
                      isMine && styles.commentBubbleSent,
                    ]}
                  >
                    <View style={styles.commentHeader}>
                      <AppText style={[styles.commentAuthor, { color: colors.textMuted }]}>
                        {isMine ? "You" : authorName}
                      </AppText>
                      <AppText style={[styles.commentDate, { color: colors.textMuted }]}>
                        {new Date(item.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.commentMessageContainer,
                        { backgroundColor: colors.inputBackground },
                        isMine && { backgroundColor: colors.chatBubbleMine, borderTopLeftRadius: 16, borderTopRightRadius: 4 },
                      ]}
                    >
                      <AppText
                        style={[
                          styles.commentMessage,
                          { color: colors.text },
                          isMine && { color: colors.chatBubbleMineText },
                        ]}
                      >
                        {item.text}
                      </AppText>
                    </View>
                  </View>
                );
              }}
              ListEmptyComponent={
                <View style={styles.emptyComments}>
                  <MessageSquare size={48} color={colors.border} />
                  <AppText style={{ color: colors.textMuted, marginTop: 10 }}>
                    No feedback yet.
                  </AppText>
                </View>
              }
            />
            <View style={[styles.commentComposer, { borderTopColor: colors.divider, backgroundColor: colors.modalBackground }]}>
              <TextInput
                style={[styles.composerInput, { backgroundColor: colors.inputBackground, color: colors.text }]}
                placeholder="Type your feedback..."
                placeholderTextColor={colors.placeholder}
                value={commentText}
                onChangeText={setCommentText}
                multiline
              />
              <TouchableOpacity
                style={[styles.composerSend, { backgroundColor: colors.text }]}
                onPress={handlePostComment}
                disabled={isSendingComment || !commentText.trim()}
              >
                {isSendingComment ? (
                  <ActivityIndicator size="small" color={colors.background} />
                ) : (
                  <Send size={20} color={colors.background} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* DELETE CONFIRMATION */}
      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View style={[styles.centeredDim, { backgroundColor: colors.overlay }]}>
          <View style={[styles.confirmBox, { backgroundColor: colors.modalBackground }]}>
            <AlertTriangle
              size={40}
              color={colors.danger}
              style={{ alignSelf: "center", marginBottom: 15 }}
            />
            <AppText type="bold" style={[styles.confirmTitle, { color: colors.text }]}>
              Delete Report?
            </AppText>
            <View style={styles.confirmButtons as any}>
              <TouchableOpacity
                style={[styles.cancelAction, { backgroundColor: colors.inputBackground }]}
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText style={{ color: colors.text }}>Cancel</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.deleteAction, { backgroundColor: colors.danger }]}
                onPress={confirmDelete}
              >
                <AppText style={{ color: colors.background }}>Delete</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  navBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 16,
    height: 60,
    borderBottomWidth: 1,
  },
  navTitle: { flex: 1, fontSize: 18, textAlign: "center" },
  navIcon: { padding: 8 },
  searchContainer: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 40,
  },
  searchInput: { flex: 1, fontSize: 15 },
  tabWrapper: { padding: 16 },
  tabBackground: {
    flexDirection: "row",
    borderRadius: 12,
    padding: 4,
  },
  tabItem: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 10,
  },
  tabActive: { elevation: 2 },
  tabTextBase: { fontSize: 13 },
  scrollList: { padding: 16, paddingBottom: 100 },
  card: {
    borderRadius: 16,
    marginBottom: 16,
    borderWidth: 1,
    overflow: "hidden",
  },
  cardAccent: { height: 4 },
  cardBody: { padding: 16 },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  reportTitle: { fontSize: 16 },
  dateRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 4 },
  dateLabel: { fontSize: 12 },
  statusPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  statusPillText: { fontSize: 11, fontWeight: "800" },
  contentSection: { marginBottom: 15 },
  reportPreview: { fontSize: 14, lineHeight: 20 },
  readMoreBtn: { marginTop: 4 },
  readMoreText: { fontSize: 12 },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 18,
  },
  progressTrack: {
    flex: 1,
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
  },
  progressIndicator: { height: "100%" },
  progressValue: { fontSize: 12, fontWeight: "bold" },
  cardActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
    paddingTop: 12,
  },
  commentTrigger: { flexDirection: "row", alignItems: "center", gap: 6 },
  commentStats: { fontSize: 14 },
  ownerControls: { flexDirection: "row", gap: 16 },
  iconButton: { padding: 2 },
  floatingButton: {
    position: "absolute",
    bottom: 96,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    justifyContent: "center",
    alignItems: "center",
    elevation: 6,
  },
  fullOverlay: {
    flex: 1,
    justifyContent: "flex-end",
  },
  bottomSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: "90%",
  },
  sheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 20,
    borderBottomWidth: 1,
  },
  sheetTitle: { fontSize: 18 },
  sheetBody: { padding: 20 },
  inputLabel: {
    fontSize: 14,
    fontWeight: "700",
    marginBottom: 10,
  },
  textInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
  },
  longInput: { height: 100, textAlignVertical: "top" },
  statusGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 20,
  },
  statusItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1.5,
  },
  statusItemText: { fontSize: 13 },
  dropdownTrigger: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  rowCenter: { flexDirection: "row", alignItems: "center", gap: 10 },
  dropdownPlaceholder: { fontSize: 14 },
  dropdownContent: {
    borderWidth: 1,
    borderRadius: 12,
    marginBottom: 20,
    overflow: "hidden",
  },
  dropdownItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 15,
    borderBottomWidth: 1,
  },
  memberItemText: { fontSize: 14 },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
  },
  chipContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: 20,
  },
  selectedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
  },
  chipText: { fontSize: 12, fontWeight: "bold" },
  centeredDim: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  confirmBox: {
    width: "85%",
    borderRadius: 24,
    padding: 24,
  },
  confirmTitle: { fontSize: 18, textAlign: "center", marginBottom: 20 },
  confirmButtons: { flexDirection: "row", gap: 12 },
  cancelAction: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  deleteAction: {
    flex: 1,
    height: 50,
    borderRadius: 12,
    justifyContent: "center",
    alignItems: "center",
  },
  commentBubble: { marginBottom: 20, maxWidth: "85%", alignSelf: "flex-start" },
  commentBubbleSent: { alignSelf: "flex-end" },
  commentHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  commentAuthor: { fontSize: 11, fontWeight: "bold" },
  commentDate: { fontSize: 10, marginLeft: 8 },
  commentMessageContainer: {
    padding: 12,
    borderRadius: 16,
    borderTopLeftRadius: 4,
  },
  commentMessage: { fontSize: 14, lineHeight: 20 },
  commentComposer: {
    flexDirection: "row",
    padding: 16,
    borderTopWidth: 1,
    alignItems: "center",
  },
  composerInput: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    maxHeight: 100,
    marginRight: 10,
    fontSize: 15,
  },
  composerSend: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: "center",
    alignItems: "center",
  },
  emptyComments: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingVertical: 50,
  },
});

export default ReportsPage;
