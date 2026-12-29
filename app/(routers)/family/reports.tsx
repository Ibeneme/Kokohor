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
import { SelectModal } from "@/src/ui/Select";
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
    <SafeAreaView className="flex-1 bg-background">
      {/* NAVBAR */}
      <View className="flex-row items-center px-4 h-15 border-b bg-surface border-b-divider">
        <TouchableOpacity onPress={() => router.back()} className="p-2">
          <ArrowLeft size={24} color={colors.text} />
        </TouchableOpacity>
        {!isSearchVisible ? (
          <>
            <AppText type="bold" className="flex-1 text-[18px] text-center text-text">
              {familyName} Reports
            </AppText>
            <TouchableOpacity
              onPress={() => setIsSearchVisible(true)}
              className="p-2"
            >
              <Search size={22} color={colors.text} />
            </TouchableOpacity>
          </>
        ) : (
          <View className="flex-1 flex-row items-center rounded-[8px] px-2.5 h-10 bg-input-background">
            <TextInput
              className="flex-1 text-[15px] text-text"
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
      <View className="p-4">
        <View className="flex-row rounded-[12px] p-1 bg-input-background">
          {["sent", "received"].map((t: any) => (
            <TouchableOpacity
              key={t}
              className={`flex-1 py-2.5 items-center rounded-[10px] ${tab === t ? "bg-card" : ""}`}
              style={[tab === t && styles.tabActive]}
              onPress={() => setTab(t)}
            >
              <AppText
                type="bold"
                className={`text-[13px] ${tab === t ? "text-text" : "text-text-muted"}`}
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
            <View className="rounded-[16px] mb-4 border overflow-hidden bg-card border-border">
              <View
                className="h-1"
                style={{ backgroundColor: visuals.color }}
              />
              <View className="p-4">
                <View className="flex-row justify-between mb-3">
                  <View className="flex-1">
                    <AppText type="bold" className="text-[16px] text-text">
                      {item.title}
                    </AppText>
                    <View className="flex-row items-center gap-[5px] mt-1">
                      <Clock size={12} color={colors.textMuted} />
                      <AppText className="text-[12px] text-text-muted">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </AppText>
                    </View>
                  </View>
                  <View
                    className="px-2.5 py-1 rounded-[12px]"
                    style={{ backgroundColor: visuals.bg }}
                  >
                    <AppText
                      className="text-[11px] font-extrabold"
                      style={{ color: visuals.color }}
                    >
                      {status}
                    </AppText>
                  </View>
                </View>

                {/* WORK DONE SECTION WITH READ MORE */}
                <View className="mb-[15px]">
                  <AppText
                    className="text-[14px] leading-[20px] text-text-muted"
                    numberOfLines={isExpanded ? undefined : 3}
                  >
                    {workDone}
                  </AppText>
                  {needsReadMore && (
                    <TouchableOpacity
                      onPress={() => toggleExpand(item._id)}
                      className="mt-1"
                    >
                      <AppText type="bold" className="text-[12px] text-primary">
                        {isExpanded ? "Show Less" : "Read More..."}
                      </AppText>
                    </TouchableOpacity>
                  )}
                </View>

                <View className="flex-row items-center gap-3 mb-4.5">
                  <View className="flex-1 h-1.5 rounded-[3px] overflow-hidden bg-border">
                    <View
                      className="h-full"
                      style={{
                          width: `${completionPercentage}%`,
                          backgroundColor: visuals.color,
                        }}
                    />
                  </View>
                  <AppText className="text-[12px] font-bold text-text">
                    {completionPercentage}%
                  </AppText>
                </View>
                <View className="flex-row justify-between border-t pt-3 border-t-divider">
                  <TouchableOpacity
                    className="flex-row items-center gap-1.5"
                    onPress={() => {
                      setActiveReport(item);
                      setCommentModalVisible(true);
                    }}
                  >
                    <MessageSquare size={18} color={colors.textMuted} />
                    <AppText className="text-[14px] text-text-muted">
                      {item.comments?.filter((c) => !c.isDeleted).length || 0}
                    </AppText>
                  </TouchableOpacity>
                  {author?._id === currentUserId && (
                    <View className="flex-row gap-4">
                      <TouchableOpacity
                        onPress={() => openEditModal(item)}
                        className="p-0.5"
                      >
                        <Edit size={18} color={colors.textMuted} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          setReportToDelete(item._id);
                          setDeleteModalVisible(true);
                        }}
                        className="p-0.5"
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
        contentContainerClassName="p-4 pb-25"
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
        className="absolute bottom-24 right-6 w-15 h-15 rounded-[30px] justify-center items-center bg-text"
        onPress={() => openEditModal()}
      >
        <Plus size={28} color={colors.background} />
      </TouchableOpacity>

      {/* CREATE / EDIT MODAL */}
      <Modal visible={modalVisible} transparent animationType="slide">
        <KeyboardAvoidingView
          behavior="padding"
          className="flex-1 justify-end bg-overlay"
        >
          <View className="rounded-tl-[28px] rounded-tr-[28px] max-h-[90%] bg-modal-background" style={sheetBottomPadding(styles.bottomSheet, sheetInset)}>
            <View className="flex-row justify-between p-5 border-b border-b-divider">
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <X size={24} color={colors.text} />
              </TouchableOpacity>
              <AppText type="bold" className="text-[18px] text-text">
                {editingId ? "Update Report" : "New Report"}
              </AppText>
              <TouchableOpacity onPress={handleSaveReport}>
                {isSubmitting ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <AppText type="bold" className="text-primary">
                    Save
                  </AppText>
                )}
              </TouchableOpacity>
            </View>

            <ScrollView
              className="p-5"
              showsVerticalScrollIndicator={false}
            >
              <AppText className="text-[14px] font-bold mb-2.5 text-text">Report Title *</AppText>
              <TextInput
                className="border rounded-[12px] p-3 mb-5 bg-input-background border-border text-text"
                value={form.reportName}
                onChangeText={(t) => setForm({ ...form, reportName: t })}
                placeholder="Enter title..."
                placeholderTextColor={colors.placeholder}
              />
              <AppText className="text-[14px] font-bold mb-2.5 text-text">Work Details *</AppText>
              <TextInput
                className="border rounded-[12px] p-3 mb-5 h-25 bg-input-background border-border text-text"
                style={styles.longInput}
                value={form.workDone}
                onChangeText={(t) => setForm({ ...form, workDone: t })}
                multiline
                placeholder="What did you achieve?"
                placeholderTextColor={colors.placeholder}
              />
              <AppText className="text-[14px] font-bold mb-2.5 text-text">Status</AppText>
              <View className="flex-row flex-wrap gap-2.5 mb-5">
                {STATUS_OPTIONS.map((opt) => (
                  <TouchableOpacity
                    key={opt.label}
                    onPress={() => setForm({ ...form, status: opt.label })}
                    className="flex-row items-center gap-2 p-2.5 rounded-[12px] border-[1.5px] border-border"
                    style={[form.status === opt.label && {
                        borderColor: opt.color,
                        backgroundColor: opt.color + "15",
                      }]}
                  >
                    <opt.icon
                      size={18}
                      color={form.status === opt.label ? opt.color : colors.textMuted}
                    />
                    <AppText
                      className={`text-[13px] text-text-muted ${form.status === opt.label ? "font-bold" : ""}`}
                      style={[form.status === opt.label && { color: opt.color }]}
                    >
                      {opt.label}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </View>
              <AppText className="text-[14px] font-bold mb-2.5 text-text">
                Completion ({form.completionPercentage}%)
              </AppText>
              <TextInput
                className="border rounded-[12px] p-3 mb-5 bg-input-background border-border text-text"
                keyboardType="numeric"
                value={form.completionPercentage}
                onChangeText={(t) =>
                  setForm({ ...form, completionPercentage: t })
                }
                placeholderTextColor={colors.placeholder}
              />
              <AppText className="text-[14px] font-bold mb-2.5 text-text">Shared With</AppText>
              <TouchableOpacity
                className="flex-row justify-between items-center border rounded-[12px] p-3.5 mb-2.5 bg-input-background border-border"
                onPress={() => setMemberDropdownVisible(true)}
              >
                <View className="flex-row items-center gap-2.5">
                  <UserPlus size={18} color={colors.textMuted} />
                  <AppText className="text-[14px] text-text-muted">
                    {form.sharedWith.length > 0
                      ? `${form.sharedWith.length} Members Selected`
                      : "Select team members"}
                  </AppText>
                </View>
                <ChevronDown size={20} color={colors.textMuted} />
              </TouchableOpacity>
              <SelectModal
                visible={memberDropdownVisible}
                onClose={() => setMemberDropdownVisible(false)}
                title="Shared With"
                multiple
                options={members
                  .filter((m: any) => m._id !== currentUserId)
                  .map((m: any) => ({ value: m._id, label: `${m.firstName} ${m.lastName}` }))}
                value={form.sharedWith}
                onSelect={toggleMemberSelection}
              />
              <View className="flex-row flex-wrap gap-2 mb-5">
                {members
                  .filter((m: any) => form.sharedWith.includes(m._id))
                  .map((m: any) => (
                    <View key={m._id} className="flex-row items-center gap-1.5 py-1.5 px-3 rounded-[20px] bg-text">
                      <AppText className="text-[12px] font-bold text-background">{m.firstName}</AppText>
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
        <View className="flex-1 justify-end bg-overlay">
          <View className="rounded-tl-[28px] rounded-tr-[28px] max-h-[90%] h-[80%] bg-modal-background" style={sheetBottomPadding(styles.bottomSheet, sheetInset)}>
            <View className="flex-row justify-between p-5 border-b border-b-divider">
              <AppText type="bold" className="text-[18px] text-text">
                Feedback
              </AppText>
              <TouchableOpacity onPress={() => setCommentModalVisible(false)}>
                <X size={24} color={colors.text} />
              </TouchableOpacity>
            </View>
            <FlatList
              data={activeReport?.comments?.filter((c) => !c.isDeleted) || []}
              keyExtractor={(item) => item._id}
              contentContainerClassName="p-5"
              renderItem={({ item }) => {
                const commentAuthor =
                  typeof item.author === "object" ? item.author : null;
                const isMine = commentAuthor?._id === currentUserId;
                const authorName = commentAuthor
                  ? `${commentAuthor.firstName} ${commentAuthor.lastName}`
                  : "Unknown User";

                return (
                  <View
                    className={`mb-5 max-w-[85%] ${isMine ? "self-end" : "self-start"}`}
                  >
                    <View className="flex-row justify-between mb-1 px-1">
                      <AppText className="text-[11px] font-bold text-text-muted">
                        {isMine ? "You" : authorName}
                      </AppText>
                      <AppText className="text-[10px] ml-2 text-text-muted">
                        {new Date(item.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </AppText>
                    </View>
                    <View
                      className={`p-3 rounded-[16px] ${isMine ? "rounded-tl-[16px] bg-chat-bubble-mine" : "rounded-tl-[4px] bg-input-background"} ${isMine ? "rounded-tr-[4px]" : ""}`}
                    >
                      <AppText
                        className={`text-[14px] leading-[20px] ${isMine ? "text-chat-bubble-mine-text" : "text-text"}`}
                      >
                        {item.text}
                      </AppText>
                    </View>
                  </View>
                );
              }}
              ListEmptyComponent={
                <View className="flex-1 justify-center items-center py-12.5">
                  <MessageSquare size={48} color={colors.border} />
                  <AppText className="text-text-muted mt-2.5">
                    No feedback yet.
                  </AppText>
                </View>
              }
            />
            <View className="flex-row p-4 border-t items-center border-t-divider bg-modal-background">
              <TextInput
                className="flex-1 rounded-[20px] px-4 py-2.5 max-h-25 mr-2.5 text-[15px] bg-input-background text-text"
                placeholder="Type your feedback..."
                placeholderTextColor={colors.placeholder}
                value={commentText}
                onChangeText={setCommentText}
                multiline
              />
              <TouchableOpacity
                className="w-11 h-11 rounded-[22px] justify-center items-center bg-text"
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
        <View className="flex-1 justify-center items-center bg-overlay">
          <View className="w-[85%] rounded-[24px] p-6 bg-modal-background">
            <AlertTriangle
              size={40}
              color={colors.danger}
              style={{ alignSelf: "center", marginBottom: 15 }}
            />
            <AppText type="bold" className="text-[18px] text-center mb-5 text-text">
              Delete Report?
            </AppText>
            <View className="flex-row gap-3">
              <TouchableOpacity
                className="flex-1 h-12.5 rounded-[12px] justify-center items-center bg-input-background"
                onPress={() => setDeleteModalVisible(false)}
              >
                <AppText className="text-text">Cancel</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 h-12.5 rounded-[12px] justify-center items-center bg-danger"
                onPress={confirmDelete}
              >
                <AppText className="text-background">Delete</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  tabActive: { elevation: 2 },
  bottomSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: "90%",
  },
  longInput: { textAlignVertical: "top" },
});

export default ReportsPage;
