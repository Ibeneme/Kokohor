import React, { useEffect, useRef, useState } from "react";
import {
  View,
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
const DANGER_RED = "#EF4444";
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
      className="absolute top-0 left-3 right-3 z-999"
      style={{
          paddingTop: Math.max(insets.top + 6, 14),
          transform: [
            { translateY },
            { translateX: pan.x },
            { translateY: pan.y },
          ],
        }}
    >
      <View {...panResponder.panHandlers}>
        <TouchableOpacity
          className={`flex-row items-center bg-[rgba(11,15,25,0.94)] rounded-[30px] py-[13px] border-[1.5px] ${isMinimized ? "px-2.5 border-[rgba(251,191,36,0.4)]" : "px-4 border-[rgba(255,255,255,0.15)]"} ${isMinimized ? "max-w-37.5" : ""}`}
          onPress={handlePress}
          activeOpacity={0.92}
        >
          <View className="w-12 h-12 rounded-[24px] relative justify-center items-center">
            <View
              className={`w-12 h-12 rounded-[24px] border-2 overflow-hidden bg-[rgba(30,41,59,0.75)] ${callStatus === "ringing" ? "border-[#FBBF24]" : "border-[rgba(255,255,255,0.25)]"}`}
            >
              {displayPicture ? (
                <Image
                  source={{ uri: displayPicture }}
                  className="w-full h-full"
                  contentFit="cover"
                />
              ) : (
                <View className="w-full h-full justify-center items-center bg-[rgba(30,41,59,0.75)]">
                  <UserIcon size={20} color="#94A3B8" />
                </View>
              )}
            </View>
            <View
              className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-[7px] border-[2.5px] border-[#09090B] ${callStatus === "ringing" ? "bg-[#FBBF24]" : "bg-[#10B981]"}`}
            />
          </View>

          {isMinimized ? (
            <View className="flex-row items-center gap-2 ml-2.5">
              {!isIncomingRinging && (
                <TouchableOpacity
                  className={`w-8.5 h-8.5 rounded-[17px] justify-center items-center border ${isMuted ? "bg-[rgba(239,68,68,0.2)] border-[rgba(239,68,68,0.5)]" : "bg-[rgba(30,41,59,0.75)] border-[rgba(255,255,255,0.15)]"}`}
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
                className="w-8.5 h-8.5 rounded-[17px] bg-[rgba(30,41,59,0.75)] justify-center items-center border border-[rgba(255,255,255,0.15)]"
                onPress={(e) => {
                  e.stopPropagation();
                  toggleMinimizeState();
                }}
                activeOpacity={0.8}
              >
                <ChevronLeft size={16} color={PRIMARY_ACCENT} />
              </TouchableOpacity>

              <TouchableOpacity
                className="w-8.5 h-8.5 rounded-[17px] bg-[#EF4444] justify-center items-center border border-[#EF4444]"
                onPress={handleEndCallAction}
                activeOpacity={0.8}
              >
                <PhoneOff size={15} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ) : (
            <>
              <View className="flex-1 ml-3.5 mr-2.5 justify-center">
                <AppText type="bold" className="text-[#F8FAFC] text-[16px] tracking-[-0.2px]" numberOfLines={1}>
                  {displayName}
                </AppText>
                <View className="flex-row items-center mt-[3px]">
                  {callStatus === "connected" && (
                    <View className="w-[7px] h-[7px] rounded-[3.5px] bg-[#10B981] mr-1.5" />
                  )}
                  <AppText className="text-[#FBBF24] text-[13px] font-semibold" numberOfLines={1}>
                    {statusLabel}
                  </AppText>
                </View>
              </View>

              <View className="flex-row items-center gap-2">
                {isIncomingRinging ? (
                  <>
                    <TouchableOpacity
                      className="w-11.5 h-11.5 rounded-[23px] bg-[#EF4444] justify-center items-center"
                      onPress={handleEndCallAction}
                      activeOpacity={0.85}
                    >
                      <PhoneOff size={18} color="#FFFFFF" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      className="w-11.5 h-11.5 rounded-[23px] bg-[#10B981] justify-center items-center"
                      onPress={(e) => {
                        e.stopPropagation();
                        console.log("🟢 [CallBanner] Answer call pressed");
                        acceptCall?.();
                        handlePress();
                      }}
                      activeOpacity={0.85}
                    >
                      <Phone size={18} color="#09090B" />
                    </TouchableOpacity>
                  </>
                ) : (
                  <>
                    <TouchableOpacity
                      className={`w-9.5 h-9.5 rounded-[19px] justify-center items-center border ${isMuted ? "bg-[rgba(239,68,68,0.2)] border-[rgba(239,68,68,0.5)]" : "bg-[rgba(30,41,59,0.75)] border-[rgba(255,255,255,0.15)]"}`}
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
                      className="w-9.5 h-9.5 rounded-[19px] bg-[#EF4444] justify-center items-center"
                      onPress={handleEndCallAction}
                      activeOpacity={0.85}
                    >
                      <PhoneOff size={16} color="#FFFFFF" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      className="w-6 h-9.5 justify-center items-center"
                      onPress={(e) => {
                        e.stopPropagation();
                        toggleMinimizeState();
                      }}
                      activeOpacity={0.8}
                    >
                      <ChevronRight size={18} color="rgba(255,255,255,0.5)" />
                    </TouchableOpacity>

                    <View className="flex-row items-center bg-[#FBBF24] px-3 py-[9px] rounded-[18px] gap-[5px] ml-1">
                      <Phone size={13} color="#09090B" />
                      <AppText type="bold" className="text-[#09090B] text-[12px] tracking-[-0.1px]">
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
