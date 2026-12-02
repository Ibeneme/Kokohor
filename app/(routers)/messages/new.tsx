import React, { useMemo, useState } from "react";
import { View, FlatList, TouchableOpacity, TextInput } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { ChevronLeft, MessageCircle, Phone, Video, Search } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { RootState } from "@/src/redux/store";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { requestAwareCall } from "@/src/utils/directCall";

interface Pickable {
  _id: string;
  name: string;
  profilePicture?: string;
  familyName?: string;
}

/**
 * "New message / call" picker — every family member you haven't already
 * chatted or called with, shown alphabetically (item 5 of the calls &
 * messaging rework). People you already talk to stay in the main Inbox
 * list, sorted by recency as before; this screen is just for first contact.
 */
export default function NewContactScreen() {
  const router = useRouter();
  const { colors, typeStyle } = useTheme();
  const { knownIds: knownIdsParam } = useLocalSearchParams<{ knownIds?: string }>();

  const currentUser = useSelector((state: RootState) => state.user.user);
  const families = useSelector((state: RootState) => state.family.families);

  const knownIds = useMemo(() => {
    try {
      const parsed = JSON.parse(String(knownIdsParam || "[]"));
      return new Set<string>(Array.isArray(parsed) ? parsed.map(String) : []);
    } catch {
      return new Set<string>();
    }
  }, [knownIdsParam]);

  const [query, setQuery] = useState("");

  const people = useMemo(() => {
    const byId = new Map<string, Pickable>();
    (families || []).forEach((f) => {
      (f.members || []).forEach((m: any) => {
        if (!m?._id || m._id === currentUser?._id) return;
        if (knownIds.has(String(m._id))) return;
        if (!byId.has(m._id)) {
          byId.set(m._id, {
            _id: m._id,
            name: `${m.firstName || ""} ${m.lastName || ""}`.trim() || "Member",
            profilePicture: m.profilePicture,
            familyName: f.familyName,
          });
        }
      });
    });
    return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [families, currentUser?._id, knownIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return people;
    return people.filter((p) => p.name.toLowerCase().includes(q));
  }, [people, query]);

  const openChat = (person: Pickable) => {
    if (!currentUser?._id) return;
    router.push({
      pathname: "/(routers)/messages/chat",
      params: {
        uuid: [currentUser._id, person._id].sort().join("_"),
        senderId: currentUser._id,
        senderName: `${currentUser.firstName || ""} ${currentUser.lastName || ""}`.trim(),
        receiverId: person._id,
        receiverName: person.name,
        receiverProfilePicture: person.profilePicture || "",
      },
    });
  };

  const call = (person: Pickable, type: "audio" | "video") => {
    if (!currentUser?._id) return;
    requestAwareCall(
      router,
      {
        roomId: [currentUser._id, person._id].sort().join("_"),
        callerId: currentUser._id,
        receiverId: person._id,
        receiverName: person.name,
        receiverProfilePicture: person.profilePicture || "",
      },
      type
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 16,
          paddingVertical: 12,
          gap: 12,
        }}
      >
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={24} color={colors.text} />
        </TouchableOpacity>
        <AppText type="bold" style={[typeStyle.h2, { color: colors.text }]}>
          New Message or Call
        </AppText>
      </View>

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          marginHorizontal: 16,
          marginBottom: 10,
          paddingHorizontal: 12,
          height: 42,
          borderRadius: 12,
          backgroundColor: colors.card,
          gap: 8,
        }}
      >
        <Search size={16} color={colors.textMuted} />
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search family members"
          placeholderTextColor={colors.textMuted}
          style={{ flex: 1, color: colors.text }}
        />
      </View>

      <AppText style={[typeStyle.caption, { color: colors.textMuted, paddingHorizontal: 16, marginBottom: 4 }]}>
        People you haven't messaged or called yet — tap to start.
      </AppText>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item._id}
        contentContainerStyle={{ paddingBottom: 140 }}
        ListEmptyComponent={
          <View style={{ padding: 32, alignItems: "center" }}>
            <AppText style={[typeStyle.body, { color: colors.textMuted, textAlign: "center" }]}>
              {people.length === 0
                ? "You've already connected with everyone in your families."
                : "No one matches that search."}
            </AppText>
          </View>
        }
        renderItem={({ item }) => (
          <TouchableOpacity
            onPress={() => openChat(item)}
            activeOpacity={0.7}
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 16,
              paddingVertical: 10,
              gap: 12,
            }}
          >
            <FamilyAvatar name={item.name} photo={item.profilePicture} seed={item._id} size={46} />
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={[typeStyle.body, { color: colors.text }]} numberOfLines={1}>
                {item.name}
              </AppText>
              {!!item.familyName && (
                <AppText style={[typeStyle.caption, { color: colors.textMuted }]} numberOfLines={1}>
                  {item.familyName}
                </AppText>
              )}
            </View>
            <TouchableOpacity
              onPress={() => call(item, "audio")}
              hitSlop={8}
              style={{ padding: 8, borderRadius: 18, backgroundColor: colors.card, marginRight: 6 }}
            >
              <Phone size={17} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => call(item, "video")}
              hitSlop={8}
              style={{ padding: 8, borderRadius: 18, backgroundColor: colors.card, marginRight: 6 }}
            >
              <Video size={17} color={colors.primary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => openChat(item)}
              hitSlop={8}
              style={{ padding: 8, borderRadius: 18, backgroundColor: colors.primarySoft }}
            >
              <MessageCircle size={17} color={colors.primary} />
            </TouchableOpacity>
          </TouchableOpacity>
        )}
      />
    </SafeAreaView>
  );
}
