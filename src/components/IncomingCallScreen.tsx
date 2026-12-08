import React, { useEffect, useRef } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  Modal,
  StatusBar,
  Platform,
  BackHandler,
} from "react-native";
import { Image } from "expo-image";
import { FullWindowOverlay } from "react-native-screens";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Phone, PhoneOff, Video as VideoIcon } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useCall } from "@/src/contexts/CallProvider";
import { useCallAvailability } from "@/src/contexts/CallAvailabilityProvider";
import { useSingleFlight } from "@/src/utils/useSingleFlight";

/**
 * Full-screen incoming call UI (WhatsApp / FaceTime style).
 *
 * This is deliberately NOT a banner: when a call comes in while the app is
 * open (or the socket is alive), the whole screen is taken over so it can
 * never be mistaken for — or dismissed like — a push notification. The
 * ringtone itself is owned by CallProvider (startIncomingRing /
 * stopAllRinging), which stops it the moment the status leaves "ringing",
 * i.e. on accept, decline, timeout or remote hang-up.
 *
 * Push notifications stay as the offline/background fallback only;
 * CallProvider cancels the system call notification as soon as this screen
 * takes over, so two ringtones never play at once.
 */

const BG_DEEP = "#09090B";
const SUCCESS_GREEN = "#10B981";
const DANGER_RED = "#EF4444";
const ACCENT = "#FBBF24";

export default function IncomingCallScreen() {
  const { callStatus, callInfo, acceptAndOpenCall, endCall } = useCall();
  const { callsEnabled } = useCallAvailability();
  const insets = useSafeAreaInsets();

  // A ringing phone gets jabbed at. Without a guard, a double-tap on Accept
  // fires two accepts (two joins / duplicate signalling) and a tap on both
  // buttons can accept and end the same call.
  const accept = useSingleFlight(acceptAndOpenCall);
  const decline = useSingleFlight(endCall);
  const actionBusy = accept.busy || decline.busy;

  const isIncomingRinging =
    callStatus === "ringing" && !!callInfo && !callInfo.isCaller;

  // Pulsing halo behind the caller avatar while it rings.
  const pulse = useRef(new Animated.Value(0)).current;
  // Subtle "shake" on the answer button so the affordance is obvious.
  const bob = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    // Calls switched off app-wide: never present the ring UI.
    if (!callsEnabled) return null;
    if (!isIncomingRinging) {
      pulse.setValue(0);
      bob.setValue(0);
      return;
    }
    const pulseLoop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 1800,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      })
    );
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, {
          toValue: -1,
          duration: 420,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(bob, {
          toValue: 0,
          duration: 420,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.delay(900),
      ])
    );
    pulseLoop.start();
    bobLoop.start();
    return () => {
      pulseLoop.stop();
      bobLoop.stop();
    };
  }, [isIncomingRinging, pulse, bob]);

  // Android back must not silently dismiss a ringing call.
  useEffect(() => {
    if (!isIncomingRinging) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, [isIncomingRinging]);

  if (!isIncomingRinging || !callInfo) return null;

  const isVideo = callInfo.callType === "video";
  const name = callInfo.callerName || "Unknown caller";
  const picture = callInfo.callerProfilePicture;
  const initial = (name.trim().charAt(0) || "?").toUpperCase();

  const haloScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.75],
  });
  const haloOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.35, 0],
  });
  const bobY = bob.interpolate({ inputRange: [-1, 0], outputRange: [-10, 0] });

  const body = (
    <>
      <StatusBar barStyle="light-content" backgroundColor={BG_DEEP} />
      <View
        style={[
          styles.root,
          { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 44 },
        ]}
      >
        <View style={styles.header}>
          <AppText style={styles.appLabel}>Kokohor</AppText>
          <AppText style={styles.incomingLabel}>
            {isVideo ? "Incoming video call" : "Incoming call"}
          </AppText>
        </View>

        <View style={styles.callerBlock}>
          <View style={styles.avatarArea}>
            <Animated.View
              style={[
                styles.halo,
                { opacity: haloOpacity, transform: [{ scale: haloScale }] },
              ]}
            />
            <View style={styles.avatarRing}>
              {picture ? (
                <Image
                  source={{ uri: picture }}
                  style={styles.avatar}
                  contentFit="cover"
                />
              ) : (
                <View style={[styles.avatar, styles.avatarFallback]}>
                  <AppText type="bold" style={styles.avatarInitial}>
                    {initial}
                  </AppText>
                </View>
              )}
            </View>
          </View>

          <AppText type="bold" style={styles.name} numberOfLines={1}>
            {name}
          </AppText>
          <View style={styles.subRow}>
            {isVideo ? (
              <VideoIcon size={15} color={ACCENT} />
            ) : (
              <Phone size={15} color={ACCENT} />
            )}
            <AppText style={styles.sub}>Ringing…</AppText>
          </View>
        </View>

        <View style={styles.actions}>
          <View style={styles.actionCol}>
            <TouchableOpacity
              style={[styles.actionBtn, styles.declineBtn]}
              onPress={decline.run}
              disabled={actionBusy}
              activeOpacity={0.85}
              accessibilityLabel="Decline call"
            >
              <PhoneOff size={30} color="#FFFFFF" />
            </TouchableOpacity>
            <AppText style={styles.actionLabel}>Decline</AppText>
          </View>

          <View style={styles.actionCol}>
            <Animated.View style={{ transform: [{ translateY: bobY }] }}>
              <TouchableOpacity
                style={[styles.actionBtn, styles.acceptBtn]}
                onPress={accept.run}
                disabled={actionBusy}
                activeOpacity={0.85}
                accessibilityLabel="Accept call"
              >
                {isVideo ? (
                  <VideoIcon size={30} color="#FFFFFF" />
                ) : (
                  <Phone size={30} color="#FFFFFF" />
                )}
              </TouchableOpacity>
            </Animated.View>
            <AppText style={styles.actionLabel}>Accept</AppText>
          </View>
        </View>
      </View>
    </>
  );

  // Must sit above every screen AND any open sheet/modal. On iOS a second
  // RN <Modal> silently fails to present while another modal is open, so
  // iOS uses a FullWindowOverlay (its own window) — the same approach the
  // app's Dialog uses for exactly this reason.
  if (Platform.OS === "ios") {
    return (
      <FullWindowOverlay>
        <View style={StyleSheet.absoluteFill}>{body}</View>
      </FullWindowOverlay>
    );
  }
  return (
    <Modal
      visible
      transparent={false}
      animationType="slide"
      statusBarTranslucent
      hardwareAccelerated
      onRequestClose={() => {
        /* back is swallowed above — never dismiss a ringing call silently */
      }}
    >
      {body}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BG_DEEP,
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 28,
  },
  header: { alignItems: "center", gap: 6 },
  appLabel: {
    color: ACCENT,
    fontSize: 13,
    letterSpacing: 2,
    textTransform: "uppercase",
  },
  incomingLabel: { color: "#94A3B8", fontSize: 15 },
  callerBlock: { alignItems: "center" },
  avatarArea: {
    width: 190,
    height: 190,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 26,
  },
  halo: {
    position: "absolute",
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: ACCENT,
  },
  avatarRing: {
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 3,
    borderColor: "rgba(251, 191, 36, 0.6)",
    overflow: "hidden",
    backgroundColor: "#141416",
  },
  avatar: { width: "100%", height: "100%" },
  avatarFallback: { alignItems: "center", justifyContent: "center" },
  avatarInitial: { fontSize: 62, color: "#E2E8F0" },
  name: {
    color: "#F8FAFC",
    fontSize: 30,
    textAlign: "center",
    maxWidth: 320,
  },
  subRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 10,
  },
  sub: { color: ACCENT, fontSize: 15 },
  actions: {
    flexDirection: "row",
    justifyContent: "space-between",
    width: "100%",
    maxWidth: 340,
    paddingHorizontal: 18,
  },
  actionCol: { alignItems: "center", gap: 12 },
  actionBtn: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: "center",
    justifyContent: "center",

  },
  declineBtn: { backgroundColor: DANGER_RED },
  acceptBtn: { backgroundColor: SUCCESS_GREEN },
  actionLabel: { color: "#CBD5E1", fontSize: 14 },
});
