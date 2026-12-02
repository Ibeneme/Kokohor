import React, { useEffect, useState, useMemo } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  ScrollView,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Plus,
  Trash2,
  Edit,
  ArrowLeft,
  Clock,
  AlertTriangle,
  User,
  Calendar,
  ChevronDown,
  ChevronUp,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  fetchFamilyFeed,
  deleteContent,
  FeedContent,
} from "@/src/redux/slices/feedSlice";
import { useFeedSocket } from "@/src/hooks/useFeedSocket";
import { getFamilyById } from "@/src/redux/slices/familySlice";
import { useTheme } from "@/src/contexts/ThemeProvider";

import { makeThemedStyles } from "@/src/theme/themed";
type TaskStatus = "all" | "pending" | "in-progress" | "completed";

// ──────────────────────────────────────────────────────────────
//             SUB-COMPONENT: EXPANDABLE DETAILS (Read More)
// ──────────────────────────────────────────────────────────────
const ExpandableDetails = ({ text }: { text: string }) => {
  const styles = useStyles();

  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const TEXT_LIMIT = 150;

  if (!text) return null;
  if (text.length <= TEXT_LIMIT) {
    return <AppText style={[styles.detailsText, { color: colors.textMuted }]}>{text}</AppText>;
  }

  return (
    <View style={styles.detailsContainer}>
      <AppText style={[styles.detailsText, { color: colors.textMuted }]}>
        {expanded ? text : `${text.substring(0, TEXT_LIMIT)}...`}
      </AppText>
      <TouchableOpacity
        onPress={() => setExpanded(!expanded)}
        style={styles.readMoreBtn}
      >
        <AppText style={[styles.readMoreText, { color: colors.accent }]}>
          {expanded ? "Show Less" : "Read More"}
        </AppText>
        {expanded ? (
          <ChevronUp size={14} color={colors.accent} />
        ) : (
          <ChevronDown size={14} color={colors.accent} />
        )}
      </TouchableOpacity>
    </View>
  );
};

// ──────────────────────────────────────────────────────────────
//                     MAIN COMPONENT
// ──────────────────────────────────────────────────────────────
const FamilyTasksPage = () => {
  const styles = useStyles();

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { colors } = useTheme();
  const { familyId, familyName } = useLocalSearchParams<{
    familyId: string;
    familyName: string;
  }>();

  // Requirements Check: Accessing current user for permission logic
  const { user: currentUser } = useSelector((state: RootState) => state.user);
  const { loading, byId, familyIds } = useSelector(
    (state: RootState) => state.feed
  );

  const [activeFilter, setActiveFilter] = useState<TaskStatus>("all");
  const [deleteModalVisible, setDeleteModalVisible] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [memberMap, setMemberMap] = useState<Record<string, string>>({});

  useFeedSocket({ familyIds: familyId ? [familyId as string] : [] });

  useEffect(() => {
    if (familyId) dispatch(fetchFamilyFeed({ familyId, type: "task" }));
  }, [familyId]);

  useEffect(() => {
    const loadMembers = async () => {
      if (!familyId) return;
      try {
        const response: any = await dispatch(getFamilyById(familyId)).unwrap();
        const members = response?.family?.members || [];
        const map: Record<string, string> = {};
        members.forEach((m: any) => {
          map[m._id] = `${m.firstName} ${m.lastName}`;
        });
        setMemberMap(map);
      } catch (err) {
        console.error("Failed to fetch members:", err);
      }
    };
    loadMembers();
  }, [familyId]);

  const tasks = useMemo(() => {
    const ids = (familyId && familyIds[familyId as string]) || [];
    return ids
      .map((id) => byId[id])
      .filter((c): c is FeedContent => !!c && c.type === "task")
      .sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
  }, [byId, familyIds, familyId]);

  const filteredTasks = useMemo(() => {
    if (activeFilter === "all") return tasks;
    return tasks.filter((task) => task.meta?.status === activeFilter);
  }, [tasks, activeFilter]);

  const onConfirmDelete = async () => {
    if (selectedTaskId) {
      await dispatch(deleteContent(selectedTaskId));
      setDeleteModalVisible(false);
      setSelectedTaskId(null);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return colors.success;
      case "in-progress":
        return colors.accent;
      default:
        return colors.warning;
    }
  };

  const renderTask = ({ item }: { item: FeedContent }) => {
    const author = typeof item.author === "object" ? item.author : null;
    const status = item.meta?.status || "pending";
    const assignedToId = item.meta?.assignedTo;
    // Requirements (III): Only the creator can edit or delete
    const isCreator = author?._id === currentUser?._id;

    return (
      <View style={[styles.taskCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {/* Card Header: Status and Posted Date */}
        <View style={styles.cardHeader}>
          <View
            style={[
              styles.statusBadge,
              { backgroundColor: getStatusColor(status) + "15" },
            ]}
          >
            <AppText
              style={[
                styles.statusText,
                { color: getStatusColor(status) },
              ]}
            >
              {status.toUpperCase()}
            </AppText>
          </View>
          <View style={styles.headerDateRow}>
            <Calendar size={12} color={colors.textMuted} />
            <AppText style={[styles.dateText, { color: colors.textMuted }]}>
              Posted: {new Date(item.createdAt).toLocaleDateString()}
            </AppText>
          </View>
        </View>

        {/* Task Title */}
        <AppText type="bold" style={[styles.taskTitle, { color: colors.text }]}>
          {item.title}
        </AppText>

        {/* Requirements (IV): Assigned To Section */}
        <View style={[styles.assignedToBox, { backgroundColor: colors.inputBackground }]}>
          <User size={14} color={colors.textMuted} />
          <AppText style={[styles.assignedLabel, { color: colors.textMuted }]}>
            Assigned to:{" "}
            <AppText type="bold" style={{ color: colors.text }}>
              {assignedToId ? memberMap[assignedToId] || "Member" : "Everyone"}
            </AppText>
          </AppText>
        </View>

        {/* Requirements (I): Posted By Section */}
        <View style={styles.createdByRow}>
          <AppText style={[styles.creatorLabel, { color: colors.textMuted }]}>
            Created by:{" "}
            <AppText type="bold" style={{ color: colors.textMuted }}>
              {author?.firstName} {author?.lastName}
            </AppText>
          </AppText>
        </View>

        {/* Requirements (III): Details with Read More */}
        <ExpandableDetails text={item.body || ""} />

        {/* Deadline Footer */}
        {item.meta?.deadline && (
          <View style={styles.deadlineRow}>
            <Clock size={12} color={colors.danger} />
            <AppText style={[styles.deadlineText, { color: colors.danger }]}>
              Due: {new Date(item.meta.deadline).toLocaleDateString()}
            </AppText>
          </View>
        )}

        {/* Requirements (III): Action Guard */}
        {isCreator && (
          <View style={[styles.actions, { borderColor: colors.divider }]}>
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() =>
                router.push({
                  pathname: "/family/tasks/EditTaskPage",
                  params: {
                    taskId: item._id,
                    title: item.title,
                    details: item.body,
                    deadline: item.meta?.deadline,
                    status,
                  },
                })
              }
            >
              <Edit size={16} color={colors.text} />
              <AppText style={[styles.actionLabel, { color: colors.text }]}>Edit</AppText>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => {
                setSelectedTaskId(item._id);
                setDeleteModalVisible(true);
              }}
            >
              <Trash2 size={16} color={colors.danger} />
              <AppText style={[styles.actionLabel, { color: colors.danger }]}>
                Delete
              </AppText>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={[styles.backBtnCircle, { backgroundColor: colors.inputBackground }]}
        >
          <ArrowLeft color={colors.text} size={24} />
        </TouchableOpacity>
        <AppText type="bold" style={[styles.headerTitle, { color: colors.text }]}>
          {familyName || "Family"} Tasks
        </AppText>
        <View style={{ width: 40 }} />
      </View>

      {/* Filter Toggles */}
      <View style={[styles.filterWrapper, { backgroundColor: colors.surface }]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterScroll}
        >
          {(["all", "pending", "in-progress", "completed"] as TaskStatus[]).map(
            (status) => {
              const active = activeFilter === status;
              return (
                <TouchableOpacity
                  key={status}
                  onPress={() => setActiveFilter(status)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? colors.text : colors.inputBackground,
                      borderColor: active ? colors.text : colors.border,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      styles.filterText,
                      { color: active ? colors.background : colors.textMuted },
                    ]}
                  >
                    {status.charAt(0).toUpperCase() +
                      status.slice(1).replace("-", " ")}
                  </AppText>
                </TouchableOpacity>
              );
            }
          )}
        </ScrollView>
      </View>

      <FlatList
        data={filteredTasks}
        renderItem={renderTask}
        keyExtractor={(item) => item._id}
        contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
        refreshControl={
          <RefreshControl
            refreshing={loading}
            onRefresh={() =>
              familyId && dispatch(fetchFamilyFeed({ familyId, type: "task" }))
            }
            tintColor={colors.text}
          />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <AppText style={[styles.emptyText, { color: colors.textMuted }]}>
              No tasks found in this category.
            </AppText>
          </View>
        }
      />

      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.primary }]}
        activeOpacity={0.8}
        onPress={() =>
          router.push({
            pathname: "/family/tasks/CreateTaskPage",
            params: { familyId },
          })
        }
      >
        <Plus color={colors.primaryText} size={30} />
      </TouchableOpacity>

      {/* Delete Confirmation Modal */}
      <Modal visible={deleteModalVisible} transparent animationType="fade">
        <View style={[styles.modalOverlay, { backgroundColor: colors.overlay }]}>
          <View style={[styles.confirmBox, { backgroundColor: colors.modalBackground }]}>
            <View style={[styles.alertIconBg, { backgroundColor: colors.danger + "15" }]}>
              <AlertTriangle color={colors.danger} size={32} />
            </View>
            <AppText type="bold" style={[styles.modalTitle, { color: colors.text }]}>
              Delete this task?
            </AppText>
            <AppText style={[styles.modalSub, { color: colors.textMuted }]}>
              Only the person who posted this task can delete it. This action
              cannot be undone.
            </AppText>

            <View style={styles.modalRow}>
              <TouchableOpacity
                style={[styles.cancelBtn, { backgroundColor: colors.inputBackground }]}
                onPress={() => {
                  setDeleteModalVisible(false);
                  setSelectedTaskId(null);
                }}
              >
                <AppText type="bold" style={{ color: colors.textMuted }}>
                  Cancel
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.deleteBtn, { backgroundColor: colors.danger }]}
                onPress={onConfirmDelete}
              >
                <AppText type="bold" style={{ color: "#FFFFFF" }}>
                  Yes, Delete
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

// ──────────────────────────────────────────────────────────────
//                            STYLES
// ──────────────────────────────────────────────────────────────
const useStyles = makeThemedStyles((c) => {
  return {
  container: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    borderBottomWidth: 1,
  },
  backBtnCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 18 },
  filterWrapper: { paddingVertical: 12 },
  filterScroll: { paddingHorizontal: 16, gap: 8 },
  filterChip: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 25,
    borderWidth: 1,
  },
  filterText: { fontSize: 13, fontWeight: "600" },
  taskCard: {
    padding: 18,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.03,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 6 },
  statusText: { fontSize: 10, fontWeight: "800" },
  headerDateRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  dateText: { fontSize: 11 },
  taskTitle: { fontSize: 18, marginBottom: 10 },
  assignedToBox: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderRadius: 10,
    gap: 8,
    marginBottom: 8,
  },
  assignedLabel: { fontSize: 13 },
  createdByRow: { marginBottom: 12 },
  creatorLabel: { fontSize: 12 },
  detailsContainer: { marginBottom: 12 },
  detailsText: { fontSize: 14, lineHeight: 22 },
  readMoreBtn: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 5,
    gap: 2,
  },
  readMoreText: { fontWeight: "700", fontSize: 13 },
  deadlineRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  deadlineText: { fontSize: 12, fontWeight: "700" },
  actions: {
    flexDirection: "row",
    gap: 25,
    borderTopWidth: 1,
    paddingTop: 15,
    marginTop: 15,
  },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6 },
  actionLabel: { fontSize: 13, fontWeight: "700" },
  fab: {
    position: "absolute",
    bottom: 96,
    right: 25,
    width: 64,
    height: 64,
    borderRadius: 32,
    justifyContent: "center",
    alignItems: "center",
    elevation: 5,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 10,
  },
  emptyContainer: { alignItems: "center", marginTop: 60 },
  emptyText: { fontSize: 15 },
  modalOverlay: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
  },
  confirmBox: {
    borderRadius: 28,
    padding: 24,
    alignItems: "center",
  },
  alertIconBg: {
    padding: 20,
    borderRadius: 50,
    marginBottom: 16,
  },
  modalTitle: { fontSize: 22, marginBottom: 8 },
  modalSub: {
    textAlign: "center",
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 24,
  },
  modalRow: { flexDirection: "row", gap: 12, width: "100%" },
  cancelBtn: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
    alignItems: "center",
  },
  deleteBtn: {
    flex: 1,
    padding: 16,
    borderRadius: 16,
    alignItems: "center",
  },
};
});

export default FamilyTasksPage;
