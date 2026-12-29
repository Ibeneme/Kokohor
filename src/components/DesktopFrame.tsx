import React, { useEffect, useState, useSyncExternalStore } from "react";
import { Platform, ScrollView, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { usePathname, useRouter, useSegments } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  Bell,
  CalendarPlus,
  Gift,
  Home,
  MessageCircle,
  NotebookPen,
  Settings,
  ShieldCheck,
  User,
  Users,
  Wallet,
} from "lucide-react-native";
import logoLight from "@/assets/home/logo-light.png";
import logoDark from "@/assets/home/logo-dark.png";
import { AppText } from "@/src/ui/AppText";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { Avatar } from "@/src/components/Avatar";
import { AppDispatch, RootState } from "@/src/redux/store";
import { getFamilies } from "@/src/redux/slices/familySlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";
import { getAuthToken } from "@/src/redux/services/secureStore";
import { useSocket } from "@/src/contexts/SocketProvider";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { fullName } from "@/src/utils/personName";

// Keep these four numbers in step with public/index.html.
const NAV_WIDTH = 264;
const PROFILE_WIDTH = 320;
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
 * Wide browser windows: navigation on the left, the current screen in the
 * middle, the signed-in person on the right. Phones and narrow windows get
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
    <View style={{ flex: 1, flexDirection: "row", justifyContent: "center" }}>
      {showNav && <SideNav />}
      <View style={{ flex: 1, minWidth: 0, maxWidth: root === "(auth)" ? 520 : undefined }}>{children}</View>
      {showNav && hasRoomForProfile && <ProfilePanel />}
    </View>
  );
}

function useUnreadMessages(): number {
  const { socket } = useSocket();
  const userId = useSelector((state: RootState) => state.user.user?._id);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!socket || !userId) return;
    const refresh = () => socket.emit("get_conversations", { userId });
    const onList = (list: { unreadCount?: number }[]) =>
      setUnread((list || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0));
    refresh();
    socket.on("conversations_list", onList);
    socket.on(`latest_msg_${userId}`, refresh);
    return () => {
      socket.off("conversations_list", onList);
      socket.off(`latest_msg_${userId}`, refresh);
    };
  }, [socket, userId]);
  return unread;
}

function SideNav() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const unreadMessages = useUnreadMessages();
  const alerts = useSelector((state: RootState) => state.notifications.unreadCount);

  const tabs = [
    { path: "/home", label: "Home", hint: "What your circle is sharing", Icon: Home },
    { path: "/families", label: "Families", hint: "Your circles and their pages", Icon: Users },
    { path: "/inbox", label: "Messages & calls", hint: "Chats, voice and video", Icon: MessageCircle, badge: unreadMessages },
    { path: "/notifications", label: "Alerts", hint: "What you missed", Icon: Bell, badge: alerts },
    { path: "/profile", label: "Profile", hint: "Account and settings", Icon: User },
  ];
  const pages = [
    { path: "/family/group-call-new", label: "Call or schedule", Icon: CalendarPlus },
    { path: "/family/notes", label: "Personal notes", Icon: NotebookPen },
    { path: "/family/SafetyNetPage", label: "Safety Net", Icon: ShieldCheck },
    { path: "/referrals", label: "Referrals", Icon: Gift },
    { path: "/wallet", label: "Wallet", Icon: Wallet },
  ];

  const row = (item: Omit<(typeof tabs)[number], "hint"> & { hint?: string }, open: () => void) => {
    const active = pathname === item.path;
    return (
      <TouchableOpacity
        key={item.path}
        onPress={open}
        style={[styles.navRow, active && styles.navRowActive]}
        activeOpacity={0.75}
        accessibilityRole="link"
        accessibilityState={{ selected: active }}
      >
        <item.Icon size={20} strokeWidth={active ? 2.3 : 1.8} color={active ? colors.primaryDark : colors.textMuted} />
        <View style={{ flex: 1 }}>
          <AppText type={active ? "bold" : "medium"} style={styles.navLabel}>
            {item.label}
          </AppText>
          {!!item.hint && (
            <AppText style={styles.hint} numberOfLines={1}>
              {item.hint}
            </AppText>
          )}
        </View>
        {!!item.badge && (
          <View style={styles.badge}>
            <AppText type="bold" style={styles.badgeText}>
              {item.badge > 99 ? "99+" : item.badge}
            </AppText>
          </View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <ScrollView style={styles.nav} contentContainerStyle={styles.navContent} accessibilityLabel="Main navigation">
      <Image
        source={colors.statusBarStyle === "light" ? logoDark : logoLight}
        style={styles.logo}
        contentFit="contain"
        contentPosition="left"
      />
      {/* Tabs sit at the bottom of the stack: go back to them, don't pile up. */}
      {tabs.map((t) => row(t, () => router.dismissTo(`/(tabs)${t.path}` as any)))}
      <View style={styles.divider} />
      {pages.map((p) => row(p, () => pathname !== p.path && router.push(p.path as any)))}
    </ScrollView>
  );
}

function ProfilePanel() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const user = useSelector((state: RootState) => state.user.user) as any;
  const families = useSelector((state: RootState) => state.family.families);
  const unreadByFamily = useSelector((state: RootState) => state.feed.unreadByFamily);

  return (
    <ScrollView style={styles.profile} contentContainerStyle={styles.profileContent}>
      <View style={styles.card}>
        <Avatar profilePicture={user?.profilePicture} avatarConfig={user?.avatarConfig} size={84} />
        <AppText type="bold" style={styles.name}>
          {fullName(user, "You")}
        </AppText>
        {!!user?.email && (
          <AppText style={styles.hint} numberOfLines={1}>
            {user.email}
          </AppText>
        )}
        {!!user?.phone && <AppText style={styles.hint}>{user.phone}</AppText>}
        <TouchableOpacity
          style={styles.button}
          onPress={() => router.dismissTo("/(tabs)/profile" as any)}
          accessibilityRole="link"
        >
          <Settings size={16} color={colors.primaryText} />
          <AppText type="bold" style={{ color: colors.primaryText }}>
            Profile & settings
          </AppText>
        </TouchableOpacity>
      </View>

      <View style={styles.sectionRow}>
        <AppText type="bold" style={styles.sectionTitle}>
          Your families
        </AppText>
        <AppText style={styles.hint}>{families.length}</AppText>
      </View>
      {families.map((f: any) => (
        <TouchableOpacity
          key={f._id}
          style={styles.navRow}
          onPress={() => router.push(`/family/${f._id}` as any)}
          activeOpacity={0.75}
          accessibilityRole="link"
        >
          <FamilyAvatar name={f.familyName} photo={f.familyPhoto} seed={f._id} size={38} />
          <View style={{ flex: 1 }}>
            <AppText type="medium" style={styles.navLabel} numberOfLines={1}>
              {f.familyName}
            </AppText>
            <AppText style={styles.hint}>
              {(f.members || []).length} {(f.members || []).length === 1 ? "member" : "members"}
            </AppText>
          </View>
          {!!unreadByFamily[f._id] && (
            <View style={styles.badge}>
              <AppText type="bold" style={styles.badgeText}>
                {unreadByFamily[f._id]}
              </AppText>
            </View>
          )}
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  nav: {
    width: NAV_WIDTH,
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: c.surface,
    borderRightWidth: 1,
    borderRightColor: c.divider,
  },
  navContent: { padding: 14, paddingTop: 20, gap: 3 },
  logo: { width: 124, height: 38, marginHorizontal: 12, marginBottom: 18 },
  navRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
  },
  navRowActive: { backgroundColor: c.primarySoft },
  navLabel: { fontSize: 15, color: c.text },
  hint: { fontSize: 12, color: c.textMuted, marginTop: 1 },
  divider: { height: 1, backgroundColor: c.divider, marginVertical: 10 },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    backgroundColor: c.danger,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: { fontSize: 11, color: c.onColor },
  profile: {
    width: PROFILE_WIDTH,
    flexGrow: 0,
    flexShrink: 0,
    backgroundColor: c.surface,
    borderLeftWidth: 1,
    borderLeftColor: c.divider,
  },
  profileContent: { padding: 18, gap: 4 },
  card: { alignItems: "center", paddingVertical: 14, marginBottom: 14 },
  name: { fontSize: 19, color: c.text, marginTop: 12, textAlign: "center" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    alignSelf: "stretch",
    height: 44,
    borderRadius: 14,
    marginTop: 16,
    backgroundColor: c.primary,
  },
  sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 12 },
  sectionTitle: { fontSize: 15, color: c.text },
}));
