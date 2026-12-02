import React, { useEffect, useRef, useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  PanResponder,
  Dimensions,
} from "react-native";
import { Image } from "expo-image";
import { useRouter, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Phone,
  PhoneOff,
  User as UserIcon,
  Mic,
  MicOff,
  ChevronRight,
  ChevronLeft,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useCall } from "@/src/contexts/CallProvider";

const PRIMARY_ACCENT = "#FBBF24";
const BG_OBSIDIAN = "rgba(11, 15, 25, 0.94)";
const CARD_SURFACE = "rgba(30, 41, 59, 0.75)";
const BORDER_SUBTLE = "rgba(255, 255, 255, 0.15)";
const DANGER_RED = "#EF4444";
const SUCCESS_GREEN = "#10B981";
const SCREEN_WIDTH = Dimensions.get("window").width;

const MISSED_CALL_TIMEOUT_MS = 60_000;

const formatDuration = (seconds: number) => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
};

export default function CallBanner() {
  const {
    isBannerVisible,
    callStatus,
    callInfo,
    callDuration,
    endCall,
    acceptCall,
    isMuted,
    toggleMute,
  } = useCall();

  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const [isMinimized, setIsMinimized] = useState(false);

  const translateY = useRef(new Animated.Value(-120)).current;
  const pan = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const missedCallTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const isOnCallScreen = pathname?.includes("/call/");

  const isIncomingRinging =
    callStatus === "ringing" && callInfo && !callInfo.isCaller;

  // An incoming ring is owned by the full-screen IncomingCallScreen — the
  // banner would otherwise sit on top of it and make a call look like a
  // dismissible notification. The banner stays for everything else
  // (outgoing ringing, connecting, and an active call you've navigated away
  // from) so you can get back to the call.
  const shouldShow =
    Boolean(callInfo) && !isOnCallScreen && isBannerVisible && !isIncomingRinging;

  useEffect(() => {
    console.log("🎨 [CallBanner] Render state updated:", {
      shouldShow,
      isBannerVisible,
      callStatus,
      isOnCallScreen,
      isMinimized,
      roomId: callInfo?.roomId ?? null,
    });
  }, [
    shouldShow,
    isBannerVisible,
    callStatus,
    isOnCallScreen,
    isMinimized,
    callInfo?.roomId,
  ]);

  useEffect(() => {
    if (callStatus === "ringing") {
      console.log("⏰ [CallBanner] Starting missed-call timeout timer (60s)");
      missedCallTimeoutRef.current = setTimeout(() => {
        console.log(
          "📵 [CallBanner] Ring timeout — ending call as missed call"
        );
        endCall();
      }, MISSED_CALL_TIMEOUT_MS);
    }

    return () => {
      if (missedCallTimeoutRef.current) {
        console.log("⏱️ [CallBanner] Clearing missed-call timer");
        clearTimeout(missedCallTimeoutRef.current);
        missedCallTimeoutRef.current = null;
      }
    };
  }, [callStatus, endCall]);

  useEffect(() => {
    console.log(
      `🎬 [CallBanner] Animating banner slide ${shouldShow ? "IN" : "OUT"}`
    );
    Animated.spring(translateY, {
      toValue: shouldShow ? 0 : -120,
      useNativeDriver: false,
      speed: 18,
      bounciness: 5,
    }).start();
  }, [shouldShow, translateY]);

  const toggleMinimizeState = () => {
    const next = !isMinimized;
    console.log(
      `↔️ [CallBanner] Toggle minimize state: ${isMinimized} -> ${next}`
    );
    setIsMinimized(next);
    Animated.spring(pan, {
      toValue: {
        x: next ? SCREEN_WIDTH - 150 : 0,
        y: (pan.y as any)._value,
      },
      useNativeDriver: false,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) =>
        Math.abs(g.dx) > 5 || Math.abs(g.dy) > 5,
      onPanResponderGrant: () => {
        console.log("🖐️ [CallBanner] Gesture drag started");
        pan.setOffset({
          x: (pan.x as any)._value,
          y: (pan.y as any)._value,
        });
        pan.setValue({ x: 0, y: 0 });
      },
      onPanResponderMove: Animated.event([null, { dx: pan.x, dy: pan.y }], {
        useNativeDriver: false,
      }),
      onPanResponderRelease: (_, g) => {
        console.log(
          `🖐️ [CallBanner] Gesture drag released (dx: ${g.dx}, vx: ${g.vx})`
        );
        pan.flattenOffset();
        if (g.dx > 40 || g.vx > 0.4) {
          console.log("➡️ [CallBanner] Dragged right: Minimitizing banner");
          setIsMinimized(true);
          Animated.spring(pan, {
            toValue: { x: SCREEN_WIDTH - 150, y: (pan.y as any)._value },
            useNativeDriver: false,
          }).start();
        } else if (g.dx < -40 || g.vx < -0.4) {
          console.log("⬅️ [CallBanner] Dragged left: Expanding banner");
          setIsMinimized(false);
          Animated.spring(pan, {
            toValue: { x: 0, y: (pan.y as any)._value },
            useNativeDriver: false,
          }).start();
        }
      },
    })
  ).current;

  if (!callInfo || isOnCallScreen || isIncomingRinging) return null;

  const displayName = callInfo.isCaller
    ? callInfo.receiverName
    : callInfo.callerName ?? callInfo.receiverName ?? "Unknown";

  const displayPicture = callInfo.isCaller
    ? callInfo.receiverProfilePicture
    : callInfo.callerProfilePicture ?? callInfo.receiverProfilePicture;

  const handlePress = () => {
    if (isMinimized) {
      console.log("👆 [CallBanner] Banner pressed while minimized — expanding");
      toggleMinimizeState();
      return;
    }
    console.log("📱 [CallBanner] Navigating to /call/audio-call", {
      roomId: callInfo.roomId,
      callerId: callInfo.callerId,
      receiverId: callInfo.receiverId,
    });
    router.push({
      pathname: "/call/audio-call" as any,
      params: {
        roomId: callInfo.roomId,
        callerId: callInfo.callerId,
        receiverId: callInfo.receiverId,
        receiverName: callInfo.receiverName,
        receiverProfilePicture: callInfo.receiverProfilePicture ?? "",
        isCaller: String(callInfo.isCaller),
        callType: callInfo.callType ?? "audio",
      },
    });
  };

  const handleEndCallAction = (e: any) => {
    e?.stopPropagation?.();
    console.log("🔴 [CallBanner] End call pressed directly from banner");
    endCall();
  };

  const handleMuteAction = (e: any) => {
    e?.stopPropagation?.();
    console.log("🎙️ [CallBanner] Mute pressed directly from banner");
    toggleMute();
  };

  const statusLabel =
    callStatus === "ringing"
      ? isIncomingRinging
        ? "Incoming call…"
        : "Ringing…"
      : callStatus === "connecting"
      ? "Connecting…"
      : callStatus === "connected"
      ? formatDuration(callDuration)
      : "Call";

  return (
    <Animated.View
      pointerEvents={shouldShow ? "auto" : "none"}
      style={[
        styles.wrapper,
        {
          paddingTop: Math.max(insets.top + 6, 14),
          transform: [
            { translateY },
            { translateX: pan.x },
            { translateY: pan.y },
          ],
        },
      ]}
    >
      <View {...panResponder.panHandlers}>
        <TouchableOpacity
          style={[styles.banner, isMinimized && styles.minimizedBanner]}
          onPress={handlePress}
          activeOpacity={0.92}
        >
          <View style={styles.avatarWrap}>
            <View
              style={[
                styles.avatarBorderRing,
                callStatus === "ringing" && styles.avatarRingRinging,
              ]}
            >
              {displayPicture ? (
                <Image
                  source={{ uri: displayPicture }}
                  style={styles.avatar}
                  contentFit="cover"
                />
              ) : (
                <View style={styles.avatarFallback}>
                  <UserIcon size={20} color="#94A3B8" />
                </View>
              )}
            </View>
            <View
              style={[
                styles.liveDot,
                callStatus === "ringing" && styles.liveDotRinging,
              ]}
            />
          </View>

          {isMinimized ? (
            <View style={styles.minimizedActions}>
              {!isIncomingRinging && (
                <TouchableOpacity
                  style={[
                    styles.miniActionButton,
                    isMuted && styles.miniMutedBtn,
                  ]}
                  onPress={handleMuteAction}
                  activeOpacity={0.8}
                >
                  {isMuted ? (
                    <MicOff size={15} color={DANGER_RED} />
                  ) : (
                    <Mic size={15} color="#FFFFFF" />
                  )}
                </TouchableOpacity>
              )}

              <TouchableOpacity
                style={styles.miniActionButton}
                onPress={(e) => {
                  e.stopPropagation();
                  toggleMinimizeState();
                }}
                activeOpacity={0.8}
              >
                <ChevronLeft size={16} color={PRIMARY_ACCENT} />
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.miniActionButton, styles.miniEndBtn]}
                onPress={handleEndCallAction}
                activeOpacity={0.8}
              >
                <PhoneOff size={15} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View style={styles.textBlock}>
                <AppText type="bold" style={styles.name} numberOfLines={1}>
                  {displayName}
                </AppText>
                <View style={styles.statusRow}>
                  {callStatus === "connected" && (
                    <View style={styles.connectedPulseDot} />
                  )}
                  <AppText style={styles.status} numberOfLines={1}>
                    {statusLabel}
                  </AppText>
                </View>
              </View>

              <View style={styles.actionsContainer}>
                {isIncomingRinging ? (
                  <>
                    <TouchableOpacity
                      style={styles.declineBtn}
                      onPress={handleEndCallAction}
                      activeOpacity={0.85}
                    >
                      <PhoneOff size={18} color="#FFFFFF" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.answerBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        console.log("🟢 [CallBanner] Answer call pressed");
                        acceptCall?.();
                        handlePress();
                      }}
                      activeOpacity={0.85}
                    >
                      <Phone size={18} color="#0B0F19" />
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <TouchableOpacity
                      style={[styles.actionBtn, isMuted && styles.mutedBtn]}
                      onPress={handleMuteAction}
                      activeOpacity={0.8}
                    >
                      {isMuted ? (
                        <MicOff size={16} color={DANGER_RED} />
                      ) : (
                        <Mic size={16} color="#F1F5F9" />
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.endCallBtn}
                      onPress={handleEndCallAction}
                      activeOpacity={0.85}
                    >
                      <PhoneOff size={16} color="#FFFFFF" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.minimizeToggleBtn}
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleMinimizeState();
                      }}
                      activeOpacity={0.8}
                    >
                      <ChevronRight size={18} color="rgba(255,255,255,0.5)" />
                    </TouchableOpacity>

                    <View style={styles.returnPill}>
                      <Phone size={13} color="#0B0F19" />
                      <AppText type="bold" style={styles.returnText}>
                        Return
                      </AppText>
                    </View>
                  </>
                )}
              </View>
            </>
          )}
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    top: 0,
    left: 12,
    right: 12,
    zIndex: 999,
  },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BG_OBSIDIAN,
    borderRadius: 30,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderWidth: 1.5,
    borderColor: BORDER_SUBTLE,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.5,
    shadowRadius: 22,
    elevation: 18,
  },
  minimizedBanner: {
    maxWidth: 150,
    paddingHorizontal: 10,
    borderColor: "rgba(251, 191, 36, 0.4)",
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    position: "relative",
    justifyContent: "center",
    alignItems: "center",
  },
  avatarBorderRing: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: "rgba(255,255,255,0.25)",
    overflow: "hidden",
    backgroundColor: CARD_SURFACE,
  },
  avatarRingRinging: {
    borderColor: PRIMARY_ACCENT,
  },
  avatar: {
    width: "100%",
    height: "100%",
  },
  avatarFallback: {
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: CARD_SURFACE,
  },
  liveDot: {
    position: "absolute",
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: SUCCESS_GREEN,
    borderWidth: 2.5,
    borderColor: "#0B0F19",
  },
  liveDotRinging: {
    backgroundColor: PRIMARY_ACCENT,
  },
  textBlock: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
    justifyContent: "center",
  },
  name: {
    color: "#F8FAFC",
    fontSize: 16,
    letterSpacing: -0.2,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 3,
  },
  connectedPulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: SUCCESS_GREEN,
    marginRight: 6,
  },
  status: {
    color: PRIMARY_ACCENT,
    fontSize: 13,
    fontWeight: "600",
  },
  actionsContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  actionBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: CARD_SURFACE,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
  },
  mutedBtn: {
    backgroundColor: "rgba(239, 68, 68, 0.2)",
    borderColor: "rgba(239, 68, 68, 0.5)",
  },
  endCallBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: DANGER_RED,
    justifyContent: "center",
    alignItems: "center",
  },
  answerBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: SUCCESS_GREEN,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: SUCCESS_GREEN,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 6,
  },
  declineBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: DANGER_RED,
    justifyContent: "center",
    alignItems: "center",
  },
  minimizeToggleBtn: {
    width: 24,
    height: 38,
    justifyContent: "center",
    alignItems: "center",
  },
  minimizedActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginLeft: 10,
  },
  miniActionButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: CARD_SURFACE,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: BORDER_SUBTLE,
  },
  miniMutedBtn: {
    backgroundColor: "rgba(239, 68, 68, 0.2)",
    borderColor: "rgba(239, 68, 68, 0.5)",
  },
  miniEndBtn: {
    backgroundColor: DANGER_RED,
    borderColor: DANGER_RED,
  },
  returnPill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: PRIMARY_ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 18,
    gap: 5,
    marginLeft: 4,
  },
  returnText: {
    color: "#0B0F19",
    fontSize: 12,
    letterSpacing: -0.1,
  },
});
