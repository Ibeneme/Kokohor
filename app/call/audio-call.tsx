import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  Animated,
  BackHandler,
  Dimensions,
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
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useCall } from "@/src/contexts/CallProvider";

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
    socket,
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
  }>();

  // Determine if this user is the caller using route params or falling back to callInfo
  const activeRoomId = roomId || callInfo?.roomId;
  const activeCallerId = callerId || callInfo?.callerId;
  const activeReceiverId = receiverId || callInfo?.receiverId;

  const isCaller =
    isCallerParam !== undefined
      ? isCallerParam === "true"
      : callInfo?.isCaller ?? false;

  const [isVideoMode, setIsVideoMode] = useState(initialMode === "video");
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useFocusEffect(
    useCallback(() => {
      setOnCallScreen(true);
      return () => setOnCallScreen(false);
    }, [setOnCallScreen])
  );

  useEffect(() => {
    if (!activeRoomId || !activeCallerId || !activeReceiverId) return;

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
    });
  }, [activeRoomId, activeCallerId, activeReceiverId]);

  // Synchronize mode switching through socket events from remote peer
  useEffect(() => {
    if (!socket) return;

    const handleSwitchToVideo = () => setIsVideoMode(true);
    const handleSwitchToAudio = () => setIsVideoMode(false);

    socket.on("peer-switched-to-video", handleSwitchToVideo);
    socket.on("peer-switched-to-audio", handleSwitchToAudio);

    return () => {
      socket.off("peer-switched-to-video", handleSwitchToVideo);
      socket.off("peer-switched-to-audio", handleSwitchToAudio);
    };
  }, [socket]);

  // Pulse animation for ringing/connecting state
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
    router.back();
  }, [router]);

  const handleEndCall = useCallback(() => {
    endCall();
  }, [endCall]);

  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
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

  // Dynamically resolve caller and receiver identities based on role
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
        // ==================== VIDEO CALL MODE UI ====================
        <View style={styles.videoContainer}>
          {remotePicture ? (
            <Image
              source={{ uri: remotePicture }}
              style={styles.absoluteBackground}
              contentFit="cover"
            />
          ) : (
            <View style={[styles.absoluteBackground, styles.fallbackBg]} />
          )}

          {/* Local Camera Preview Thumbnail */}
          <View style={styles.localVideoPreview}>
            {localPicture ? (
              <Image
                source={{ uri: localPicture }}
                style={styles.previewImage}
                contentFit="cover"
              />
            ) : (
              <View style={styles.previewFallback} />
            )}
            <AppText style={styles.previewText}>{localName} (You)</AppText>
          </View>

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
              <View style={styles.headerTitleContainer}>
                <AppText type="bold" style={styles.remoteNameText}>
                  {remoteName}
                </AppText>
                <AppText style={styles.topTimer}>
                  {callStatus === "connected"
                    ? formatDuration(callDuration)
                    : callStatus === "ringing"
                    ? "Ringing..."
                    : callStatus === "ended"
                    ? "Call Ended"
                    : "Connecting..."}
                </AppText>
              </View>
              <View style={{ width: 36 }} />
            </View>

            {/* Controls */}
            <View
              style={[
                styles.controlsContainer,
                { paddingBottom: Math.max(insets.bottom + 16, 24) },
              ]}
            >
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={toggleSpeaker}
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
                  onPress={toggleMute}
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
        // ==================== AUDIO CALL MODE UI ====================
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

            {/* Call Center Info */}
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
              <View style={styles.durationCard}>
                <Clock size={15} color={COLORS.white} />
                <AppText style={styles.durationTimerText}>
                  {callStatus === "connected"
                    ? formatDuration(callDuration)
                    : "00:00"}
                </AppText>
              </View>
            </View>

            {/* Bottom Controls */}
            <View
              style={[
                styles.controlsContainer,
                { paddingBottom: Math.max(insets.bottom + 16, 24) },
              ]}
            >
              <View style={styles.controlsRow}>
                <TouchableOpacity
                  style={styles.controlItem}
                  onPress={toggleSpeaker}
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
                  onPress={toggleMute}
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
  topTimer: {
    color: "rgba(255, 255, 255, 0.8)",
    fontSize: 13,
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
