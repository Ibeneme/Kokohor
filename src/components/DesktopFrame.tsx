import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { useGlobalSearchParams, usePathname, useRouter, useSegments } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  Bell,
  CalendarPlus,
  Gift,
  Home,
  MessageCircle,
  NotebookPen,
  Plus,
  Search,
  ShieldCheck,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react-native";
import logoLight from "@/assets/home/logo-light.png";
import logoDark from "@/assets/home/logo-dark.png";
import { AppText } from "@/src/ui/AppText";
import { SelectModal } from "@/src/ui/Select";
import { TextInput } from "@/src/ui/TextInput";
import { appAlert } from "@/src/ui/Dialog";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { Avatar } from "@/src/components/Avatar";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  acceptJoinRequest,
  declineJoinRequest,
  FamilyMember,
  getFamilies,
  getJoinRequests,
} from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { getAuthToken } from "@/src/redux/services/secureStore";
import { useSocket } from "@/src/contexts/SocketProvider";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { directChatRoomId } from "@/src/utils/directCall";
import { routeForModule } from "@/src/utils/familyModules";
import { fullName } from "@/src/utils/personName";

// Keep these numbers in step with public/index.html.
const TOP_HEIGHT = 72;
const NAV_WIDTH = 296;
const PROFILE_WIDTH = 336;
const NAV_QUERY = "(min-width: 1000px)";
const PROFILE_QUERY = "(min-width: 1280px)";

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      if (Platform.OS !== "web") return () => {};
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => Platform.OS === "web" && window.matchMedia(query).matches,
    () => false
  );
}

/** True on a browser window wide enough for the side navigation. */
export const useIsDesktop = () => useMediaQuery(NAV_QUERY);

/**
 * Wide browser windows: search and Create on top, the signed-in person and
 * navigation on the left, the current screen in the middle, requests,
 * families and contacts on the right. Phones and narrow windows get
 * the screen alone (and keep the bottom tabs).
 */
export function DesktopFrame({ children }: { children: React.ReactNode }) {
  const isDesktop = useIsDesktop();
  const hasRoomForProfile = useMediaQuery(PROFILE_QUERY);
  const user = useSelector((state: RootState) => state.user.user);
  const [root] = useSegments() as string[];
  const inApp =
    !!user?._id && (user as { status?: string }).status !== "suspended" && !!root && root !== "(auth)" && root !== "call";
  const showNav = isDesktop && inApp;

  // A refreshed page can be any screen, not only the tabs that normally load
  // the account — and without it there is no socket, so no incoming calls.
  const dispatch = useDispatch<AppDispatch>();
  const needsAccount = Platform.OS === "web" && !user?._id && !!root && root !== "(auth)";
  useEffect(() => {
    if (!needsAccount) return;
    getAuthToken().then((token) => {
      if (!token) return;
      dispatch(fetchUserProfile());
      dispatch(getFamilies());
    });
  }, [needsAccount, dispatch]);

  // Lets index.html keep dialogs over the middle column.
  useEffect(() => {
    if (Platform.OS === "web") document.body.classList.toggle("desktop", showNav);
  }, [showNav]);

  if (Platform.OS !== "web") return <>{children}</>;
  return (
    <View style={{ flex: 1 }}>
      {showNav && <TopBar />}
      <View style={{ flex: 1, minHeight: 0, flexDirection: "row", justifyContent: "center" }}>
        {showNav && <SideNav />}
        <View style={{ flex: 1, minWidth: 0, maxWidth: root === "(auth)" ? 520 : undefined }}>{children}</View>
        {showNav && hasRoomForProfile && <RightColumn />}
      </View>
    </View>
  );
}

function TopBar() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const onHome = usePathname() === "/home";
  const user = useSelector((state: RootState) => state.user.user) as any;
  const { q } = useGlobalSearchParams<{ q?: string }>();
  const [text, setText] = useState(q ?? "");
  const input = useRef<any>(null);

  // Home can change the words too (a tapped recent search or trend).
  useEffect(() => {
    if (!input.current?.isFocused?.()) setText(onHome ? (q ?? "") : "");
  }, [q, onHome]);

  const search = (value: string) => {
    setText(value);
    if (onHome) router.setParams({ q: value });
  };

  return (
    <View style={styles.top}>
      <Image
        source={colors.statusBarStyle === "light" ? logoDark : logoLight}
        style={styles.logo}
        contentFit="contain"
        contentPosition="left"
      />
      <View style={{ flex: 1 }} />
      <View style={styles.search}>
        <Search size={17} color={colors.textMuted} />
        <TextInput
          ref={input}
          value={text}
          onChangeText={search}
          onFocus={() => onHome && router.setParams({ q: text })}
          onSubmitEditing={() =>
            !onHome && router.dismissTo({ pathname: "/(tabs)/home", params: { q: text } } as any)
          }
          placeholder="Search posts, people, families"
          placeholderTextColor={colors.placeholder}
          style={styles.searchInput}
          accessibilityLabel="Search"
        />
        {(!!text || (onHome && q !== undefined)) && (
          <TouchableOpacity
            onPress={() => {
              setText("");
              if (onHome) router.setParams({ q: undefined });
            }}
            hitSlop={8}
            accessibilityLabel="Close search"
          >
            <X size={16} color={colors.textMuted} />
          </TouchableOpacity>
        )}
      </View>
      <TouchableOpacity
        style={[styles.button, { paddingHorizontal: 18 }]}
        onPress={() => router.push("/family/create-post" as any)}
        accessibilityRole="link"
      >
        <Plus size={17} color={colors.primaryText} />
        <AppText type="bold" style={{ color: colors.primaryText }}>
          Create
        </AppText>
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => router.dismissTo("/(tabs)/profile" as any)}
        accessibilityRole="link"
        accessibilityLabel="Your profile"
      >
        <Avatar profilePicture={user?.profilePicture} avatarConfig={user?.avatarConfig} size={40} />
      </TouchableOpacity>
    </View>
  );
}

/** Unread direct messages, by the other person's id. */
function useUnreadByPerson(): Record<string, number> {
  const { socket } = useSocket();
  const userId = useSelector((state: RootState) => state.user.user?._id);
  const [unread, setUnread] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!socket || !userId) return;
    const refresh = () => socket.emit("get_conversations", { userId });
    const onList = (list: { senderId: string; unreadCount?: number }[]) =>
      setUnread(Object.fromEntries((list || []).map((c) => [String(c.senderId), c.unreadCount || 0])));
    socket.on("conversations_list", onList);
    socket.on(`latest_msg_${userId}`, refresh);
    refresh();
    return () => {
      socket.off("conversations_list", onList);
      socket.off(`latest_msg_${userId}`, refresh);
    };
  }, [socket, userId]);
  return unread;
}

function Badge({ count, quiet }: { count: number; quiet?: boolean }) {
  const styles = useStyles();
  if (!count) return null;
  return (
    <View style={[styles.badge, quiet && styles.badgeQuiet]}>
      <AppText type="bold" style={[styles.badgeText, quiet && styles.badgeTextQuiet]}>
        {count > 99 ? "99+" : count}
      </AppText>
    </View>
  );
}

function SectionTitle({ label, count }: { label: string; count?: number }) {
  const styles = useStyles();
  return (
    <View style={styles.sectionRow}>
      <AppText type="bold" style={styles.sectionTitle}>
        {label}
      </AppText>
      {!!count && <Badge count={count} quiet />}
    </View>
  );
}

function SideNav() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const user = useSelector((state: RootState) => state.user.user) as any;
  const unreadMessages = Object.values(useUnreadByPerson()).reduce((sum, n) => sum + n, 0);
  const alerts = useSelector((state: RootState) => state.notifications.unreadCount);
  const families = useSelector((state: RootState) => state.family.families) as any[];
  const [choosingFamily, setChoosingFamily] = useState(false);

  // A Safety Net belongs to one family, so the page needs to know which.
  const openSafetyNet = (family: any) =>
    router.push(routeForModule("safety", family, !!family.isOwner, user?._id));
  const openPage = (path: string) => {
    if (pathname === path) return;
    if (path !== "/family/SafetyNetPage") router.push(path as any);
    else if (families.length === 1) openSafetyNet(families[0]);
    else if (families.length) setChoosingFamily(true);
    else router.dismissTo("/(tabs)/families" as any);
  };

  const tabs = [
    { path: "/home", label: "Home", Icon: Home },
    { path: "/families", label: "Families", Icon: Users },
    { path: "/inbox", label: "Messages & calls", Icon: MessageCircle, badge: unreadMessages },
    { path: "/notifications", label: "Alerts", Icon: Bell, badge: alerts },
    { path: "/profile", label: "Profile & settings", Icon: User },
  ];
  const pages = [
    { path: "/family/group-call-new", label: "Call or schedule", Icon: CalendarPlus },
    { path: "/family/notes", label: "Personal notes", Icon: NotebookPen },
    { path: "/family/SafetyNetPage", label: "Safety Net", Icon: ShieldCheck },
    { path: "/referrals", label: "Referrals", Icon: Gift },
    { path: "/wallet", label: "Wallet", Icon: Wallet },
  ];

  const row = (item: (typeof tabs)[number], first: boolean, open: () => void) => {
    const active = pathname === item.path;
    return (
      <TouchableOpacity
        key={item.path}
        onPress={open}
        style={[styles.navRow, !first && styles.rowLine, active && styles.navRowActive]}
        activeOpacity={0.75}
        accessibilityRole="link"
        accessibilityState={{ selected: active }}
      >
        {active && <View style={styles.activeBar} />}
        <item.Icon size={20} strokeWidth={active ? 2.3 : 1.8} color={active ? colors.primaryDark : colors.textMuted} />
        <AppText type={active ? "bold" : "medium"} style={[styles.label, active && { color: colors.primaryDark }]}>
          {item.label}
        </AppText>
        <Badge count={item.badge || 0} />
      </TouchableOpacity>
    );
  };

  return (
    <ScrollView
      style={{ width: NAV_WIDTH, flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={[styles.column, { paddingRight: 16 }]}
      accessibilityLabel="Main navigation"
    >
      <TouchableOpacity
        style={[styles.card, styles.me]}
        onPress={() => router.dismissTo("/(tabs)/profile" as any)}
        accessibilityRole="link"
      >
        <Avatar profilePicture={user?.profilePicture} avatarConfig={user?.avatarConfig} size={44} />
        <View style={{ flex: 1 }}>
          <AppText type="bold" style={styles.name} numberOfLines={1}>
            {fullName(user, "You")}
          </AppText>
          {!!user?.email && (
            <AppText style={styles.hint} numberOfLines={1}>
              {user.email}
            </AppText>
          )}
        </View>
      </TouchableOpacity>

      {/* Tabs sit at the bottom of the stack: go back to them, don't pile up. */}
      <View style={styles.card}>
        {tabs.map((t, i) =>
          row(t, i === 0, () =>
            t.path === "/home" && pathname === "/home"
              ? router.setParams({ q: undefined }) // closes an open search
              : router.dismissTo(`/(tabs)${t.path}` as any)
          )
        )}
      </View>

      <SectionTitle label="MORE" />
      <View style={styles.card}>
        {pages.map((p, i) => row(p, i === 0, () => openPage(p.path)))}
      </View>
      <SelectModal
        visible={choosingFamily}
        onClose={() => setChoosingFamily(false)}
        title="Which family?"
        options={families.map((f) => ({ value: f._id, label: f.familyName }))}
        onSelect={(id) => openSafetyNet(families.find((f) => f._id === id)!)}
      />
    </ScrollView>
  );
}

type JoinRequest = { familyId: string; familyName: string; person: FamilyMember };

/** People waiting to join a family this person owns. */
function useJoinRequests() {
  const dispatch = useDispatch<AppDispatch>();
  const families = useSelector((state: RootState) => state.family.families) as any[];
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [busy, setBusy] = useState("");
  // Only families the list says have someone waiting, so this costs nothing usually.
  const waiting = families.filter((f) => f.isOwner && f.joinRequests?.length);
  const key = waiting.map((f) => `${f._id}:${f.joinRequests.length}`).join();

  useEffect(() => {
    let live = true;
    Promise.all(
      waiting.map((f) =>
        dispatch(getJoinRequests(f._id))
          .unwrap()
          .then((people: FamilyMember[]) =>
            (people || []).map((person) => ({ familyId: f._id, familyName: f.familyName, person }))
          )
          .catch(() => [] as JoinRequest[])
      )
    ).then((all) => live && setRequests(all.flat()));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, dispatch]);

  const answer = async (r: JoinRequest, accept: boolean) => {
    if (busy) return;
    setBusy(r.person._id);
    const ids = { familyId: r.familyId, userId: r.person._id };
    try {
      if (accept) await dispatch(acceptJoinRequest(ids)).unwrap();
      else await dispatch(declineJoinRequest(ids)).unwrap();
      setRequests((prev) => prev.filter((x) => x !== r));
      dispatch(getFamilies());
    } catch (e) {
      appAlert("Couldn't save that", typeof e === "string" ? e : "Check your connection and try again.");
    } finally {
      setBusy("");
    }
  };
  return { requests, busy, answer };
}

function RightColumn() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const user = useSelector((state: RootState) => state.user.user) as any;
  const families = useSelector((state: RootState) => state.family.families);
  const unreadByFamily = useSelector((state: RootState) => state.feed.unreadByFamily);
  const unreadByPerson = useUnreadByPerson();
  const { requests, busy, answer } = useJoinRequests();

  const contacts = useMemo(() => {
    const byId = new Map<string, any>();
    families.forEach((f) =>
      (f.members || []).forEach((m: any) => m?.firstName && m._id !== user?._id && byId.set(m._id, m))
    );
    return [...byId.values()].sort((a, b) => fullName(a, "").localeCompare(fullName(b, "")));
  }, [families, user?._id]);

  const openChat = (m: any) =>
    // navigate, not push: another contact replaces the open chat.
    router.navigate({
      pathname: "/(routers)/messages/chat",
      params: {
        uuid: directChatRoomId(String(user._id), String(m._id)),
        senderId: user._id,
        senderName: fullName(user, ""),
        receiverId: m._id,
        receiverName: fullName(m, ""),
        receiverProfilePicture: m.profilePicture || "",
        senderProfilePicture: user.profilePicture || "",
        isOnline: m.isOnline ? "true" : "false",
      },
    } as any);

  return (
    <ScrollView
      style={{ width: PROFILE_WIDTH, flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={[styles.column, { paddingLeft: 16 }]}
    >
      {requests.length > 0 && <SectionTitle label="REQUESTS" count={requests.length} />}
      {requests.map((r) => (
        <View key={r.familyId + r.person._id} style={[styles.card, { padding: 16, gap: 14 }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <Avatar profilePicture={r.person.profilePicture} size={40} />
            <AppText style={[styles.label, { lineHeight: 20 }]}>
              <AppText type="bold">{fullName(r.person, "Someone")}</AppText> wants to join {r.familyName}
            </AppText>
          </View>
          <View style={{ flexDirection: "row", gap: 10, opacity: busy === r.person._id ? 0.5 : 1 }}>
            <TouchableOpacity
              style={[styles.button, { flex: 1 }]}
              onPress={() => answer(r, true)}
              accessibilityRole="button"
            >
              <AppText type="bold" style={{ color: colors.primaryText }}>
                Accept
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.button, styles.buttonPlain]}
              onPress={() => answer(r, false)}
              accessibilityRole="button"
            >
              <AppText type="bold" style={{ color: colors.text }}>
                Decline
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      <SectionTitle label="FAMILIES" count={families.length} />
      <View style={[styles.card, styles.people]}>
        {families.map((f: any) => (
          <TouchableOpacity
            key={f._id}
            style={styles.person}
            onPress={() => router.push(`/family/${f._id}` as any)}
            activeOpacity={0.75}
            accessibilityRole="link"
          >
            <FamilyAvatar name={f.familyName} photo={f.familyPhoto} seed={f._id} size={38} />
            <AppText type="medium" style={styles.label} numberOfLines={1}>
              {f.familyName}
            </AppText>
            <Badge count={unreadByFamily[f._id] || 0} />
          </TouchableOpacity>
        ))}
        {families.length === 0 && (
          <TouchableOpacity
            style={styles.person}
            onPress={() => router.dismissTo("/(tabs)/families" as any)}
            accessibilityRole="link"
          >
            <AppText style={styles.hint}>Create or join a family</AppText>
          </TouchableOpacity>
        )}
      </View>

      {contacts.length > 0 && <SectionTitle label="CONTACTS" count={contacts.length} />}
      {contacts.length > 0 && (
        <View style={[styles.card, styles.people]}>
          {contacts.map((m) => (
            <TouchableOpacity
              key={m._id}
              style={styles.person}
              onPress={() => openChat(m)}
              activeOpacity={0.75}
              accessibilityRole="link"
              accessibilityLabel={`Message ${fullName(m, "")}`}
            >
              <Avatar profilePicture={m.profilePicture} avatarConfig={m.avatarConfig} size={38} />
              <AppText type="medium" style={styles.label} numberOfLines={1}>
                {fullName(m, "")}
              </AppText>
              <Badge count={unreadByPerson[m._id] || 0} />
            </TouchableOpacity>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  top: {
    height: TOP_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 24,
    backgroundColor: c.surface,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  logo: { width: 124, height: 38 },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    width: 320,
    height: 42,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: c.surfaceAlt,
  },
  searchInput: { flex: 1, minWidth: 0, height: 42, fontSize: 14.5, color: c.text },
  column: { padding: 24, gap: 16 },
  card: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    overflow: "hidden",
  },
  me: { flexDirection: "row", alignItems: "center", gap: 12, padding: 16 },
  name: { fontSize: 15, color: c.text },
  hint: { fontSize: 12.5, color: c.textMuted, marginTop: 1 },
  navRow: { flexDirection: "row", alignItems: "center", gap: 14, height: 52, paddingHorizontal: 20 },
  rowLine: { borderTopWidth: 1, borderTopColor: c.divider },
  navRowActive: { backgroundColor: c.primarySoft },
  activeBar: { position: "absolute", left: 0, top: 0, bottom: 0, width: 3, backgroundColor: c.primary },
  label: { flex: 1, fontSize: 14.5, color: c.text },
  people: { paddingVertical: 8 },
  person: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 16, paddingVertical: 8 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: c.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeQuiet: { backgroundColor: c.border },
  badgeText: { fontSize: 11, color: c.onColor },
  badgeTextQuiet: { color: c.textSecondary },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 42,
    borderRadius: 10,
    backgroundColor: c.primary,
  },
  buttonPlain: { flex: 1, backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
  sectionRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    height: 20,
    marginTop: 6,
    marginBottom: -4,
    paddingHorizontal: 4,
  },
  sectionTitle: { fontSize: 12.5, letterSpacing: 0.4, color: c.textMuted },
}));
