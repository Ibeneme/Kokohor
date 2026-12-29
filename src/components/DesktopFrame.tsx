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
import { directChatRoomId } from "@/src/utils/directCall";
import { routeForModule } from "@/src/utils/familyModules";
import { fullName } from "@/src/utils/personName";

// Keep these numbers in step with public/index.html.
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
    <View className="flex-1">
      {showNav && <TopBar />}
      <View className="flex-1 min-h-0 flex-row justify-center">
        {showNav && <SideNav />}
        <View className="flex-1 min-w-0" style={{ maxWidth: root === "(auth)" ? 520 : undefined }}>{children}</View>
        {showNav && hasRoomForProfile && <RightColumn />}
      </View>
    </View>
  );
}

function TopBar() {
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
    <View className="h-18 flex-row items-center gap-3.5 px-6 bg-surface border-b border-b-border">
      <Image
        source={colors.statusBarStyle === "light" ? logoDark : logoLight}
        className="w-31 h-9.5"
        contentFit="contain"
        contentPosition="left"
      />
      <View className="flex-1" />
      <View className="flex-row items-center gap-2.5 w-80 h-10.5 px-3.5 rounded-[10px] bg-surface-alt">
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
          className="flex-1 min-w-0 h-10.5 text-[14.5px] text-text"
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
        className="flex-row items-center justify-center gap-[7px] h-10.5 rounded-[10px] bg-primary px-4.5"
        onPress={() => router.push("/family/create-post" as any)}
        accessibilityRole="link"
      >
        <Plus size={17} color={colors.primaryText} />
        <AppText type="bold" className="text-primary-text">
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
  if (!count) return null;
  return (
    <View className={`min-w-5 h-5 rounded-[10px] px-[5px] items-center justify-center ${quiet ? "bg-border" : "bg-danger"}`}>
      <AppText type="bold" className={`text-[11px] ${quiet ? "text-text-secondary" : "text-on-color"}`}>
        {count > 99 ? "99+" : count}
      </AppText>
    </View>
  );
}

function SectionTitle({ label, count }: { label: string; count?: number }) {
  return (
    <View className="flex-row justify-between items-center h-5 mt-1.5 -mb-1 px-1">
      <AppText type="bold" className="text-[12.5px] tracking-[0.4px] text-text-muted">
        {label}
      </AppText>
      {!!count && <Badge count={count} quiet />}
    </View>
  );
}

function SideNav() {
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
        className={`flex-row items-center gap-3.5 h-13 px-5 ${!first ? "border-t border-t-divider" : ""} ${active ? "bg-primary-soft" : ""}`}
        activeOpacity={0.75}
        accessibilityRole="link"
        accessibilityState={{ selected: active }}
      >
        {active && <View className="absolute left-0 top-0 bottom-0 w-[3px] bg-primary" />}
        <item.Icon size={20} strokeWidth={active ? 2.3 : 1.8} color={active ? colors.primaryDark : colors.textMuted} />
        <AppText type={active ? "bold" : "medium"} className={`flex-1 text-[14.5px] ${active ? "text-primary-dark" : "text-text"}`}>
          {item.label}
        </AppText>
        <Badge count={item.badge || 0} />
      </TouchableOpacity>
    );
  };

  return (
    <ScrollView
      className="w-74 grow-[0] shrink-[0]"
      contentContainerClassName="p-6 gap-4 pr-4"
      accessibilityLabel="Main navigation"
    >
      <TouchableOpacity
        className="rounded-[14px] border border-border bg-card overflow-hidden flex-row items-center gap-3 p-4"
        onPress={() => router.dismissTo("/(tabs)/profile" as any)}
        accessibilityRole="link"
      >
        <Avatar profilePicture={user?.profilePicture} avatarConfig={user?.avatarConfig} size={44} />
        <View className="flex-1">
          <AppText type="bold" className="text-[15px] text-text" numberOfLines={1}>
            {fullName(user, "You")}
          </AppText>
          {!!user?.email && (
            <AppText className="text-[12.5px] text-text-muted mt-px" numberOfLines={1}>
              {user.email}
            </AppText>
          )}
        </View>
      </TouchableOpacity>

      {/* Tabs sit at the bottom of the stack: go back to them, don't pile up. */}
      <View className="rounded-[14px] border border-border bg-card overflow-hidden">
        {tabs.map((t, i) =>
          row(t, i === 0, () =>
            t.path === "/home" && pathname === "/home"
              ? router.setParams({ q: undefined }) // closes an open search
              : router.dismissTo(`/(tabs)${t.path}` as any)
          )
        )}
      </View>

      <SectionTitle label="MORE" />
      <View className="rounded-[14px] border border-border bg-card overflow-hidden">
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
      className="w-84 grow-[0] shrink-[0]"
      contentContainerClassName="p-6 gap-4 pl-4"
    >
      {requests.length > 0 && <SectionTitle label="REQUESTS" count={requests.length} />}
      {requests.map((r) => (
        <View key={r.familyId + r.person._id} className="rounded-[14px] border border-border bg-card overflow-hidden p-4 gap-3.5">
          <View className="flex-row items-center gap-3">
            <Avatar profilePicture={r.person.profilePicture} size={40} />
            <AppText className="flex-1 text-[14.5px] text-text leading-[20px]">
              <AppText type="bold">{fullName(r.person, "Someone")}</AppText> wants to join {r.familyName}
            </AppText>
          </View>
          <View className={`flex-row gap-2.5 ${busy === r.person._id ? "opacity-50" : "opacity-100"}`}>
            <TouchableOpacity
              className="flex-row items-center justify-center gap-[7px] h-10.5 rounded-[10px] bg-primary flex-1"
              onPress={() => answer(r, true)}
              accessibilityRole="button"
            >
              <AppText type="bold" className="text-primary-text">
                Accept
              </AppText>
            </TouchableOpacity>
            <TouchableOpacity
              className="flex-row items-center justify-center gap-[7px] h-10.5 rounded-[10px] bg-card flex-1 border border-border"
              onPress={() => answer(r, false)}
              accessibilityRole="button"
            >
              <AppText type="bold" className="text-text">
                Decline
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      ))}

      <SectionTitle label="FAMILIES" count={families.length} />
      <View className="rounded-[14px] border border-border bg-card overflow-hidden py-2">
        {families.map((f: any) => (
          <TouchableOpacity
            key={f._id}
            className="flex-row items-center gap-3 px-4 py-2"
            onPress={() => router.push(`/family/${f._id}` as any)}
            activeOpacity={0.75}
            accessibilityRole="link"
          >
            <FamilyAvatar name={f.familyName} photo={f.familyPhoto} seed={f._id} size={38} />
            <AppText type="medium" className="flex-1 text-[14.5px] text-text" numberOfLines={1}>
              {f.familyName}
            </AppText>
            <Badge count={unreadByFamily[f._id] || 0} />
          </TouchableOpacity>
        ))}
        {families.length === 0 && (
          <TouchableOpacity
            className="flex-row items-center gap-3 px-4 py-2"
            onPress={() => router.dismissTo("/(tabs)/families" as any)}
            accessibilityRole="link"
          >
            <AppText className="text-[12.5px] text-text-muted mt-px">Create or join a family</AppText>
          </TouchableOpacity>
        )}
      </View>

      {contacts.length > 0 && <SectionTitle label="CONTACTS" count={contacts.length} />}
      {contacts.length > 0 && (
        <View className="rounded-[14px] border border-border bg-card overflow-hidden py-2">
          {contacts.map((m) => (
            <TouchableOpacity
              key={m._id}
              className="flex-row items-center gap-3 px-4 py-2"
              onPress={() => openChat(m)}
              activeOpacity={0.75}
              accessibilityRole="link"
              accessibilityLabel={`Message ${fullName(m, "")}`}
            >
              <Avatar profilePicture={m.profilePicture} avatarConfig={m.avatarConfig} size={38} />
              <AppText type="medium" className="flex-1 text-[14.5px] text-text" numberOfLines={1}>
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
