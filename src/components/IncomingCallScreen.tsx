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
        className="flex-1 bg-[#09090B] items-center justify-between px-7"
        style={{ paddingTop: insets.top + 48, paddingBottom: insets.bottom + 44 }}
      >
        <View className="items-center gap-1.5">
          <AppText className="text-[#FBBF24] text-[13px] tracking-[2px] uppercase">Kokohor</AppText>
          <AppText className="text-[#94A3B8] text-[15px]">
            {isVideo ? "Incoming video call" : "Incoming call"}
          </AppText>
        </View>

        <View className="items-center">
          <View className="w-47.5 h-47.5 items-center justify-center mb-6.5">
            <Animated.View
              className="absolute w-37.5 h-37.5 rounded-[75px] bg-[#FBBF24]"
              style={{ opacity: haloOpacity, transform: [{ scale: haloScale }] }}
            />
            <View className="w-37.5 h-37.5 rounded-[75px] border-3 border-[rgba(251,191,36,0.6)] overflow-hidden bg-[#141416]">
              {picture ? (
                <Image
                  source={{ uri: picture }}
                  className="w-full h-full"
                  contentFit="cover"
                />
              ) : (
                <View className="w-full h-full items-center justify-center">
                  <AppText type="bold" className="text-[62px] text-[#E2E8F0]">
                    {initial}
                  </AppText>
                </View>
              )}
            </View>
          </View>

          <AppText type="bold" className="text-[#F8FAFC] text-[30px] text-center max-w-80" numberOfLines={1}>
            {name}
          </AppText>
          <View className="flex-row items-center gap-[7px] mt-2.5">
            {isVideo ? (
              <VideoIcon size={15} color={ACCENT} />
            ) : (
              <Phone size={15} color={ACCENT} />
            )}
            <AppText className="text-[#FBBF24] text-[15px]">Ringing…</AppText>
          </View>
        </View>

        <View className="flex-row justify-between w-full max-w-85 px-4.5">
          <View className="items-center gap-3">
            <TouchableOpacity
              className="w-19 h-19 rounded-[38px] items-center justify-center bg-[#EF4444]"
              onPress={decline.run}
              disabled={actionBusy}
              activeOpacity={0.85}
              accessibilityLabel="Decline call"
            >
              <PhoneOff size={30} color="#FFFFFF" />
            </TouchableOpacity>
            <AppText className="text-[#CBD5E1] text-[14px]">Decline</AppText>
          </View>

          <View className="items-center gap-3">
            <Animated.View style={{ transform: [{ translateY: bobY }] }}>
              <TouchableOpacity
                className="w-19 h-19 rounded-[38px] items-center justify-center bg-[#10B981]"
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
            <AppText className="text-[#CBD5E1] text-[14px]">Accept</AppText>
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
