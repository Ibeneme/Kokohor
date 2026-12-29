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

type TaskStatus = "all" | "pending" | "in-progress" | "completed";

// ──────────────────────────────────────────────────────────────
//             SUB-COMPONENT: EXPANDABLE DETAILS (Read More)
// ──────────────────────────────────────────────────────────────
const ExpandableDetails = ({ text }: { text: string }) => {

  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const TEXT_LIMIT = 150;

  if (!text) return null;
  if (text.length <= TEXT_LIMIT) {
    return <AppText className="text-[14px] leading-[22px] text-text-muted">{text}</AppText>;
  }

  return (
    <View className="mb-3">
      <AppText className="text-[14px] leading-[22px] text-text-muted">
        {expanded ? text : `${text.substring(0, TEXT_LIMIT)}...`}
      </AppText>
      <TouchableOpacity
        onPress={() => setExpanded(!expanded)}
        className="flex-row items-center mt-[5px] gap-0.5"
      >
        <AppText className="font-bold text-[13px] text-accent">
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
      <View className="p-4.5 rounded-[20px] border mb-4 bg-card border-border">
        {/* Card Header: Status and Posted Date */}
        <View className="flex-row justify-between items-center mb-3">
          <View
            className="px-2.5 py-1 rounded-[6px]"
            style={{ backgroundColor: getStatusColor(status) + "15" }}
          >
            <AppText
              className="text-[10px] font-extrabold"
              style={{ color: getStatusColor(status) }}
            >
              {status.toUpperCase()}
            </AppText>
          </View>
          <View className="flex-row items-center gap-[5px]">
            <Calendar size={12} color={colors.textMuted} />
            <AppText className="text-[11px] text-text-muted">
              Posted: {new Date(item.createdAt).toLocaleDateString()}
            </AppText>
          </View>
        </View>

        {/* Task Title */}
        <AppText type="bold" className="text-[18px] mb-2.5 text-text">
          {item.title}
        </AppText>

        {/* Requirements (IV): Assigned To Section */}
        <View className="flex-row items-center p-2.5 rounded-[10px] gap-2 mb-2 bg-input-background">
          <User size={14} color={colors.textMuted} />
          <AppText className="text-[13px] text-text-muted">
            Assigned to:{" "}
            <AppText type="bold" className="text-text">
              {assignedToId ? memberMap[assignedToId] || "Member" : "Everyone"}
            </AppText>
          </AppText>
        </View>

        {/* Requirements (I): Posted By Section */}
        <View className="mb-3">
          <AppText className="text-[12px] text-text-muted">
            Created by:{" "}
            <AppText type="bold" className="text-text-muted">
              {author?.firstName} {author?.lastName}
            </AppText>
          </AppText>
        </View>

        {/* Requirements (III): Details with Read More */}
        <ExpandableDetails text={item.body || ""} />

        {/* Deadline Footer */}
        {item.meta?.deadline && (
          <View className="flex-row items-center gap-1.5 mt-1">
            <Clock size={12} color={colors.danger} />
            <AppText className="text-[12px] font-bold text-danger">
              Due: {new Date(item.meta.deadline).toLocaleDateString()}
            </AppText>
          </View>
        )}

        {/* Requirements (III): Action Guard */}
        {isCreator && (
          <View className="flex-row gap-[25px] border-t pt-[15px] mt-[15px] border-divider">
            <TouchableOpacity
              className="flex-row items-center gap-1.5"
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
              <AppText className="text-[13px] font-bold text-text">Edit</AppText>
            </TouchableOpacity>

            <TouchableOpacity
              className="flex-row items-center gap-1.5"
              onPress={() => {
                setSelectedTaskId(item._id);
                setDeleteModalVisible(true);
              }}
            >
              <Trash2 size={16} color={colors.danger} />
              <AppText className="text-[13px] font-bold text-danger">
                Delete
              </AppText>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between p-4 border-b bg-surface border-divider">
        <TouchableOpacity
          onPress={() => router.back()}
          className="w-10 h-10 rounded-[20px] items-center justify-center bg-input-background"
        >
          <ArrowLeft color={colors.text} size={24} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-text">
          {familyName || "Family"} Tasks
        </AppText>
        <View className="w-10" />
      </View>

      {/* Filter Toggles */}
      <View className="py-3 bg-surface">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="px-4 gap-2"
        >
          {(["all", "pending", "in-progress", "completed"] as TaskStatus[]).map(
            (status) => {
              const active = activeFilter === status;
              return (
                <TouchableOpacity
                  key={status}
                  onPress={() => setActiveFilter(status)}
                  className={`px-4.5 py-2 rounded-[25px] border ${active ? "bg-text border-text" : "bg-input-background border-border"}`}
                >
                  <AppText
                    className={`text-[13px] font-semibold ${active ? "text-background" : "text-text-muted"}`}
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
        contentContainerClassName="p-4 pb-30"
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
          <View className="items-center mt-15">
            <AppText className="text-[15px] text-text-muted">
              No tasks found in this category.
            </AppText>
          </View>
        }
      />

      <TouchableOpacity
        className="absolute bottom-24 right-[25px] w-16 h-16 rounded-[32px] justify-center items-center bg-primary"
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
        <View className="flex-1 justify-center p-6 bg-overlay">
          <View className="rounded-[28px] p-6 items-center bg-modal-background">
            <View className="p-5 rounded-[50px] mb-4" style={{ backgroundColor: colors.danger + "15" }}>
              <AlertTriangle color={colors.danger} size={32} />
            </View>
            <AppText type="bold" className="text-[22px] mb-2 text-text">
              Delete this task?
            </AppText>
            <AppText className="text-center text-[14px] leading-[20px] mb-6 text-text-muted">
              Only the person who posted this task can delete it. This action
              cannot be undone.
            </AppText>

            <View className="flex-row gap-3 w-full">
              <TouchableOpacity
                className="flex-1 p-4 rounded-[16px] items-center bg-input-background"
                onPress={() => {
                  setDeleteModalVisible(false);
                  setSelectedTaskId(null);
                }}
              >
                <AppText type="bold" className="text-text-muted">
                  Cancel
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                className="flex-1 p-4 rounded-[16px] items-center bg-danger"
                onPress={onConfirmDelete}
              >
                <AppText type="bold" className="text-white">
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

export default FamilyTasksPage;
