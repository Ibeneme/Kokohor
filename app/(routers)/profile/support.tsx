import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  Linking,
  TextInput as RNTextInput,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ArrowLeft,
  Mail,
  Phone,
  HelpCircle,
  Shield,
  Users,
  Lock,
  ChevronRight,
  ChevronDown,
  LifeBuoy,
  Search,
  Image as ImageIcon,
  MessageCircle,
  Clock,
  BadgeCheck,
  Smile,
  Pin,
  Palette,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";

import { makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";

const BRAND = "#ffd000";
const RECENT_KEY = "support_recent_topics_v1";

// Updated Palette for Consistency — accented with the app's #ffd000 brand
// color rather than the generic theme primary, per the Help & Support spec.
const buildPalette = (c: ThemeColors) => ({
  COLORS: {
    primaryGold: BRAND,
    goldLight: "#FFF7CC",
    slateDark: c.text,
    slateText: c.text,
    slateLight: c.textMuted,
    bg: c.background,
    card: c.card,
    border: c.border,
  },
});
const usePalette = makeThemedPalette(buildPalette);

interface Topic {
  id: string;
  icon: React.ReactNode;
  title: string;
  desc: string;
  body: string;
  keywords: string;
}

const TOPICS: Topic[] = [
  {
    id: "images",
    icon: <ImageIcon size={18} color={BRAND} />,
    title: "Posts & photos not showing",
    desc: "Why an image might look blank, and how we fix it",
    body:
      "Photos you post are stored as secure links. If one doesn't load right away, pull down to refresh the feed — the app also retries automatically and logs a warning so we can track down any stubborn links. Videos and images both respect the aspect ratio you shared them in.",
    keywords: "image photo picture upload blank broken feed media",
  },
  {
    id: "posting",
    icon: <HelpCircle size={18} color={BRAND} />,
    title: "Creating a post",
    desc: "Post To, Visibility, dates, and location sharing",
    body:
      "When you tap the checkmark to share a post, a confirmation sheet opens where you choose who it Posts To, its Visibility (Public, Family, or a Family Group), and — for events — a date, time, and optional location. Nothing is shared until you tap Post Now on that sheet, so you can always back out and adjust first.",
    keywords: "post create visibility family group date time location share new",
  },
  {
    id: "edit-delete",
    icon: <Clock size={18} color={BRAND} />,
    title: "Editing & deleting posts and messages",
    desc: "The 1-hour window, and your options after that",
    body:
      "You can edit or fully delete your own post or message within 1 hour of sending it. After that window, you can still remove it from your own view any time — either by deleting it just for you or, for posts, choosing \"Ignore\" to stop seeing it in your feed without affecting anyone else. Deleting always shows a quick confirmation sheet first, with a loading indicator while it processes so nothing feels stuck.",
    keywords: "edit delete remove hide ignore 1 hour window message post",
  },
  {
    id: "status",
    icon: <Clock size={18} color={BRAND} />,
    title: "Status & Stories (24 hours)",
    desc: "Posting, auto-expiry, and file size limits",
    body:
      "Status updates — photo, video, or text — live at the top of your Inbox and disappear automatically after 24 hours. Photos can be up to 15MB and videos up to 50MB. A red \"New\" badge shows on anyone whose status you haven't seen yet. Long-press your own circle any time to post a new one.",
    keywords: "status story stories 24 hour expire new badge size limit",
  },
  {
    id: "status-privacy",
    icon: <Shield size={18} color={BRAND} />,
    title: "Status privacy & who views it",
    desc: "Audience controls, viewer lists, and hiding your view",
    body:
      "Before posting a status, choose exactly who can see it: Everyone, Families (all of yours or just the ones you pick), only specific people, or everyone except certain families or people. Open your own status and tap \"Viewed by\" to see who's watched it. Watching someone else's status? Tap the eye icon to hide your own view from their list — you can toggle this back any time. You can also mute a person's or family's statuses, forward any status you can see to a contact, or tap a status author's name to message them directly.",
    keywords: "status audience privacy viewer hide mute forward everyone families specific people exclude",
  },
  {
    id: "comments",
    icon: <MessageCircle size={18} color={BRAND} />,
    title: "Comments, replies & @mentions",
    desc: "Threaded replies and tagging people",
    body:
      "Tap Reply under any comment to respond directly to it — the original commenter is automatically notified, even if you don't type their @name. Type @ followed by a name anywhere in a comment or post to tag someone from your chat contacts: they'll get a notification and, if the post wasn't already visible to them, tagging gives them access to view it.",
    keywords: "comment reply mention tag @ notify access",
  },
  {
    id: "messaging",
    icon: <Smile size={18} color={BRAND} />,
    title: "Chat: reactions, GIFs & voice notes",
    desc: "Typing, delivered, read receipts, and more",
    body:
      "Chats show live typing, sent, delivered, and read states. React to any message or reply with an emoji, send GIFs, or record a WhatsApp-style voice note by holding the mic button. A message from someone new to you arrives as a request — replying approves it, and the conversation then behaves like any other chat.",
    keywords: "chat message reaction emoji gif voice note typing read receipt request",
  },
  {
    id: "organize",
    icon: <Pin size={18} color={BRAND} />,
    title: "Pin, Favorites & blocking",
    desc: "Keep your Inbox organized your way",
    body:
      "Pin up to 3 chats to keep them at the top of your Inbox, and mark anyone as a Favorite for quick access. Blocking someone hides everything they do across posts, chats, statuses, and calls — in both directions.",
    keywords: "pin favorite block organize inbox chat",
  },
  {
    id: "chat-reset",
    icon: <Lock size={18} color={BRAND} />,
    title: "Chat Reset",
    desc: "Clear your pins and favorites in one tap",
    body:
      "If you ever want a clean slate, Chat Reset in your Profile clears your pinned chats and favorites in one tap — your messages themselves are never touched.",
    keywords: "chat reset profile pins favorites clear",
  },
  {
    id: "verification",
    icon: <BadgeCheck size={18} color={BRAND} />,
    title: "Verified badges",
    desc: "What the checkmark means, and showing or hiding it",
    body:
      "A verified badge appears next to your name everywhere you show up — posts, chats, statuses, calls, and your profile — once your account is verified. You can turn the badge's visibility on or off any time from Profile without losing your verified status; it's visible by default.",
    keywords: "verified badge checkmark verification profile visible hide",
  },
  {
    id: "security",
    icon: <Shield size={18} color={BRAND} />,
    title: "Account & sessions",
    desc: "Staying signed in, and your latest login",
    body:
      "You can stay signed in for up to a year, so you won't be logged out unexpectedly. We also keep a record of the device used on your most recent login, visible to you for security peace of mind.",
    keywords: "session login token device security account signed in",
  },
  {
    id: "themes",
    icon: <Palette size={18} color={BRAND} />,
    title: "Themes & appearance",
    desc: "Switching themes and the app's brand color",
    body:
      "Pick a theme from Profile → Appearance. Across the app, key actions and highlights use Kokohor's signature gold (#ffd000) so things like the brand mark, the create-post button, and verified-badge accents stay consistent wherever you are.",
    keywords: "theme appearance color dark light brand gold",
  },
];

const SupportPage = () => {
  const { COLORS } = usePalette();
  const router = useRouter();

  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);

  useEffect(() => {
    AsyncStorage.getItem(RECENT_KEY)
      .then((raw) => {
        if (raw) setRecentIds(JSON.parse(raw));
      })
      .catch(() => {});
  }, []);

  const openTopic = (id: string) => {
    setExpandedId((prev) => (prev === id ? null : id));
    setRecentIds((prev) => {
      const next = [id, ...prev.filter((x) => x !== id)].slice(0, 6);
      AsyncStorage.setItem(RECENT_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const openEmail = () => Linking.openURL("mailto:kokohorcircle@gmail.com");
  const openPhone = () => Linking.openURL("tel:18005463733");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return TOPICS;
    return TOPICS.filter(
      (t) => t.title.toLowerCase().includes(q) || t.desc.toLowerCase().includes(q) || t.keywords.includes(q)
    );
  }, [query]);

  const recentTopics = useMemo(
    () => recentIds.map((id) => TOPICS.find((t) => t.id === id)).filter(Boolean) as Topic[],
    [recentIds]
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      {/* Header */}
      <View className="flex-row items-center justify-between px-5 py-3 bg-card border-b border-b-border">
        <TouchableOpacity onPress={() => router.back()} className="w-10.5 h-10.5 rounded-[12px] bg-background justify-center items-center">
          <ArrowLeft size={22} color={COLORS.slateText} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[16px] text-text uppercase tracking-[1px]">
          Help Center
        </AppText>
        <View className="w-10.5" />
      </View>

      <ScrollView contentContainerClassName="px-5" showsVerticalScrollIndicator={false}>
        {/* Contact Support Hero Card */}
        <View className="items-center mt-7.5 mb-5">
          <View className="w-17.5 h-17.5 rounded-[25px] bg-card justify-center items-center mb-[15px]">
            <LifeBuoy size={32} color={COLORS.primaryGold} />
          </View>
          <AppText type="bold" className="text-[24px] text-text tracking-[-0.5px]">
            How can we help?
          </AppText>
          <AppText className="text-[14px] text-text-muted mt-1">Our team typically responds within 24 hours.</AppText>
        </View>

        {/* Search */}
        <View className="flex-row items-center gap-2 bg-card rounded-[14px] border border-border px-3.5 py-2.5 mt-1">
          <Search size={16} color={COLORS.slateLight} />
          <RNTextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search help articles"
            placeholderTextColor={COLORS.slateLight}
            className="flex-1 text-[14px] text-text p-0"
          />
        </View>

        {/* Recent */}
        {!query && recentTopics.length > 0 && (
          <View className="mt-[25px]">
            <AppText type="bold" className="text-[18px] text-text mb-[15px] ml-1">
              Recent
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
              {recentTopics.map((t) => (
                <TouchableOpacity key={t.id} className="bg-[#FFF7CC] rounded-[16px] px-3.5 py-2 max-w-55" onPress={() => openTopic(t.id)}>
                  <AppText className="text-[12.5px] text-text font-semibold" numberOfLines={1}>
                    {t.title}
                  </AppText>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        <View className="mt-[25px]">
          <TouchableOpacity className="flex-row items-center bg-card p-4.5 rounded-[20px] mb-3 gap-[15px] border border-border" onPress={openEmail}>
            <View className="w-11 h-11 rounded-[14px] bg-[#FFF7CC] justify-center items-center">
              <Mail size={20} color={COLORS.primaryGold} />
            </View>
            <View className="flex-1">
              <AppText className="text-[12px] text-text-muted uppercase font-bold">Email Support</AppText>
              <AppText type="bold" className="text-[15px] text-text mt-px">
                kokohorcircle@gmail.com
              </AppText>
            </View>
            <ChevronRight size={18} color={COLORS.slateLight} />
          </TouchableOpacity>

          <TouchableOpacity className="flex-row items-center bg-card p-4.5 rounded-[20px] mb-3 gap-[15px] border border-border" onPress={openPhone}>
            <View className="w-11 h-11 rounded-[14px] bg-[#FFF7CC] justify-center items-center">
              <Phone size={20} color={COLORS.primaryGold} />
            </View>
            <View className="flex-1">
              <AppText className="text-[12px] text-text-muted uppercase font-bold">Call Support</AppText>
              <AppText type="bold" className="text-[15px] text-text mt-px">
                1 (800) 546-3733
              </AppText>
            </View>
            <ChevronRight size={18} color={COLORS.slateLight} />
          </TouchableOpacity>
        </View>

        {/* Guides */}
        <View className="mt-[25px]">
          <AppText type="bold" className="text-[18px] text-text mb-[15px] ml-1">
            {query ? `Results for "${query}"` : "Guides"}
          </AppText>
          <View className="bg-card rounded-[24px] px-4 border border-border">
            {filtered.length === 0 ? (
              <AppText className="text-text-muted py-5 text-center">
                No matching articles — try a different search.
              </AppText>
            ) : (
              filtered.map((t, i) => (
                <View key={t.id}>
                  <TouchableOpacity
                    className={`flex-row items-center py-4.5 border-b-background gap-[15px] ${i === filtered.length - 1 ? "border-b-0" : "border-b"}`}
                    onPress={() => openTopic(t.id)}
                  >
                    <View className="w-9 h-9 rounded-[10px] bg-background justify-center items-center">{t.icon}</View>
                    <View className="flex-1">
                      <AppText type="bold" className="text-[15px] text-text">
                        {t.title}
                      </AppText>
                      <AppText className="text-[13px] text-text-muted mt-0.5">{t.desc}</AppText>
                    </View>
                    {expandedId === t.id ? (
                      <ChevronDown size={16} color={COLORS.border} />
                    ) : (
                      <ChevronRight size={16} color={COLORS.border} />
                    )}
                  </TouchableOpacity>
                  {expandedId === t.id && (
                    <View className="px-0.5 pb-4">
                      <AppText className="text-[13.5px] text-text-muted leading-[20px]">{t.body}</AppText>
                    </View>
                  )}
                </View>
              ))
            )}
          </View>
        </View>

        <View className="h-10" />
      </ScrollView>
    </SafeAreaView>
  );
};

export default SupportPage;
