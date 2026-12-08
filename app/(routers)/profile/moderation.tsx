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
import { makeThemedStyles } from "@/src/theme/themed";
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
  const styles = useStyles();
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
    <View style={styles.header}>
      <TouchableOpacity onPress={goBack} style={styles.backBtn} hitSlop={10}>
        <ChevronLeft size={24} color={tc.text} />
      </TouchableOpacity>
      <AppText type="bold" style={styles.title}>
        Moderation
      </AppText>
      <View style={{ width: 24 }} />
    </View>
  );

  if (allowed === null) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.centered}>
          <ActivityIndicator color={tc.primary} />
        </View>
      </SafeAreaView>
    );
  }

  if (!allowed) {
    return (
      <SafeAreaView style={styles.container}>
        {header}
        <View style={styles.centered}>
          <Ban size={32} color={tc.textMuted} />
          <AppText style={styles.emptyText}>
            This section isn't available on your account.
          </AppText>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {header}

      <View style={styles.tabs}>
        {(["flagged", "users"] as Tab[]).map((t) => (
          <TouchableOpacity
            key={t}
            style={styles.tab}
            onPress={() => setTab(t)}
          >
            <AppText
              type={tab === t ? "bold" : "regular"}
              style={[
                styles.tabText,
                { color: tab === t ? tc.text : tc.textMuted },
              ]}
            >
              {t === "flagged" ? "Flagged posts" : "Users"}
            </AppText>
            {tab === t && <View style={styles.underline} />}
          </TouchableOpacity>
        ))}
      </View>

      {tab === "flagged" ? (
        <ScrollView
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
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
            <View style={styles.centered}>
              <Check size={30} color={tc.textMuted} />
              <AppText style={styles.emptyText}>
                Nothing in the queue. Reported posts show up here.
              </AppText>
            </View>
          ) : (
            posts.map((p) => (
              <View key={p._id} style={styles.card}>
                <View style={styles.cardHead}>
                  <Avatar
                    size={34}
                    profilePicture={p.author?.profilePicture || null}
                    avatarConfig={p.author?.avatarConfig || null}
                  />
                  <View style={{ flex: 1 }}>
                    <AppText type="bold" style={styles.authorName}>
                      {p.author?.name || "Unknown"}
                    </AppText>
                    <AppText style={styles.authorMeta}>
                      {p.type} · {new Date(p.createdAt).toLocaleDateString()}
                    </AppText>
                  </View>
                  <View style={styles.flagPill}>
                    <Flag size={11} color="#1A1A1A" />
                    <AppText type="bold" style={styles.flagPillText}>
                      {p.flagCount}
                    </AppText>
                  </View>
                </View>

                {!!p.title && (
                  <AppText type="bold" style={styles.postTitle}>
                    {p.title}
                  </AppText>
                )}
                {!!p.body && (
                  <AppText style={styles.postBody} numberOfLines={6}>
                    {p.body}
                  </AppText>
                )}

                <View style={styles.reasons}>
                  {p.flags.slice(0, 4).map((f, i) => (
                    <View key={i} style={styles.reasonChip}>
                      <AppText style={styles.reasonChipText}>
                        {FLAG_REASON_LABELS[f.reason] || f.reason}
                      </AppText>
                    </View>
                  ))}
                </View>

                {p.flags.some((f) => f.notes) && (
                  <AppText style={styles.note} numberOfLines={3}>
                    “{p.flags.find((f) => f.notes)?.notes}”
                  </AppText>
                )}

                <View style={styles.actions}>
                  <TouchableOpacity
                    style={styles.secondaryBtn}
                    onPress={() => guardedDismiss(p)}
                  >
                    <Check size={15} color={tc.text} />
                    <AppText style={styles.secondaryText}>Looks fine</AppText>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.dangerBtn, { borderColor: tc.danger }]}
                    onPress={() => guardedRemove(p)}
                  >
                    <Trash2 size={15} color={tc.danger} />
                    <AppText style={[styles.secondaryText, { color: tc.danger }]}>
                      Remove post
                    </AppText>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </ScrollView>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <View style={styles.searchRow}>
            <TextInput
              placeholder="Search by name or email"
              placeholderTextColor={tc.placeholder}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={runSearch.run}
              returnKeyType="search"
              autoCapitalize="none"
              style={styles.search}
            />
            <TouchableOpacity onPress={runSearch.run} style={styles.searchBtn}>
              <Search size={18} color="#1A1A1A" />
            </TouchableOpacity>
          </View>

          {loadingUsers ? (
            <ActivityIndicator color={tc.primary} style={{ marginTop: 26 }} />
          ) : users.length === 0 ? (
            <AppText style={styles.emptyText}>No accounts found.</AppText>
          ) : (
            users.map((u) => {
              const suspended = u.status === "suspended";
              return (
                <View key={u._id} style={styles.userRow}>
                  <Avatar
                    size={40}
                    profilePicture={u.profilePicture}
                    avatarConfig={u.avatarConfig}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <AppText type="bold" style={styles.authorName} numberOfLines={1}>
                      {u.name || "Unnamed"}
                    </AppText>
                    <AppText style={styles.authorMeta} numberOfLines={1}>
                      {u.email}
                    </AppText>
                    {suspended && (
                      <AppText style={[styles.authorMeta, { color: tc.danger }]}>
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
                    style={[
                      styles.suspendBtn,
                      {
                        borderColor: suspended ? tc.primary : tc.danger,
                      },
                    ]}
                  >
                    <AppText
                      type="bold"
                      style={{
                        fontSize: 12.5,
                        color: suspended ? tc.primary : tc.danger,
                      }}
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

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  centered: { alignItems: "center", justifyContent: "center", gap: 12, padding: 36 },
  emptyText: { fontSize: 14, color: c.textMuted, textAlign: "center", marginTop: 16 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 0.5,
    borderBottomColor: c.border,
  },
  backBtn: { padding: 2 },
  title: { fontSize: 18, color: c.text },
  tabs: {
    flexDirection: "row",
    borderBottomWidth: 0.5,
    borderBottomColor: c.border,
  },
  tab: { flex: 1, alignItems: "center", paddingVertical: 13 },
  tabText: { fontSize: 14.5 },
  underline: {
    position: "absolute",
    bottom: 0,
    height: 3,
    width: 56,
    borderRadius: 2,
    backgroundColor: c.primary,
  },
  card: {
    backgroundColor: c.surface,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  authorName: { fontSize: 14.5, color: c.text },
  authorMeta: { fontSize: 12, color: c.textMuted, marginTop: 1 },
  flagPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9,
  },
  flagPillText: { fontSize: 11.5, color: "#1A1A1A" },
  postTitle: { fontSize: 14.5, color: c.text, marginTop: 10 },
  postBody: { fontSize: 13.5, color: c.textSecondary, marginTop: 5, lineHeight: 19 },
  reasons: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 10 },
  reasonChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.border,
  },
  reasonChipText: { fontSize: 11.5, color: c.textMuted },
  note: { fontSize: 12.5, color: c.textMuted, marginTop: 9, fontStyle: "italic" },
  actions: { flexDirection: "row", gap: 10, marginTop: 14 },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
  },
  dangerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
  },
  secondaryText: { fontSize: 13, color: c.text },
  searchRow: { flexDirection: "row", gap: 9, marginBottom: 14 },
  search: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.inputBackground,
    color: c.text,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  searchBtn: {
    width: 46,
    height: 44,
    borderRadius: 12,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  userRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    paddingVertical: 11,
    borderBottomWidth: 0.5,
    borderBottomColor: c.border,
  },
  suspendBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
}));
