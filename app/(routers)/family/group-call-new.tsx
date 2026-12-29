import React, { useMemo, useState } from "react";
import { View, FlatList, TouchableOpacity, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { ChevronLeft, Check, Phone, Calendar } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { FamilyAvatar } from "@/src/ui/FamilyAvatar";
import { RootState } from "@/src/redux/store";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useGroupCall } from "@/src/contexts/GroupCallProvider";

/**
 * Pick a family, then multi-select who in it to ring — the "select and
 * add people to the group call" flow (item 6). Starts the call via
 * GroupCallProvider's existing targetUserIds support, so only the people
 * you pick actually get rung, not the whole family.
 */
export default function NewGroupCallScreen() {
  const router = useRouter();
  const { colors, typeStyle } = useTheme();
  const { startGroupCall } = useGroupCall();
  const currentUser = useSelector((state: RootState) => state.user.user);
  const families = useSelector((state: RootState) => state.family.families);

  const [familyId, setFamilyId] = useState<string | null>(
    families.length === 1 ? families[0]._id : null,
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const family = families.find((f) => f._id === familyId);
  const members = useMemo(
    () =>
      (family?.members || []).filter((m: any) => m._id !== currentUser?._id),
    [family, currentUser?._id],
  );

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const start = async () => {
    if (!familyId) return;
    await startGroupCall({
      familyIds: [familyId],
      targetUserIds: selected.size > 0 ? [...selected] : undefined,
    });
    router.replace("/(routers)/family/group-call" as any);
  };

  const renderBetaBanner = () => (
    <View
      style={{
        marginHorizontal: 16,
        marginBottom: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 14,
        backgroundColor: colors.primarySoft,
        borderWidth: 1,
        borderColor: colors.primary,
        gap: 2,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <AppText type="bold" style={{ fontSize: 12.5, color: colors.text }}>
          Group Calls in Beta
        </AppText>
        <View
          style={{
            backgroundColor: colors.primary,
            paddingHorizontal: 6,
            paddingVertical: 1,
            borderRadius: 6,
          }}
        >
          <AppText
            type="bold"
            style={{ fontSize: 9.5, color: colors.primaryText }}
          >
            BETA
          </AppText>
        </View>
      </View>
      <AppText
        style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17 }}
      >
        Calls are in beta — you may experience occasional call bugs or
        connection issues.
      </AppText>
    </View>
  );

  if (!familyId) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: 16,
            gap: 12,
          }}
        >
          <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
            <ChevronLeft size={24} color={colors.text} />
          </TouchableOpacity>
          <AppText
            type="bold"
            style={[typeStyle.h2, { color: colors.text, flex: 1 }]}
          >
            Group Call — Choose Family
          </AppText>
        </View>
        {renderBetaBanner()}
        <FlatList
          data={families}
          keyExtractor={(f) => f._id}
          renderItem={({ item }) => (
            <TouchableOpacity
              onPress={() => setFamilyId(item._id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                padding: 16,
                gap: 12,
              }}
              activeOpacity={0.7}
            >
              <FamilyAvatar
                name={item.familyName}
                photo={(item as any).familyPhoto}
                seed={item._id}
                size={44}
              />
              <AppText style={[typeStyle.body, { color: colors.text }]}>
                {item.familyName}
              </AppText>
            </TouchableOpacity>
          )}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          padding: 16,
          gap: 12,
        }}
      >
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={24} color={colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <AppText type="bold" style={[typeStyle.h2, { color: colors.text }]}>
              {family?.familyName}
            </AppText>
            <View
              style={{
                backgroundColor: colors.primarySoft,
                borderWidth: 1,
                borderColor: colors.primary,
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 6,
              }}
            >
              <AppText
                type="bold"
                style={{ fontSize: 9.5, color: colors.text }}
              >
                BETA
              </AppText>
            </View>
          </View>
          <AppText style={[typeStyle.caption, { color: colors.textMuted }]}>
            {selected.size === 0
              ? "Everyone will be rung"
              : `${selected.size} selected`}
          </AppText>
        </View>
      </View>

      {renderBetaBanner()}

      {Platform.OS === "web" && (
        <TouchableOpacity
          onPress={() =>
            router.push({ pathname: "/family/keydates", params: { familyId, meeting: "1" } } as any)
          }
          style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <Calendar size={22} color={colors.primary} />
          <AppText type="bold" style={{ color: colors.text, fontSize: 15 }}>
            Schedule for later
          </AppText>
        </TouchableOpacity>
      )}

      <FlatList
        data={members}
        keyExtractor={(m: any) => m._id}
        contentContainerStyle={{ paddingBottom: 140 }}
        renderItem={({ item }: { item: any }) => {
          const isSelected = selected.has(item._id);
          const name =
            `${item.firstName || ""} ${item.lastName || ""}`.trim() || "Member";
          return (
            <TouchableOpacity
              onPress={() => toggle(item._id)}
              style={{
                flexDirection: "row",
                alignItems: "center",
                padding: 16,
                gap: 12,
              }}
              activeOpacity={0.7}
            >
              <FamilyAvatar
                name={name}
                photo={item.profilePicture}
                seed={item._id}
                size={44}
              />
              <AppText
                style={[typeStyle.body, { color: colors.text, flex: 1 }]}
              >
                {name}
              </AppText>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  borderWidth: 2,
                  borderColor: isSelected ? colors.primary : colors.border,
                  backgroundColor: isSelected ? colors.primary : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {isSelected && <Check size={14} color={colors.primaryText} />}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity
        onPress={start}
        style={{
          position: "absolute",
          bottom: 32,
          left: 20,
          right: 20,
          height: 54,
          borderRadius: 16,
          backgroundColor: colors.primary,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
        }}
        activeOpacity={0.85}
      >
        <Phone size={18} color={colors.primaryText} />
        <AppText
          type="bold"
          style={{ color: colors.primaryText, fontSize: 16 }}
        >
          {selected.size === 0
            ? "Call Whole Family"
            : `Call ${selected.size} Selected`}
        </AppText>
      </TouchableOpacity>
    </SafeAreaView>
  );
}
