import React, { useMemo } from "react";
import { View, TouchableOpacity, StyleSheet, FlatList } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSelector } from "react-redux";
import { useRouter } from "expo-router";
import { Mic, MicOff, Volume2, PhoneOff, Users, Check, X } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useGroupCall, GroupCallParticipant } from "@/src/contexts/GroupCallProvider";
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

  // Best-effort userId -> display name, from whatever family rosters are
  // already loaded client-side (the call itself is authorized server-side
  // regardless of whether a name is found here).
  const nameById = useMemo(() => {
    const map: Record<string, string> = {};
    families.forEach((f) => {
      (f.members || []).forEach((m: any) => {
        if (m?._id) map[m._id] = [m.firstName, m.lastName].filter(Boolean).join(" ") || "Member";
      });
    });
    return map;
  }, [families]);

  const callerName = incomingCall ? nameById[incomingCall.callerId] || "A family member" : "";

  if (status === "idle") {
    // Nothing to show (e.g. deep-linked here directly) — bounce back.
    if (router.canGoBack()) router.back();
    return <View style={{ flex: 1, backgroundColor: colors.background }} />;
  }

  if (status === "incoming") {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={styles.centered}>
          <View style={[styles.bigAvatar, { backgroundColor: colors.primary + "33" }]}>
            <Users size={40} color={colors.primary} />
          </View>
          <AppText type="bold" style={[typeStyle.h2, { color: colors.text, marginTop: 20 }]}>
            {callerName}
          </AppText>
          <AppText style={[typeStyle.body, { color: colors.textMuted, marginTop: 6 }]}>
            is starting a family call...
          </AppText>
        </View>

        <View style={styles.incomingActions}>
          <TouchableOpacity
            style={[styles.roundBtn, { backgroundColor: colors.danger }]}
            onPress={declineIncomingCall}
            activeOpacity={0.85}
          >
            <X size={26} color="#FFFFFF" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.roundBtn, { backgroundColor: colors.success }]}
            onPress={acceptIncomingCall}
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
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <AppText type="bold" style={[typeStyle.h2, { color: colors.text }]}>
          {status === "outgoing" ? "Calling..." : "Family Call"}
        </AppText>
        <AppText style={[typeStyle.caption, { color: colors.textMuted }]}>
          {participants.length} on the call
        </AppText>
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
                { backgroundColor: colors.card, borderColor: item.audioMuted ? colors.danger : colors.border },
              ]}
            >
              <Users size={22} color={colors.textMuted} />
            </View>
            <AppText style={[typeStyle.caption, { color: colors.text }]} numberOfLines={1}>
              {nameById[item.userId] || "Member"}
            </AppText>
            {item.audioMuted && <MicOff size={12} color={colors.danger} />}
          </View>
        )}
        ListEmptyComponent={
          <AppText style={[typeStyle.body, { color: colors.textMuted, textAlign: "center", marginTop: 40 }]}>
            Waiting for others to join...
          </AppText>
        }
      />

      <View style={styles.controls}>
        <TouchableOpacity
          style={[styles.controlBtn, { backgroundColor: isMuted ? colors.danger : colors.card }]}
          onPress={toggleMute}
          activeOpacity={0.85}
        >
          {isMuted ? <MicOff size={22} color="#FFFFFF" /> : <Mic size={22} color={colors.text} />}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.controlBtn, { backgroundColor: isSpeakerOn ? colors.primary : colors.card }]}
          onPress={toggleSpeaker}
          activeOpacity={0.85}
        >
          <Volume2 size={22} color={isSpeakerOn ? colors.primaryText : colors.text} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.controlBtn, { backgroundColor: colors.danger }]}
          onPress={() => {
            leaveCall();
            if (router.canGoBack()) router.back();
          }}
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
  centered: { flex: 1, alignItems: "center", justifyContent: "center" },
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
