import React, { useMemo } from "react";
import { View, TouchableOpacity, StyleSheet, FlatList, Platform } from "react-native";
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
      style={[
        styles.betaNoticeBox,
        { backgroundColor: colors.primarySoft, borderColor: colors.primary },
      ]}
    >
      <AppText
        type="bold"
        style={[styles.betaNoticeTitle, { color: colors.text }]}
      >
        Group Calls are in Beta
      </AppText>
      <AppText style={[styles.betaNoticeBody, { color: colors.textSecondary }]}>
        You may experience occasional call bugs or connection drops while we
        improve calling.
      </AppText>
    </View>
  );

  if (status === "idle") {
    // A refreshed browser page has no screen to go back to.
    if (!router.canGoBack()) return <Redirect href="/(tabs)/home" />;
    router.back();
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  if (status === "incoming") {
    return (
      <SafeAreaView
        style={[styles.container, { backgroundColor: colors.background }]}
      >
        <View style={styles.centered}>
          <View
            style={[
              styles.betaBadge,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.primary,
              },
            ]}
          >
            <AppText
              type="bold"
              style={[styles.betaBadgeText, { color: colors.text }]}
            >
              BETA CALL
            </AppText>
          </View>
          <View
            style={[
              styles.bigAvatar,
              { backgroundColor: colors.primary + "33", overflow: "hidden" },
            ]}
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

        <View style={styles.incomingActions}>
          <TouchableOpacity
            style={[styles.roundBtn, { backgroundColor: colors.danger }]}
            onPress={decline.run}
            accessibilityLabel="Decline call"
            disabled={ringBusy}
            activeOpacity={0.85}
          >
            <X size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.roundBtn, { backgroundColor: colors.success }]}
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
      style={[styles.container, { backgroundColor: colors.background }]}
    >
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <AppText type="bold" style={[typeStyle.h2, { color: colors.text }]}>
            {status === "outgoing" ? "Calling..." : "Family Call"}
          </AppText>
          <View
            style={[
              styles.betaBadge,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.primary,
              },
            ]}
          >
            <AppText
              type="bold"
              style={[styles.betaBadgeText, { color: colors.text }]}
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
        contentContainerStyle={{ padding: 16, gap: 16 }}
        columnWrapperStyle={{ gap: 16 }}
        renderItem={({ item }: { item: GroupCallParticipant }) => (
          <View style={styles.participantTile}>
            <View
              style={[
                styles.participantAvatar,
                {
                  backgroundColor: colors.card,
                  borderColor: item.audioMuted ? colors.danger : colors.border,
                  overflow: "hidden",
                },
              ]}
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

      <View style={styles.controls}>
        <TouchableOpacity
          style={[
            styles.controlBtn,
            { backgroundColor: isMuted ? colors.danger : colors.card },
          ]}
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
          style={[
            styles.controlBtn,
            { backgroundColor: isSpeakerOn ? colors.primary : colors.card },
          ]}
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
          style={[styles.controlBtn, { backgroundColor: colors.danger }]}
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  betaBadge: {
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    marginBottom: 10,
  },
  betaBadgeText: {
    fontSize: 10,
    letterSpacing: 0.4,
  },
  betaNoticeBox: {
    marginTop: 14,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
    maxWidth: 320,
    gap: 2,
  },
  betaNoticeTitle: {
    fontSize: 12,
    textAlign: "center",
  },
  betaNoticeBody: {
    fontSize: 11.5,
    textAlign: "center",
    lineHeight: 16,
  },
  bigAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: "center",
    justifyContent: "center",
  },
  incomingActions: {
    flexDirection: "row",
    justifyContent: "space-evenly",
    paddingBottom: 48,
  },
  roundBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    alignItems: "center",
  },
  headerTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  participantTile: {
    flex: 1,
    alignItems: "center",
    gap: 6,
  },
  participantAvatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  controls: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 24,
    paddingVertical: 24,
  },
  controlBtn: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
});
