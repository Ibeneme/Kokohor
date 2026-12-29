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
      className="mx-4 mb-3 px-3.5 py-2.5 rounded-[14px] bg-primary-soft border border-primary gap-0.5"
    >
      <View className="flex-row items-center gap-1.5">
        <AppText type="bold" className="text-[12.5px] text-text">
          Group Calls in Beta
        </AppText>
        <View
          className="bg-primary px-1.5 py-px rounded-[6px]"
        >
          <AppText
            type="bold"
            className="text-[9.5px] text-primary-text"
          >
            BETA
          </AppText>
        </View>
      </View>
      <AppText
        className="text-[12px] text-text-secondary leading-[17px]"
      >
        Calls are in beta — you may experience occasional call bugs or
        connection issues.
      </AppText>
    </View>
  );

  if (!familyId) {
    return (
      <SafeAreaView className="flex-1 bg-background">
        <View
          className="flex-row items-center p-4 gap-3"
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
              className="flex-row items-center p-4 gap-3"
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
    <SafeAreaView className="flex-1 bg-background">
      <View
        className="flex-row items-center p-4 gap-3"
      >
        <TouchableOpacity onPress={() => router.back()} hitSlop={10}>
          <ChevronLeft size={24} color={colors.text} />
        </TouchableOpacity>
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <AppText type="bold" style={[typeStyle.h2, { color: colors.text }]}>
              {family?.familyName}
            </AppText>
            <View
              className="bg-primary-soft border border-primary px-1.5 py-px rounded-[6px]"
            >
              <AppText
                type="bold"
                className="text-[9.5px] text-text"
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
          className="flex-row items-center gap-3 p-4"
          activeOpacity={0.7}
          accessibilityRole="button"
        >
          <Calendar size={22} color={colors.primary} />
          <AppText type="bold" className="text-text text-[15px]">
            Schedule for later
          </AppText>
        </TouchableOpacity>
      )}

      <FlatList
        data={members}
        keyExtractor={(m: any) => m._id}
        contentContainerClassName="pb-35"
        renderItem={({ item }: { item: any }) => {
          const isSelected = selected.has(item._id);
          const name =
            `${item.firstName || ""} ${item.lastName || ""}`.trim() || "Member";
          return (
            <TouchableOpacity
              onPress={() => toggle(item._id)}
              className="flex-row items-center p-4 gap-3"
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
                className={`w-6 h-6 rounded-[12px] border-2 items-center justify-center ${isSelected ? "border-primary bg-primary" : "border-border bg-transparent"}`}
              >
                {isSelected && <Check size={14} color={colors.primaryText} />}
              </View>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity
        onPress={start}
        className="absolute bottom-8 left-5 right-5 h-13.5 rounded-[16px] bg-primary flex-row items-center justify-center gap-2"
        activeOpacity={0.85}
      >
        <Phone size={18} color={colors.primaryText} />
        <AppText
          type="bold"
          className="text-primary-text text-[16px]"
        >
          {selected.size === 0
            ? "Call Whole Family"
            : `Call ${selected.size} Selected`}
        </AppText>
      </TouchableOpacity>
    </SafeAreaView>
  );
}
