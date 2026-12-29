import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft, Flag, Ban, Check, Trash2, Search } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { TextInput } from "@/src/ui/TextInput";
import { Avatar } from "@/src/components/Avatar";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import { useSingleFlight, useTapGuard } from "@/src/utils/useSingleFlight";
import {
  canModerate,
  fetchFlagged,
  adminDeletePost,
  reviewPost,
  searchUsers,
  suspendUser,
  unsuspendUser,
  FlaggedPost,
  ModeratedUser,
  FLAG_REASON_LABELS,
} from "@/src/services/moderationApi";

type Tab = "flagged" | "users";

/**
 * Admin moderation console: the flagged-post queue, and suspension controls
 * for any account.
 *
 * Reachable only from the Profile row that the two authorized accounts see,
 * but it re-asks the server for permission on mount anyway — a screen being
 * reachable has never been an authorization decision, and every action here
 * is checked again server-side.
 */
export default function ModerationScreen() {
  const tc = useTheme().colors;
  const router = useRouter();

  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>("flagged");

  const [posts, setPosts] = useState<FlaggedPost[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [query, setQuery] = useState("");
  const [users, setUsers] = useState<ModeratedUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);

  useEffect(() => {
    canModerate().then(setAllowed);
  }, []);

  const loadPosts = useCallback(async () => {
    try {
      const res = await fetchFlagged(1, "pending");
      setPosts(res.items || []);
    } catch {
      setPosts([]);
    } finally {
      setLoadingPosts(false);
      setRefreshing(false);
    }
  }, []);

  const loadUsers = useCallback(async (q: string) => {
    setLoadingUsers(true);
    try {
      setUsers(await searchUsers(q));
    } catch {
      setUsers([]);
    } finally {
      setLoadingUsers(false);
    }
  }, []);

  useEffect(() => {
    if (allowed) loadPosts();
  }, [allowed, loadPosts]);

  useEffect(() => {
    if (allowed && tab === "users") loadUsers(query);
    // Only re-runs on tab change; typing is submitted explicitly below.
  }, [allowed, tab]); // eslint-disable-line react-hooks/exhaustive-deps

  const removePost = (post: FlaggedPost) => {
    appAlert(
      "Remove this post?",
      "It will be deleted for everyone, along with any reshares of it. This can't be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            try {
              await adminDeletePost(post._id);
              setPosts((p) => p.filter((x) => x._id !== post._id));
            } catch (err: any) {
              appAlert(
                "Couldn't remove",
                err?.response?.data?.message || "Please try again."
              );
            }
          },
        },
      ]
    );
  };

  const dismiss = async (post: FlaggedPost) => {
    try {
      await reviewPost(post._id, "dismissed");
      setPosts((p) => p.filter((x) => x._id !== post._id));
    } catch (err: any) {
      appAlert(
        "Couldn't update",
        err?.response?.data?.message || "Please try again."
      );
    }
  };

  const toggleSuspension = (user: ModeratedUser) => {
    if (user.status === "suspended") {
      appAlert(`Reinstate ${user.name || user.email}?`, "They'll regain access immediately.", [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reinstate",
          onPress: async () => {
            try {
              await unsuspendUser(user._id);
              loadUsers(query);
            } catch (err: any) {
              appAlert("Failed", err?.response?.data?.message || "Please try again.");
            }
          },
        },
      ]);
      return;
    }

    appAlert(
      `Suspend ${user.name || user.email}?`,
      "They'll be signed out of active sessions and blocked from using Kokohor until reinstated.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Suspend 7 days",
          onPress: async () => {
            try {
              await suspendUser(user._id, "Suspended by moderator", 7);
              loadUsers(query);
            } catch (err: any) {
              appAlert("Failed", err?.response?.data?.message || "Please try again.");
            }
          },
        },
        {
          text: "Suspend indefinitely",
          style: "destructive",
          onPress: async () => {
            try {
              await suspendUser(user._id, "Suspended by moderator", null);
              loadUsers(query);
            } catch (err: any) {
              appAlert("Failed", err?.response?.data?.message || "Please try again.");
            }
          },
        },
      ]
    );
  };

  const guardedRemove = useTapGuard(removePost);
  const guardedDismiss = useTapGuard(dismiss);
  const guardedSuspend = useTapGuard(toggleSuspension);
  const runSearch = useSingleFlight(() => loadUsers(query));
  const goBack = useTapGuard(() => router.back());

  const header = (
    <View className="flex-row items-center justify-between px-3.5 py-3 border-b-[0.5px] border-b-border">
      <TouchableOpacity onPress={goBack} className="p-0.5" hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" className="text-[18px] text-text">
        Moderation
      </AppText>
      <View className="w-6" />
    </View>
  );

  if (allowed === null) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {header}
        <View className="items-center justify-center gap-3 p-9">
          <ActivityIndicator color={tc.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!allowed) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        {header}
        <View className="items-center justify-center gap-3 p-9">
          <Ban size={32} color={tc.textMuted} />
          <AppText className="text-[14px] text-text-muted text-center mt-4">
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background">
      {header}

      <View className="flex-row border-b-[0.5px] border-b-border">
        {(["flagged", "users"] as Tab[]).map((t) => (
          <TouchableOpacity
            key={t}
            className="flex-1 items-center py-[13px]"
            onPress={() => setTab(t)}
          >
            <AppText
              type={tab === t ? "bold" : "regular"}
              className="text-[14.5px]"
              style={{ color: tab === t ? tc.text : tc.textMuted }}
            >
              {t === "flagged" ? "Flagged posts" : "Users"}
            </AppText>
            {tab === t && <View className="absolute bottom-0 h-[3px] w-14 rounded-[2px] bg-primary" />}
          </TouchableOpacity>
        ))}
      </View>

      {tab === "flagged" ? (
        <ScrollView
          contentContainerClassName="p-3.5 pb-10"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadPosts();
              }}
              tintColor={tc.primary}
            />
          }
        >
          {loadingPosts ? (
            <ActivityIndicator color={tc.primary} style={{ marginTop: 30 }} />
          ) : posts.length === 0 ? (
            <View className="items-center justify-center gap-3 p-9">
              <Check size={30} color={tc.textMuted} />
              <AppText className="text-[14px] text-text-muted text-center mt-4">
                Nothing in the queue. Reported posts show up here.
              </AppText>
            </View>
          ) : (
            posts.map((p) => (
              <View key={p._id} className="bg-surface rounded-[16px] p-3.5 mb-3">
                <View className="flex-row items-center gap-2.5">
                  <Avatar
                    size={34}
                    profilePicture={p.author?.profilePicture || null}
                    avatarConfig={p.author?.avatarConfig || null}
                  />
                  <View className="flex-1">
                    <AppText type="bold" className="text-[14.5px] text-text">
                      {p.author?.name || "Unknown"}
                    </AppText>
                    <AppText className="text-[12px] text-text-muted mt-px">
                      {p.type} · {new Date(p.createdAt).toLocaleDateString()}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-1 bg-primary px-2 py-[3px] rounded-[9px]">
                    <Flag size={11} color="#1A1A1A" />
                    <AppText type="bold" className="text-[11.5px] text-[#1A1A1A]">
                      {p.flagCount}
                    </AppText>
                  </View>
                </View>

                {!!p.title && (
                  <AppText type="bold" className="text-[14.5px] text-text mt-2.5">
                    {p.title}
                  </AppText>
                )}
                {!!p.body && (
                  <AppText className="text-[13.5px] text-text-secondary mt-[5px] leading-[19px]" numberOfLines={6}>
                    {p.body}
                  </AppText>
                )}

                <View className="flex-row flex-wrap gap-1.5 mt-2.5">
                  {p.flags.slice(0, 4).map((f, i) => (
                    <View key={i} className="px-[9px] py-1 rounded-[8px] border border-border">
                      <AppText className="text-[11.5px] text-text-muted">
                        {FLAG_REASON_LABELS[f.reason] || f.reason}
                      </AppText>
                    </View>
                  ))}
                </View>

                {p.flags.some((f) => f.notes) && (
                  <AppText className="text-[12.5px] text-text-muted mt-[9px] italic" numberOfLines={3}>
                    “{p.flags.find((f) => f.notes)?.notes}”
                  </AppText>
                )}

                <View className="flex-row gap-2.5 mt-3.5">
                  <TouchableOpacity
                    className="flex-1 flex-row items-center justify-center gap-1.5 h-10.5 rounded-[12px] border border-border"
                    onPress={() => guardedDismiss(p)}
                  >
                    <Check size={15} color={tc.text} />
                    <AppText className="text-[13px] text-text">Looks fine</AppText>
                  </TouchableOpacity>
                  <TouchableOpacity
                    className="flex-1 flex-row items-center justify-center gap-1.5 h-10.5 rounded-[12px] border"
                    style={{ borderColor: tc.danger }}
                    onPress={() => guardedRemove(p)}
                  >
                    <Trash2 size={15} color={tc.danger} />
                    <AppText className="text-[13px] text-text" style={{ color: tc.danger }}>
                      Remove post
                    </AppText>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerClassName="p-3.5 pb-10">
          <View className="flex-row gap-[9px] mb-3.5">
            <TextInput
              placeholder="Search by name or email"
              placeholderTextColor={tc.placeholder}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={runSearch.run}
              returnKeyType="search"
              autoCapitalize="none"
              className="flex-1 h-11 rounded-[12px] border border-border bg-input-background text-text px-3 text-[14px]"
            />
            <TouchableOpacity onPress={runSearch.run} className="w-11.5 h-11 rounded-[12px] bg-primary items-center justify-center">
              <Search size={18} color="#1A1A1A" />
            </TouchableOpacity>
          </View>

          {loadingUsers ? (
            <ActivityIndicator color={tc.primary} style={{ marginTop: 26 }} />
          ) : users.length === 0 ? (
            <AppText className="text-[14px] text-text-muted text-center mt-4">No accounts found.</AppText>
          ) : (
            users.map((u) => {
              const suspended = u.status === "suspended";
              return (
                <View key={u._id} className="flex-row items-center gap-[11px] py-[11px] border-b-[0.5px] border-b-border">
                  <Avatar
                    size={40}
                    profilePicture={u.profilePicture}
                    avatarConfig={u.avatarConfig}
                  />
                  <View className="flex-1 min-w-0">
                    <AppText type="bold" className="text-[14.5px] text-text" numberOfLines={1}>
                      {u.name || "Unnamed"}
                    </AppText>
                    <AppText className="text-[12px] text-text-muted mt-px" numberOfLines={1}>
                      {u.email}
                    </AppText>
                    {suspended && (
                      <AppText className="text-[12px] text-text-muted mt-px" style={{ color: tc.danger }}>
                        Suspended
                        {u.suspension?.suspendedUntil
                          ? ` until ${new Date(
                              u.suspension.suspendedUntil
                            ).toLocaleDateString()}`
                          : " indefinitely"}
                      </AppText>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={() => guardedSuspend(u)}
                    className="px-3 py-2 rounded-[10px] border"
                    style={{
                        borderColor: suspended ? tc.primary : tc.danger,
                      }}
                  >
                    <AppText
                      type="bold"
                      className="text-[12.5px]"
                      style={{ color: suspended ? tc.primary : tc.danger }}
                    >
                      {suspended ? "Reinstate" : "Suspend"}
                    </AppText>
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
