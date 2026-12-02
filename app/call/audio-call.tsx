import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  BackHandler,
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

const COLORS = {
  background: "#F5E6CC",
  surface: "rgba(255, 255, 255, 0.85)",
  primary: "#EAB308",
  primaryDark: "#854D0E",
  black: "#1E1B18",
  textDark: "#292524",
  textMuted: "#78716C",
  white: "#FFFFFF",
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
      : callInfo?.isCaller ?? false;

  const isVideoMode = isVideoCall;
  // Only render <RTCView> for a stream with a live video track; the front
  // camera preview is mirrored (selfie view), the remote video never is.
  const remoteVideoURL = renderableStreamURL(remoteVideoStream);
  const localVideoURL = renderableStreamURL(localVideoStream);
  const requestedCallType: "audio" | "video" =
    callTypeParam === "video" || initialMode === "video"
      ? "video"
      : callInfo?.callType ?? "audio";
  const pulseAnim = useRef(new Animated.Value(1)).current;

  // 🔍 Console log state changes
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

  useFocusEffect(
    useCallback(() => {
      console.log(
        "👁️ [CallScreen] Screen focused -> Setting onCallScreen to true"
      );
      setOnCallScreen(true);
      return () => {
        console.log(
          "👁️ [CallScreen] Screen unfocused -> Setting onCallScreen to false"
        );
        setOnCallScreen(false);
      };
    }, [setOnCallScreen])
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
        "⚠️ [CallScreen] Missing required call IDs, skipping connectCall."
      );
      return;
    }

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
        : callInfo?.callType ?? requestedCallType,
    });
  }, [activeRoomId, activeCallerId, activeReceiverId]);

  const handleUpgradeToVideo = useCallback(async () => {
    console.log("📹 [CallScreen] User pressed upgradeToVideo");
    const ok = await upgradeToVideo();
    console.log("📹 [CallScreen] upgradeToVideo result:", ok);
    if (!ok) {
      appAlert(
        "Camera unavailable",
        "Allow camera access for Kokohor in your phone settings to start video."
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
        "Allow camera access for Kokohor in your phone settings to use video."
      );
    }
  }, [toggleCamera]);

  useEffect(() => {
    if (callStatus === "ringing" || callStatus === "connecting") {
      Animated.loop(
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
        ])
      ).start();
    } else {
      pulseAnim.setValue(1);
    }
  }, [callStatus, pulseAnim]);

  const handleMinimize = useCallback(() => {
    console.log("⬇️ [CallScreen] User minimized call screen");
    router.back();
  }, [router]);

  const handleEndCall = useCallback(() => {
    console.log("📞❌ [CallScreen] User pressed endCall");
    endCall();
  }, [endCall]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        console.log("🔙 [CallScreen] Hardware back button pressed");
        handleMinimize();
        return true;
      });
      return () => sub.remove();
    }, [handleMinimize])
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

  const localPicture = isCaller
    ? callerProfilePicture || callInfo?.callerProfilePicture
    : receiverProfilePicture || callInfo?.receiverProfilePicture;

  return (
    <View style={styles.container}>
      {isVideoMode ? (
        <View style={styles.videoContainer}>
          {remoteVideoURL ? (
            <RTCView
              key={remoteVideoURL}
              streamURL={remoteVideoURL}
              style={styles.absoluteBackground}
              objectFit="cover"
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

          <View style={styles.localVideoPreview}>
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
            <AppText style={styles.previewText}>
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

          <SafeAreaView style={styles.safeArea}>
            <View
              style={[styles.header, { paddingTop: Math.max(insets.top, 8) }]}
            >
              <TouchableOpacity
                onPress={handleMinimize}
                style={styles.headerIconBtn}
                activeOpacity={0.7}
              >
                <ChevronDown size={22} color={COLORS.white} />
              </TouchableOpacity>
              <View style={styles.headerTitleContainer}>
                <AppText type="bold" style={styles.remoteNameText}>
                  {remoteName}
                </AppText>
                <View style={styles.topTimerPill}>
                  {callStatus === "connected" && <View style={styles.liveDot} />}
                  <AppText type="medium" style={styles.topTimer}>
                    {callStatus === "connected"
                      ? formatDuration(callDuration)
                      : callStatus === "ringing"
                      ? "Ringing..."
                      : callStatus === "ended"
                      ? "Call Ended"
                      : "Connecting..."}
                  </AppText>
                </View>
              </View>
              <View style={{ width: 36 }} />
            </View>

            <View
              style={[
                styles.controlsContainer,
                { paddingBottom: Math.max(insets.bottom + 16, 24) },
              ]}
            >
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={() => {
                    console.log(
                      "🔊 [CallScreen] Toggled Speaker, current:",
                      isSpeakerOn
                    );
                    toggleSpeaker();
                  }}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.controlCircle,
                      isSpeakerOn && styles.controlCircleActive,
                    ]}
                  >
                    {isSpeakerOn ? (
                      <Volume2 size={24} color={COLORS.white} />
                    ) : (
                      <VolumeX size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText style={styles.btnLabel}>Speaker</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={() => {
                    console.log(
                      "🎤 [CallScreen] Toggled Mute, current:",
                      isMuted
                    );
                    toggleMute();
                  }}
                  activeOpacity={0.8}
                >
                  <View
                    style={[
                      styles.controlCircle,
                      isMuted && styles.controlCircleActiveRed,
                    ]}
                  >
                    {isMuted ? (
                      <MicOff size={24} color={COLORS.white} />
                    ) : (
                      <Mic size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText style={styles.btnLabel}>
                    {isMuted ? "Muted" : "Mute"}
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={handleToggleCamera}
                  activeOpacity={0.8}
                  disabled={callStatus === "ended"}
                >
                  <View
                    style={[
                      styles.controlCircle,
                      isCameraOff && styles.controlCircleActiveRed,
                    ]}
                  >
                    {isCameraOff || !localVideoStream ? (
                      <VideoOff size={24} color={COLORS.white} />
                    ) : (
                      <Video size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText style={styles.btnLabel}>
                    {isCameraOff || !localVideoStream ? "Camera on" : "Camera"}
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={() => {
                    console.log("🔄 [CallScreen] Toggled Switch Camera");
                    switchCamera();
                  }}
                  activeOpacity={0.8}
                  disabled={!localVideoStream}
                >
                  <View
                    style={[
                      styles.controlCircle,
                      !localVideoStream && { opacity: 0.4 },
                    ]}
                  >
                    <SwitchCamera size={24} color={COLORS.white} />
                  </View>
                  <AppText style={styles.btnLabel}>Flip</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={handleEndCall}
                  activeOpacity={0.85}
                >
                  <View style={styles.endCallCircle}>
                    <PhoneOff size={28} color={COLORS.white} />
                  </View>
                  <AppText style={styles.btnLabel}>End</AppText>
                </TouchableOpacity>
              </View>
            </View>
          </SafeAreaView>
        </View>
      ) : (
        <View style={styles.audioContainer}>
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

          <SafeAreaView style={styles.safeArea}>
            <View
              style={[styles.header, { paddingTop: Math.max(insets.top, 8) }]}
            >
              <TouchableOpacity
                onPress={handleMinimize}
                style={styles.headerIconBtn}
                activeOpacity={0.7}
              >
                <ChevronDown size={22} color={COLORS.white} />
              </TouchableOpacity>
              <View style={{ width: 36 }} />
            </View>

            <View style={styles.statusSection}>
              <AppText type="bold" style={styles.remoteNameTextAudio}>
                {remoteName}
              </AppText>
              <AppText style={styles.statusText}>
                {callStatus === "connecting" && "Connecting call..."}
                {callStatus === "ringing" && "Ringing..."}
                {callStatus === "connected" && "Connected"}
                {callStatus === "ended" && "Call Ended"}
              </AppText>
              {!!process.env.EXPO_PUBLIC_CALL_DEBUG && !!callDebug && (
                <AppText style={styles.debugText}>{callDebug}</AppText>
              )}
              <View style={styles.durationCard}>
                <Clock size={15} color={COLORS.white} />
                <AppText style={styles.durationTimerText}>
                  {callStatus === "connected"
                    ? formatDuration(callDuration)
                    : "00:00"}
                </AppText>
              </View>
            </View>

            <View
              style={[
                styles.controlsContainer,
                { paddingBottom: Math.max(insets.bottom + 16, 24) },
              ]}
            >
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={() => {
                    console.log(
                      "🔊 [CallScreen] Toggled Speaker (Audio mode), current:",
                      isSpeakerOn
                    );
                    toggleSpeaker();
                  }}
                  activeOpacity={0.8}
                  disabled={callStatus === "ended"}
                >
                  <View
                    style={[
                      styles.controlCircle,
                      isSpeakerOn && styles.controlCircleActive,
                    ]}
                  >
                    {isSpeakerOn ? (
                      <Volume2 size={24} color={COLORS.white} />
                    ) : (
                      <VolumeX size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText style={styles.btnLabel}>Speaker</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={() => {
                    console.log(
                      "🎤 [CallScreen] Toggled Mute (Audio mode), current:",
                      isMuted
                    );
                    toggleMute();
                  }}
                  activeOpacity={0.8}
                  disabled={callStatus === "ended"}
                >
                  <View
                    style={[
                      styles.controlCircle,
                      isMuted && styles.controlCircleActiveRed,
                    ]}
                  >
                    {isMuted ? (
                      <MicOff size={24} color={COLORS.white} />
                    ) : (
                      <Mic size={24} color={COLORS.white} />
                    )}
                  </View>
                  <AppText style={styles.btnLabel}>
                    {isMuted ? "Muted" : "Mute"}
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={handleUpgradeToVideo}
                  activeOpacity={0.8}
                  disabled={callStatus !== "connected"}
                >
                  <View
                    style={[
                      styles.controlCircle,
                      callStatus !== "connected" && { opacity: 0.4 },
                    ]}
                  >
                    <Video size={24} color={COLORS.white} />
                  </View>
                  <AppText style={styles.btnLabel}>Video</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={handleEndCall}
                  activeOpacity={0.85}
                >
                  <View style={styles.endCallCircle}>
                    <PhoneOff size={28} color={COLORS.white} />
                  </View>
                  <AppText style={styles.btnLabel}>End</AppText>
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
  container: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  audioContainer: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  videoContainer: {
    flex: 1,
    backgroundColor: COLORS.black,
  },
  absoluteBackground: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  fallbackBg: {
    backgroundColor: "#332922",
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
    zIndex: 0,
  },
  overlayLight: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0, 0, 0, 0.15)",
    zIndex: 0,
  },
  safeArea: {
    flex: 1,
    justifyContent: "space-between",
    zIndex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
  },
  headerTitleContainer: {
    alignItems: "center",
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255, 255, 255, 0.2)",
    justifyContent: "center",
    alignItems: "center",
  },
  remoteNameText: {
    color: COLORS.white,
    fontSize: 18,
    textAlign: "center",
  },
  remoteNameTextAudio: {
    color: COLORS.white,
    fontSize: 26,
    textAlign: "center",
    marginBottom: 4,
  },
  topTimerPill: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: 6,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: "rgba(0, 0, 0, 0.45)",
  },
  liveDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: "#22C55E",
  },
  topTimer: {
    color: "#FFFFFF",
    fontSize: 13,
    fontVariant: ["tabular-nums"],
  },
  statusSection: {
    alignItems: "center",
    gap: 8,
  },
  statusText: {
    fontSize: 15,
    color: "rgba(255, 255, 255, 0.85)",
    fontWeight: "500",
  },
  debugText: {
    color: "rgba(255,255,255,0.7)",
    fontSize: 11,
  },
  durationCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(60, 50, 40, 0.65)",
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.2)",
    gap: 8,
  },
  durationTimerText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  controlsContainer: {
    paddingHorizontal: 20,
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-around",
    flexWrap: "wrap",
    rowGap: 16,
  },
  controlItem: {
    alignItems: "center",
  },
  controlCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: "rgba(255, 255, 255, 0.22)",
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.25)",
  },
  controlCircleActive: {
    backgroundColor: "rgba(234, 179, 8, 0.85)",
  },
  controlCircleActiveRed: {
    backgroundColor: "rgba(239, 68, 68, 0.85)",
  },
  endCallCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: COLORS.danger,
    justifyContent: "center",
    alignItems: "center",
  },
  btnLabel: {
    color: COLORS.white,
    fontSize: 12,
    marginTop: 6,
  },
  localVideoPreview: {
    position: "absolute",
    top: 90,
    right: 20,
    width: 100,
    height: 140,
    backgroundColor: "rgba(30, 27, 24, 0.9)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.25)",
    zIndex: 2,
    overflow: "hidden",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingBottom: 6,
  },
  previewImage: {
    ...StyleSheet.absoluteFillObject,
    width: "100%",
    height: "100%",
  },
  previewFallback: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "#332922",
  },
  previewText: {
    color: COLORS.white,
    fontSize: 10,
    backgroundColor: "rgba(0,0,0,0.6)",
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    overflow: "hidden",
  },
});
