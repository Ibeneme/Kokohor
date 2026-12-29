import React, { useMemo } from "react";
import { View, TouchableOpacity, FlatList, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSelector } from "react-redux";
import { Redirect, useRouter } from "expo-router";
import { Mic, MicOff, Volume2, PhoneOff, Check, X } from "lucide-react-native";
import { Avatar } from "@/src/components/Avatar";
import { useSingleFlight, useTapGuard } from "@/src/utils/useSingleFlight";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import {
  useGroupCall,
  GroupCallParticipant,
} from "@/src/contexts/GroupCallProvider";
import { RootState } from "@/src/redux/store";

/**
 * One screen covering every phase of a family/group audio call — ringing
 * (incoming), calling (outgoing), and in-call — since state lives in
 * GroupCallProvider rather than navigation params, this screen just renders
 * whatever that state currently is.
 */
export default function GroupCallScreen() {
  const router = useRouter();
  const { colors, typeStyle } = useTheme();
  const {
    status,
    incomingCall,
    participants,
    isMuted,
    isSpeakerOn,
    acceptIncomingCall,
    declineIncomingCall,
    leaveCall,
    toggleMute,
    toggleSpeaker,
  } = useGroupCall();

  const families = useSelector((state: RootState) => state.family.families);

  const nameById = useMemo(() => {
    const map: Record<string, string> = {};
    families.forEach((f) => {
      (f.members || []).forEach((m: any) => {
        if (m?._id)
          map[m._id] =
            [m.firstName, m.lastName].filter(Boolean).join(" ") || "Member";
      });
    });
    return map;
  }, [families]);

  const profileById = useMemo(() => {
    const map: Record<
      string,
      { profilePicture?: string | null; avatarConfig?: any }
    > = {};
    families.forEach((f) => {
      (f.members || []).forEach((m: any) => {
        if (m?._id) {
          map[m._id] = {
            profilePicture: m.profilePicture || null,
            avatarConfig: m.avatarConfig || null,
          };
        }
      });
    });
    return map;
  }, [families]);

  const accept = useSingleFlight(acceptIncomingCall);
  const decline = useSingleFlight(declineIncomingCall);
  const ringBusy = accept.busy || decline.busy;

  // Leaving makes the status "idle", which closes this screen below.
  const leave = useSingleFlight(leaveCall);

  const guardedToggleMute = useTapGuard(toggleMute, 350);
  const guardedToggleSpeaker = useTapGuard(toggleSpeaker, 350);

  const callerName = incomingCall
    ? nameById[incomingCall.callerId] || "A family member"
    : "";

  const renderBetaNotice = () => (
    <View
      className="mt-3.5 border rounded-[14px] px-3.5 py-[9px] max-w-80 gap-0.5 bg-primary-soft border-primary"
    >
      <AppText
        type="bold"
        className="text-[12px] text-center text-text"
      >
        Group Calls are in Beta
      </AppText>
      <AppText className="text-[11.5px] text-center leading-[16px] text-text-secondary">
        You may experience occasional call bugs or connection drops while we
        improve calling.
      </AppText>
    </View>
  );

  if (status === "idle") {
    // A refreshed browser page has no screen to go back to.
    if (!router.canGoBack()) return <Redirect href="/(tabs)/home" />;
    router.back();
    return <View className="flex-1 bg-background" />;
  }

  if (status === "incoming") {
    return (
      <SafeAreaView
        className="flex-1 bg-background"
      >
        <View className="flex-1 items-center justify-center px-6">
          <View
            className="border px-2 py-0.5 rounded-[8px] mb-2.5 bg-primary-soft border-primary"
          >
            <AppText
              type="bold"
              className="text-[10px] tracking-[0.4px] text-text"
            >
              BETA CALL
            </AppText>
          </View>
          <View
            className="w-24 h-24 rounded-[48px] items-center justify-center overflow-hidden"
            style={{ backgroundColor: colors.primary + "33" }}
          >
            <Avatar
              size={96}
              profilePicture={
                profileById[incomingCall?.callerId || ""]?.profilePicture ??
                null
              }
              avatarConfig={
                profileById[incomingCall?.callerId || ""]?.avatarConfig ?? null
              }
            />
          </View>
          <AppText
            type="bold"
            style={[typeStyle.h2, { color: colors.text, marginTop: 20 }]}
          >
            {callerName}
          </AppText>
          <AppText
            style={[typeStyle.body, { color: colors.textMuted, marginTop: 6 }]}
          >
            is starting a family call...
          </AppText>
          {renderBetaNotice()}
        </View>

        <View className="flex-row justify-evenly pb-12">
          <TouchableOpacity
            className="w-16 h-16 rounded-[32px] items-center justify-center bg-danger"
            onPress={decline.run}
            accessibilityLabel="Decline call"
            disabled={ringBusy}
            activeOpacity={0.85}
          >
            <X size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            className="w-16 h-16 rounded-[32px] items-center justify-center bg-success"
            onPress={accept.run}
            accessibilityLabel="Accept call"
            disabled={ringBusy}
            activeOpacity={0.85}
          >
            <Check size={26} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  // "outgoing" or "active"
  return (
    <SafeAreaView
      className="flex-1 bg-background"
    >
      <View className="px-5 pt-3 items-center">
        <View className="flex-row items-center gap-2">
          <AppText type="bold" style={[typeStyle.h2, { color: colors.text }]}>
            {status === "outgoing" ? "Calling..." : "Family Call"}
          </AppText>
          <View
            className="border px-2 py-0.5 rounded-[8px] mb-2.5 bg-primary-soft border-primary"
          >
            <AppText
              type="bold"
              className="text-[10px] tracking-[0.4px] text-text"
            >
              BETA
            </AppText>
          </View>
        </View>
        <AppText style={[typeStyle.caption, { color: colors.textMuted }]}>
          {participants.length} on the call
        </AppText>
        {renderBetaNotice()}
      </View>

      <FlatList
        data={participants}
        keyExtractor={(p) => p.socketId}
        numColumns={3}
        contentContainerClassName="p-4 gap-4"
        columnWrapperStyle={{ gap: 16 }}
        renderItem={({ item }: { item: GroupCallParticipant }) => (
          <View className="flex-1 items-center gap-1.5">
            <View
              className={`w-16 h-16 rounded-[32px] border-2 items-center justify-center bg-card overflow-hidden ${item.audioMuted ? "border-danger" : "border-border"}`}
            >
              <Avatar
                size={56}
                profilePicture={
                  item.profilePicture ??
                  profileById[item.userId]?.profilePicture ??
                  null
                }
                avatarConfig={
                  item.avatarConfig ??
                  profileById[item.userId]?.avatarConfig ??
                  null
                }
              />
            </View>
            <AppText
              style={[typeStyle.caption, { color: colors.text }]}
              numberOfLines={1}
            >
              {item.name || nameById[item.userId] || "Member"}
            </AppText>
            {item.audioMuted && <MicOff size={12} color={colors.danger} />}
          </View>
        )}
        ListEmptyComponent={
          <AppText
            style={[
              typeStyle.body,
              { color: colors.textMuted, textAlign: "center", marginTop: 40 },
            ]}
          >
            Waiting for others to join...
          </AppText>
        }
      />

      <View className="flex-row justify-center gap-6 py-6">
        <TouchableOpacity
          className={`w-14 h-14 rounded-[28px] items-center justify-center ${isMuted ? "bg-danger" : "bg-card"}`}
          onPress={guardedToggleMute}
          accessibilityLabel={isMuted ? "Unmute" : "Mute"}
          activeOpacity={0.85}
        >
          {isMuted ? (
            <MicOff size={22} color="#FFFFFF" />
          ) : (
            <Mic size={22} color={colors.text} />
          )}
        </TouchableOpacity>

        {Platform.OS !== "web" && (
        <TouchableOpacity
          className={`w-14 h-14 rounded-[28px] items-center justify-center ${isSpeakerOn ? "bg-primary" : "bg-card"}`}
          onPress={guardedToggleSpeaker}
          activeOpacity={0.85}
        >
          <Volume2
            size={22}
            color={isSpeakerOn ? colors.primaryText : colors.text}
          />
        </TouchableOpacity>
        )}

        <TouchableOpacity
          className="w-14 h-14 rounded-[28px] items-center justify-center bg-danger"
          onPress={leave.run}
          accessibilityLabel="Leave call"
          disabled={leave.busy}
          activeOpacity={0.85}
        >
          <PhoneOff size={22} color="#FFFFFF" />
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
