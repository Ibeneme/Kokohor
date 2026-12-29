import React, { useCallback, useEffect, useRef } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  BackHandler,
  Platform,
} from "react-native";
import { Image } from "expo-image";
import {
  SafeAreaView,
  useSafeAreaInsets,
} from "react-native-safe-area-context";
import { useLocalSearchParams, useFocusEffect, useRouter } from "expo-router";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  PhoneOff,
  ChevronDown,
  Clock,
  Video,
  VideoOff,
  SwitchCamera,
} from "lucide-react-native";
import { RTCView } from "@livekit/react-native-webrtc";
import { renderableStreamURL } from "@/src/utils/mediaStream";
import { AppText } from "@/src/ui/AppText";
import { useCall } from "@/src/contexts/CallProvider";
import { appAlert } from "@/src/ui/Dialog";
import { useSingleFlight } from "@/src/utils/useSingleFlight";

const COLORS = {
  background: "#09090B",
  surface: "#141416",
  border: "#26262A",
  primary: "#FFC107",
  primaryDark: "#854D0E",
  black: "#111113",
  textDark: "#292524",
  textMuted: "#A1A1AA",
  white: "#FAFAFA",
  danger: "#EF4444",
};

export default function CallScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    connectCall,
    endCall,
    setOnCallScreen,
    callStatus,
    callInfo,
    callDuration,
    isMuted,
    isSpeakerOn,
    toggleMute,
    toggleSpeaker,
    callDebug,
    isVideoCall,
    isCameraOff,
    isFrontCamera,
    localVideoStream,
    remoteVideoStream,
    upgradeToVideo,
    toggleCamera,
    switchCamera,
  } = useCall();

  const {
    roomId,
    callerId,
    receiverId,
    receiverName,
    receiverProfilePicture,
    callerName,
    callerProfilePicture,
    isCaller: isCallerParam,
    initialMode,
    callType: callTypeParam,
  } = useLocalSearchParams<{
    roomId: string;
    callerId: string;
    receiverId: string;
    receiverName?: string;
    receiverProfilePicture?: string;
    callerName?: string;
    callerProfilePicture?: string;
    isCaller?: string;
    initialMode?: string;
    callType?: string;
  }>();

  const activeRoomId = roomId || callInfo?.roomId;
  const activeCallerId = callerId || callInfo?.callerId;
  const activeReceiverId = receiverId || callInfo?.receiverId;

  const isCaller =
    isCallerParam !== undefined
      ? isCallerParam === "true"
      : (callInfo?.isCaller ?? false);

  const isVideoMode = isVideoCall;
  const remoteVideoURL = renderableStreamURL(remoteVideoStream);
  const localVideoURL = renderableStreamURL(localVideoStream);
  const requestedCallType: "audio" | "video" =
    callTypeParam === "video" || initialMode === "video"
      ? "video"
      : (callInfo?.callType ?? "audio");
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const connectedRoomRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    console.log("📊 [CallScreen State Update]", {
      callStatus,
      isVideoMode,
      isMuted,
      isSpeakerOn,
      isCameraOff,
      isFrontCamera,
      callDuration,
      hasLocalStream: !!localVideoStream,
      hasRemoteStream: !!remoteVideoStream,
    });
  }, [
    callStatus,
    isVideoMode,
    isMuted,
    isSpeakerOn,
    isCameraOff,
    isFrontCamera,
    callDuration,
    localVideoStream,
    remoteVideoStream,
  ]);

  useEffect(() => {
    if (callStatus !== "ended" && callStatus !== "idle") return;
    const t = setTimeout(() => {
      if (!mountedRef.current) return;
      console.log("🚪 [CallScreen] Terminal status — closing call screen.");
      try {
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)/home");
      } catch (err) {
        console.warn("⚠️ [CallScreen] close failed:", err);
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [callStatus, router]);

  useFocusEffect(
    useCallback(() => {
      console.log(
        "👁️ [CallScreen] Screen focused -> Setting onCallScreen to true",
      );
      setOnCallScreen(true);
      return () => {
        console.log(
          "👁️ [CallScreen] Screen unfocused -> Setting onCallScreen to false",
        );
        setOnCallScreen(false);
      };
    }, [setOnCallScreen]),
  );

  useEffect(() => {
    console.log("🔗 [CallScreen] connectCall effect triggered with params:", {
      activeRoomId,
      activeCallerId,
      activeReceiverId,
      isCaller,
      requestedCallType,
    });

    if (!activeRoomId || !activeCallerId || !activeReceiverId) {
      console.log(
        "⚠️ [CallScreen] Missing required call IDs, skipping connectCall.",
      );
      return;
    }

    if (connectedRoomRef.current === activeRoomId) {
      console.log("↩️ [CallScreen] Already connected this room, skipping.");
      return;
    }
    connectedRoomRef.current = activeRoomId;

    connectCall({
      roomId: activeRoomId,
      callerId: activeCallerId,
      receiverId: activeReceiverId,
      receiverName: receiverName || callInfo?.receiverName || "User",
      receiverProfilePicture:
        receiverProfilePicture || callInfo?.receiverProfilePicture,
      callerName: callerName || callInfo?.callerName || "Caller",
      callerProfilePicture:
        callerProfilePicture || callInfo?.callerProfilePicture,
      isCaller,
      callType: isCaller
        ? requestedCallType
        : (callInfo?.callType ?? requestedCallType),
    });
  }, [activeRoomId, activeCallerId, activeReceiverId]);

  const handleUpgradeToVideo = useCallback(async () => {
    console.log("📹 [CallScreen] User pressed upgradeToVideo");
    const ok = await upgradeToVideo();
    console.log("📹 [CallScreen] upgradeToVideo result:", ok);
    if (!ok) {
      appAlert(
        "Camera unavailable",
        "Allow camera access for Kokohor in your phone settings to start video.",
      );
    }
  }, [upgradeToVideo]);

  const handleToggleCamera = useCallback(async () => {
    console.log("📷 [CallScreen] User pressed handleToggleCamera");
    const ok = await toggleCamera();
    console.log("📷 [CallScreen] toggleCamera result:", ok);
    if (!ok) {
      appAlert(
        "Camera unavailable",
        "Allow camera access for Kokohor in your phone settings to use video.",
      );
    }
  }, [toggleCamera]);

  useEffect(() => {
    if (callStatus !== "ringing" && callStatus !== "connecting") {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.12,
          duration: 1000,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
      pulseAnim.setValue(1);
    };
  }, [callStatus, pulseAnim]);

  const handleMinimize = useCallback(() => {
    console.log("⬇️ [CallScreen] User minimized call screen");
    router.back();
  }, [router]);

  const endFlight = useSingleFlight(
    useCallback(() => {
      console.log("📞❌ [CallScreen] User pressed endCall");
      endCall();
    }, [endCall]),
  );
  const handleEndCall = endFlight.run;

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        console.log("🔙 [CallScreen] Hardware back button pressed");
        handleMinimize();
        return true;
      });
      return () => sub.remove();
    }, [handleMinimize]),
  );

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? "0" : ""}${mins}:${secs < 10 ? "0" : ""}${secs}`;
  };

  const remoteName = isCaller
    ? receiverName || callInfo?.receiverName || "User"
    : callerName || callInfo?.callerName || "Caller";

  const remotePicture = isCaller
    ? receiverProfilePicture || callInfo?.receiverProfilePicture
    : callerProfilePicture || callInfo?.callerProfilePicture;

  const localName = isCaller
    ? callerName || callInfo?.callerName || "You"
    : receiverName || callInfo?.receiverName || "You";

  return (
    <View className="flex-1 bg-[#09090B]">
      {isVideoMode ? (
        <View className="flex-1 bg-[#09090B]">
          {remoteVideoURL ? (
            <RTCView
              key={remoteVideoURL}
              streamURL={remoteVideoURL}
              style={styles.absoluteBackground}
              // A phone's upright picture would be mostly cut off on a wide screen.
              objectFit={Platform.OS === "web" ? "contain" : "cover"}
              mirror={false}
              zOrder={0}
            />
          ) : remotePicture ? (
            <Image
              source={{ uri: remotePicture }}
              style={styles.absoluteBackground}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.absoluteBackground, styles.fallbackBg]} />
          )}

          <View className="absolute top-22.5 right-5 w-25 h-35 bg-[#141416] rounded-[12px] border border-[#26262A] z-2 overflow-hidden justify-end items-center pb-1.5">
            {localVideoURL && !isCameraOff ? (
              <RTCView
                key={localVideoURL}
                streamURL={localVideoURL}
                style={styles.previewImage}
                objectFit="cover"
                mirror={isFrontCamera}
                zOrder={1}
              />
            ) : (
              <View style={styles.previewFallback} />
            )}
            <AppText className="text-[#FAFAFA] text-[10px] bg-[rgba(0,0,0,0.6)] px-1.5 py-0.5 rounded-[4px] overflow-hidden">
              {localVideoStream
                ? isCameraOff
                  ? "Camera off"
                  : `${localName} (You)`
                : "Camera off"}
            </AppText>
          </View>

          <View
            pointerEvents="none"
            style={remoteVideoURL ? styles.overlayLight : styles.overlay}
          />

          <SafeAreaView className="flex-1 justify-between z-1">
            <View
              className="flex-row items-center justify-between px-5"
              style={{ paddingTop: Math.max(insets.top, 8) }}
            >
              <TouchableOpacity
                onPress={handleMinimize}
                className="w-9 h-9 rounded-[18px] bg-[rgba(255,255,255,0.16)] border border-[rgba(255,255,255,0.2)] justify-center items-center"
                activeOpacity={0.7}
              >
                <ChevronDown size={22} color={COLORS.white} />
              </TouchableOpacity>
              <View className="items-center">
                <View className="flex-row items-center gap-2">
                  <AppText type="bold" className="text-[#FAFAFA] text-[18px] text-center">
                    {remoteName}
                  </AppText>
                  <View className="bg-[rgba(255,193,7,0.16)] border border-[#FFC107] px-[9px] py-[3px] rounded-[9px]">
                    <AppText type="bold" className="text-[10.5px] text-[#FFC107] tracking-[0.5px]">
                      BETA
                    </AppText>
                  </View>
                </View>
                <View className="flex-row items-center self-center gap-1.5 mt-1 px-2.5 py-[3px] rounded-[999px] bg-[rgba(0,0,0,0.5)]">
                  {callStatus === "connected" && (
                    <View className="w-[7px] h-[7px] rounded-[4px] bg-[#22C55E]" />
                  )}
                  <AppText type="medium" className="text-white text-[13px]" style={styles.topTimer}>
                    {callStatus === "connected"
                      ? formatDuration(callDuration)
                      : callStatus === "ringing"
                        ? "Ringing..."
                        : callStatus === "ended"
                          ? "Call Ended"
                          : "Connecting..."}
                  </AppText>
                </View>
                <AppText className="text-[#E4E4E7] text-[11px] mt-1 text-center">
                  Beta calling — occasional call bugs may occur
                </AppText>
              </View>
              <View className="w-9" />
            </View>

            <View
              className="px-5"
              style={{ paddingBottom: Math.max(insets.bottom + 16, 24) }}
            >
              <View className="flex-row items-center justify-around flex-wrap gap-y-4">
                {/* Browsers handle this themselves. */}
                {Platform.OS !== "web" && (
                <TouchableOpacity
                  className="items-center"
                  onPress={() => {
                    console.log(
                      "🔊 [CallScreen] Toggled Speaker, current:",
                      isSpeakerOn,
                    );
                    toggleSpeaker();
                  }}
                  activeOpacity={0.8}
                >
                  <View
                    className={`w-14 h-14 rounded-[28px] justify-center items-center border ${isSpeakerOn ? "bg-[#FFC107] border-[#FFC107]" : "bg-[#141416] border-[#26262A]"}`}
                  >
                    {isSpeakerOn ? (
                      <Volume2 size={24} color={COLORS.white} />
                    ) : (
                      <VolumeX size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">Speaker</AppText>
                </TouchableOpacity>
                )}

                <TouchableOpacity
                  className="items-center"
                  onPress={() => {
                    console.log(
                      "🎤 [CallScreen] Toggled Mute, current:",
                      isMuted,
                    );
                    toggleMute();
                  }}
                  activeOpacity={0.8}
                >
                  <View
                    className={`w-14 h-14 rounded-[28px] justify-center items-center border ${isMuted ? "bg-[#EF4444] border-[#EF4444]" : "bg-[#141416] border-[#26262A]"}`}
                  >
                    {isMuted ? (
                      <MicOff size={24} color={COLORS.white} />
                    ) : (
                      <Mic size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">
                    {isMuted ? "Muted" : "Mute"}
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  className="items-center"
                  onPress={handleToggleCamera}
                  activeOpacity={0.8}
                  disabled={callStatus === "ended"}
                >
                  <View
                    className={`w-14 h-14 rounded-[28px] justify-center items-center border ${isCameraOff ? "bg-[#EF4444] border-[#EF4444]" : "bg-[#141416] border-[#26262A]"}`}
                  >
                    {isCameraOff || !localVideoStream ? (
                      <VideoOff size={24} color={COLORS.white} />
                    ) : (
                      <Video size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">
                    {isCameraOff || !localVideoStream ? "Camera on" : "Camera"}
                  </AppText>
                </TouchableOpacity>

                {/* Browsers handle this themselves. */}
                {Platform.OS !== "web" && (
                <TouchableOpacity
                  className="items-center"
                  onPress={() => {
                    console.log("🔄 [CallScreen] Toggled Switch Camera");
                    switchCamera();
                  }}
                  activeOpacity={0.8}
                  disabled={!localVideoStream}
                >
                  {/* Opacity is always set (never added / removed) and the
                      view is never flattened: toggling it made Fabric
                      re-parent the icon's SvgView and crash on call end. */}
                  <View
                    collapsable={false}
                    className={`w-14 h-14 rounded-[28px] bg-[#141416] justify-center items-center border border-[#26262A] ${localVideoStream ? "opacity-100" : "opacity-40"}`}
                  >
                    <SwitchCamera size={24} color={COLORS.white} />
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">Flip</AppText>
                </TouchableOpacity>
                )}

                <TouchableOpacity
                  className="items-center"
                  onPress={handleEndCall}
                  activeOpacity={0.85}
                >
                  <View className="w-14 h-14 rounded-[28px] bg-[#EF4444] justify-center items-center">
                    <PhoneOff size={28} color={COLORS.white} />
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">End</AppText>
                </TouchableOpacity>
              </View>
            </View>
          </SafeAreaView>
        </View>
      ) : (
        <View className="flex-1 bg-[#09090B]">
          {remotePicture ? (
            <Image
              source={{ uri: remotePicture }}
              style={styles.absoluteBackground}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.absoluteBackground, styles.fallbackBg]} />
          )}

          <View style={styles.overlay} />

          <SafeAreaView className="flex-1 justify-between z-1">
            <View
              className="flex-row items-center justify-between px-5"
              style={{ paddingTop: Math.max(insets.top, 8) }}
            >
              <TouchableOpacity
                onPress={handleMinimize}
                className="w-9 h-9 rounded-[18px] bg-[rgba(255,255,255,0.16)] border border-[rgba(255,255,255,0.2)] justify-center items-center"
                activeOpacity={0.7}
              >
                <ChevronDown size={22} color={COLORS.white} />
              </TouchableOpacity>
              <View className="bg-[rgba(255,193,7,0.16)] border border-[#FFC107] px-[9px] py-[3px] rounded-[9px]">
                <AppText type="bold" className="text-[10.5px] text-[#FFC107] tracking-[0.5px]">
                  BETA CALL
                </AppText>
              </View>
              <View className="w-9" />
            </View>

            <View className="items-center gap-2 px-6">
              <AppText type="bold" className="text-[#FAFAFA] text-[26px] text-center mb-1">
                {remoteName}
              </AppText>
              <AppText className="text-[15px] text-[rgba(250,250,250,0.85)] font-medium">
                {callStatus === "connecting" && "Connecting call..."}
                {callStatus === "ringing" && "Ringing..."}
                {callStatus === "connected" && "Connected"}
                {callStatus === "ended" && "Call Ended"}
              </AppText>
              {!!process.env.EXPO_PUBLIC_CALL_DEBUG && !!callDebug && (
                <AppText className="text-[rgba(250,250,250,0.7)] text-[11px]">{callDebug}</AppText>
              )}
              <View className="flex-row items-center bg-[#141416] py-2 px-4 rounded-[20px] border border-[#26262A] gap-2">
                <Clock size={15} color={COLORS.white} />
                <AppText className="text-[#FAFAFA] text-[14px] font-semibold tracking-[0.5px]">
                  {callStatus === "connected"
                    ? formatDuration(callDuration)
                    : "00:00"}
                </AppText>
              </View>
              <View className="mt-1.5 bg-[rgba(255,193,7,0.14)] border border-[rgba(255,193,7,0.45)] rounded-[14px] px-3.5 py-[9px] max-w-80 gap-0.5">
                <AppText type="bold" className="text-[12px] text-[#FFC107] text-center">
                  Calling is in Beta
                </AppText>
                <AppText className="text-[11.5px] text-[#E4E4E7] text-center leading-[16px]">
                  You may experience occasional call bugs or connection drops
                  while we improve call quality.
                </AppText>
              </View>
            </View>

            <View
              className="px-5"
              style={{ paddingBottom: Math.max(insets.bottom + 16, 24) }}
            >
              <View className="flex-row items-center justify-around flex-wrap gap-y-4">
                {/* Browsers handle this themselves. */}
                {Platform.OS !== "web" && (
                <TouchableOpacity
                  className="items-center"
                  onPress={() => {
                    console.log(
                      "🔊 [CallScreen] Toggled Speaker (Audio mode), current:",
                      isSpeakerOn,
                    );
                    toggleSpeaker();
                  }}
                  activeOpacity={0.8}
                  disabled={callStatus === "ended"}
                >
                  <View
                    className={`w-14 h-14 rounded-[28px] justify-center items-center border ${isSpeakerOn ? "bg-[#FFC107] border-[#FFC107]" : "bg-[#141416] border-[#26262A]"}`}
                  >
                    {isSpeakerOn ? (
                      <Volume2 size={24} color={COLORS.white} />
                    ) : (
                      <VolumeX size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">Speaker</AppText>
                </TouchableOpacity>
                )}

                <TouchableOpacity
                  className="items-center"
                  onPress={() => {
                    console.log(
                      "🎤 [CallScreen] Toggled Mute (Audio mode), current:",
                      isMuted,
                    );
                    toggleMute();
                  }}
                  activeOpacity={0.8}
                  disabled={callStatus === "ended"}
                >
                  <View
                    className={`w-14 h-14 rounded-[28px] justify-center items-center border ${isMuted ? "bg-[#EF4444] border-[#EF4444]" : "bg-[#141416] border-[#26262A]"}`}
                  >
                    {isMuted ? (
                      <MicOff size={24} color={COLORS.white} />
                    ) : (
                      <Mic size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">
                    {isMuted ? "Muted" : "Mute"}
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  className="items-center"
                  onPress={handleUpgradeToVideo}
                  activeOpacity={0.8}
                  disabled={callStatus !== "connected"}
                >
                  <View
                    collapsable={false}
                    className={`w-14 h-14 rounded-[28px] bg-[#141416] justify-center items-center border border-[#26262A] ${callStatus === "connected" ? "opacity-100" : "opacity-40"}`}
                  >
                    <Video size={24} color={COLORS.white} />
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">Video</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  className="items-center"
                  onPress={handleEndCall}
                  activeOpacity={0.85}
                >
                  <View className="w-14 h-14 rounded-[28px] bg-[#EF4444] justify-center items-center">
                    <PhoneOff size={28} color={COLORS.white} />
                  </View>
                  <AppText className="text-[#FAFAFA] text-[12px] mt-1.5">End</AppText>
                </TouchableOpacity>
              </View>
            </View>
          </SafeAreaView>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  absoluteBackground: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  fallbackBg: {
    backgroundColor: "#141416",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9, 9, 11, 0.55)",
    zIndex: 0,
  },
  overlayLight: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(9, 9, 11, 0.2)",
    zIndex: 0,
  },
  topTimer: { fontVariant: ["tabular-nums"] },
  previewImage: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  previewFallback: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: COLORS.surface,
  },
});
