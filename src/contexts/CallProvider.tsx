import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, PermissionsAndroid, Platform } from "react-native";
import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
  MediaStream,
} from "@livekit/react-native-webrtc";
import InCallManager from "react-native-incall-manager";
import { Socket } from "socket.io-client";
import { router } from "expo-router";
import notifee, { EventType, Event } from "@notifee/react-native";
import { useSocket } from "@/src/contexts/SocketProvider";
import {
  IncomingCallPayload,
  showIncomingCallNotification,
  cancelCallNotification,
  isStaleCall,
} from "@/src/services/callNotifications";
import { consumePendingAccept } from "@/src/services/Callbackground";

// Safe wrapper for InCallManager to prevent native runtime crashes if unlinked
const safeInCallManager = {
  start: (config?: any) => {
    try {
      if (InCallManager && typeof InCallManager.start === "function") {
        InCallManager.start(config);
      } else if (
        InCallManager &&
        (InCallManager as any).default &&
        typeof (InCallManager as any).default.start === "function"
      ) {
        (InCallManager as any).default.start(config);
      }
    } catch (e) {
      console.warn("InCallManager.start error:", e);
    }
  },
  stop: () => {
    try {
      if (InCallManager && typeof InCallManager.stop === "function") {
        InCallManager.stop();
      } else if (
        InCallManager &&
        (InCallManager as any).default &&
        typeof (InCallManager as any).default.stop === "function"
      ) {
        (InCallManager as any).default.stop();
      }
    } catch (e) {
      console.warn("InCallManager.stop error:", e);
    }
  },
  setForceSpeakerphone: (flag: boolean) => {
    try {
      if (
        InCallManager &&
        typeof InCallManager.setForceSpeakerphone === "function"
      ) {
        InCallManager.setForceSpeakerphone(flag);
      } else if (
        InCallManager &&
        (InCallManager as any).default &&
        typeof (InCallManager as any).default.setForceSpeakerphone ===
          "function"
      ) {
        (InCallManager as any).default.setForceSpeakerphone(flag);
      }
    } catch (e) {
      console.warn("InCallManager.setForceSpeakerphone error:", e);
    }
  },
};

export type CallStatus =
  | "idle"
  | "connecting"
  | "ringing"
  | "connected"
  | "ended";

export interface CallInfo {
  roomId: string;
  callerId: string;
  receiverId: string;
  receiverName: string;
  receiverProfilePicture?: string;
  callerName?: string;
  callerProfilePicture?: string;
  isCaller: boolean;
}

interface CallContextValue {
  socket: Socket | null;
  callStatus: CallStatus;
  callInfo: CallInfo | null;
  callDuration: number;
  isOnCallScreen: boolean;
  isBannerVisible: boolean;
  isMuted: boolean;
  isSpeakerOn: boolean;
  isAppInFocus: boolean; // Track focus
  acceptCall: () => void;
  acceptAndOpenCall: () => void;
  connectCall: (info: CallInfo) => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  setOnCallScreen: (onScreen: boolean) => void;
  handleIncomingCall: (payload: IncomingCallPayload) => void;
  handleRemoteEnded: (roomId?: string) => void;
}

const TURN_HOST = process.env.EXPO_PUBLIC_TURN_HOST;
if (!TURN_HOST) {
  console.warn(
    "⚠️ [CallProvider] No TURN server configured. Calls will often have no audio on mobile data."
  );
}
const RTC_CONFIG = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    ...(TURN_HOST
      ? [
          {
            urls: [
              `turn:${TURN_HOST}:3478?transport=udp`,
              `turn:${TURN_HOST}:3478?transport=tcp`,
              `turns:${TURN_HOST}:443?transport=tcp`,
            ],
            username: process.env.EXPO_PUBLIC_TURN_USER,
            credential: process.env.EXPO_PUBLIC_TURN_PASS,
          },
        ]
      : []),
  ],
};

const RING_TIMEOUT_MS = 45_000;
const DISCONNECT_GRACE_MS = 8_000;

const CallContext = createContext<CallContextValue | undefined>(undefined);

export const CallProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { socket } = useSocket();
  const socketRef = useRef<Socket | null>(socket);

  const [callStatus, setCallStatusState] = useState<CallStatus>("idle");
  const [callInfo, setCallInfo] = useState<CallInfo | null>(null);
  const [callDuration, setCallDuration] = useState(0);
  const [isOnCallScreen, setIsOnCallScreen] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(false);
  const [isAppInFocus, setIsAppInFocus] = useState(
    AppState.currentState === "active"
  );

  const pc = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const callStatusRef = useRef<CallStatus>("idle");
  const callInfoRef = useRef<CallInfo | null>(null);
  const activeRoomIdRef = useRef<string | null>(null);
  const connectingRoomRef = useRef<string | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const offerSentRef = useRef(false);
  const pendingConnectRef = useRef<CallInfo | null>(null);
  const shownCallsRef = useRef<Set<string>>(new Set());
  const endedRoomsRef = useRef<Set<string>>(new Set());
  const disconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isOnCallScreenRef = useRef(false);
  const isMutedRef = useRef(false);
  const isSpeakerOnRef = useRef(false);
  const isAppInFocusRef = useRef(AppState.currentState === "active");

  const endCallRef = useRef<() => void>(() => {});
  const connectCallRef = useRef<(i: CallInfo) => void>(() => {});
  const acceptAndOpenRef = useRef<() => void>(() => {});

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  // Track app focus state globally using AppState
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      const inFocus = nextAppState === "active";
      isAppInFocusRef.current = inFocus;
      setIsAppInFocus(inFocus);
      console.log(`📱 [CallProvider] App focus changed: active = ${inFocus}`);
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const setStatus = useCallback((s: CallStatus) => {
    callStatusRef.current = s;
    setCallStatusState(s);
  }, []);

  const applyCallInfo = useCallback((info: CallInfo | null) => {
    callInfoRef.current = info;
    setCallInfo(info);
  }, []);

  const leaveCallScreen = useCallback(() => {
    if (isOnCallScreenRef.current) {
      isOnCallScreenRef.current = false;
      if (router.canGoBack()) router.back();
    }
  }, []);

  const markEnded = useCallback((roomId?: string | null) => {
    if (!roomId) return;
    endedRoomsRef.current.add(roomId);
    shownCallsRef.current.delete(roomId);
    cancelCallNotification(roomId);
    setTimeout(() => endedRoomsRef.current.delete(roomId), 120_000);
  }, []);

  const cleanupConnection = useCallback(() => {
    if (disconnectTimerRef.current) {
      clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    if (pc.current) {
      try {
        pc.current.close();
      } catch {}
      pc.current = null;
    }
    safeInCallManager.stop();
    connectingRoomRef.current = null;
    activeRoomIdRef.current = null;
    pendingIceRef.current = [];
    offerSentRef.current = false;
    pendingConnectRef.current = null;
  }, []);

  const finishCall = useCallback(
    (roomId?: string | null) => {
      const rid =
        roomId || activeRoomIdRef.current || callInfoRef.current?.roomId;
      markEnded(rid);
      setStatus("ended");
      cleanupConnection();
      isMutedRef.current = false;
      isSpeakerOnRef.current = false;
      setIsMuted(false);
      setIsSpeakerOn(false);

      setTimeout(() => {
        if (callStatusRef.current === "ended") {
          setStatus("idle");
          applyCallInfo(null);
          setCallDuration(0);
        }
      }, 1200);
    },
    [markEnded, setStatus, cleanupConnection, applyCallInfo]
  );

  const endCall = useCallback(() => {
    const st = callStatusRef.current;
    if (st === "idle" || st === "ended") return;

    const info = callInfoRef.current;
    const s = socketRef.current;
    if (s && info) {
      s.emit("kookohor-end-call", {
        roomId: info.roomId,
        callerId: info.callerId,
        receiverId: info.receiverId,
      });
    }
    finishCall(info?.roomId);
    leaveCallScreen();
  }, [finishCall, leaveCallScreen]);

  useEffect(() => {
    endCallRef.current = endCall;
  }, [endCall]);

  const handleRemoteEnded = useCallback(
    (roomId?: string) => {
      const current = callInfoRef.current?.roomId || activeRoomIdRef.current;

      if (roomId && current && roomId !== current) {
        markEnded(roomId);
        return;
      }

      const st = callStatusRef.current;
      if (st === "idle" || st === "ended") {
        markEnded(roomId || current);
        leaveCallScreen();
        return;
      }

      finishCall(roomId || current);
      leaveCallScreen();
    },
    [finishCall, markEnded, leaveCallScreen]
  );

  const connectCall = useCallback(
    async (info: CallInfo) => {
      if (endedRoomsRef.current.has(info.roomId)) return;

      const activeSocket = socketRef.current;
      if (!activeSocket) {
        pendingConnectRef.current = info;
        applyCallInfo(info);
        return;
      }

      if (connectingRoomRef.current === info.roomId) {
        applyCallInfo(info);
        return;
      }
      if (connectingRoomRef.current) cleanupConnection();

      connectingRoomRef.current = info.roomId;
      activeRoomIdRef.current = info.roomId;
      pendingIceRef.current = [];
      offerSentRef.current = false;

      applyCallInfo(info);
      setStatus(info.isCaller ? "ringing" : "connecting");
      setCallDuration(0);
      shownCallsRef.current.add(info.roomId);
      cancelCallNotification(info.roomId);

      const stillCurrent = () => connectingRoomRef.current === info.roomId;

      try {
        if (Platform.OS === "android") {
          const res = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.RECORD_AUDIO
          );
          if (res !== PermissionsAndroid.RESULTS.GRANTED) {
            throw new Error("Microphone permission denied");
          }
        }
        if (!stillCurrent()) return;

        safeInCallManager.start({ media: "audio" });
        safeInCallManager.setForceSpeakerphone(false);

        const connection = new RTCPeerConnection(RTC_CONFIG);
        pc.current = connection;

        connection.onicecandidate = (event) => {
          if (event.candidate && socketRef.current) {
            socketRef.current.emit("kookohor-ice-candidate", {
              candidate: event.candidate,
              roomId: info.roomId,
            });
          }
        };

        connection.onconnectionstatechange = () => {
          if (pc.current !== connection) return;
          const state = connection.connectionState;
          console.log("🔄 [CallProvider] connectionState:", state);

          if (state === "connected") {
            if (disconnectTimerRef.current) {
              clearTimeout(disconnectTimerRef.current);
              disconnectTimerRef.current = null;
            }
            setStatus("connected");
          } else if (state === "disconnected") {
            if (!disconnectTimerRef.current) {
              disconnectTimerRef.current = setTimeout(() => {
                disconnectTimerRef.current = null;
                if (pc.current === connection) endCallRef.current();
              }, DISCONNECT_GRACE_MS);
            }
          } else if (state === "failed") {
            endCallRef.current();
          }
        };

        const stream = (await mediaDevices.getUserMedia({
          audio: true,
          video: false,
        })) as MediaStream;

        if (!stillCurrent()) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        localStreamRef.current = stream;
        stream
          .getTracks()
          .forEach((track) => connection.addTrack(track, stream));

        activeSocket.emit("kookohor-join-room", {
          roomId: info.roomId,
          callerId: info.callerId,
          receiverId: info.receiverId,
          isCaller: info.isCaller,
        });
      } catch (err) {
        console.error("💥 [CallProvider] connectCall error:", err);
        if (stillCurrent()) endCallRef.current();
      }
    },
    [applyCallInfo, cleanupConnection, setStatus]
  );

  useEffect(() => {
    connectCallRef.current = connectCall;
  }, [connectCall]);

  useEffect(() => {
    if (socket && pendingConnectRef.current) {
      const info = pendingConnectRef.current;
      pendingConnectRef.current = null;
      connectCallRef.current(info);
    }
  }, [socket]);

  const acceptCall = useCallback(() => {
    if (callInfoRef.current) connectCall(callInfoRef.current);
  }, [connectCall]);

  const acceptAndOpenCall = useCallback(() => {
    const info = callInfoRef.current;
    if (!info) return;
    connectCall(info);
    router.push({
      pathname: "/call/audio-call" as any,
      params: {
        roomId: info.roomId,
        callerId: info.callerId,
        receiverId: info.receiverId,
        receiverName: info.receiverName,
        receiverProfilePicture: info.receiverProfilePicture ?? "",
        callerName: info.callerName ?? "",
        callerProfilePicture: info.callerProfilePicture ?? "",
        isCaller: "false",
      },
    });
  }, [connectCall]);

  useEffect(() => {
    acceptAndOpenRef.current = acceptAndOpenCall;
  }, [acceptAndOpenCall]);

  const handleIncomingCall = useCallback(
    (data: IncomingCallPayload) => {
      const roomId = data?.roomId ? String(data.roomId) : "";
      if (!roomId) return;
      if (isStaleCall(data)) return;
      if (endedRoomsRef.current.has(roomId)) return;
      if (shownCallsRef.current.has(roomId)) return;

      const st = callStatusRef.current;
      if (
        (st === "connecting" || st === "connected" || st === "ringing") &&
        callInfoRef.current &&
        callInfoRef.current.roomId !== roomId
      ) {
        return;
      }

      shownCallsRef.current.add(roomId);

      const newCallInfo: CallInfo = {
        roomId,
        callerId: String(data.callerId),
        receiverId: String(data.receiverId),
        receiverName: data.receiverName || "You",
        receiverProfilePicture: data.receiverProfilePicture || "",
        callerName: data.callerName || "Family",
        callerProfilePicture: data.callerProfilePicture || "",
        isCaller: false,
      };

      // Check if app is in focus (active).
      // If NOT in focus, suppress in-app states/banners and trigger system push notification only.
      if (!isAppInFocusRef.current) {
        console.log(
          "📴 [CallProvider] App is NOT in focus. Skipping in-app banner, triggering push notification."
        );
        if (Platform.OS === "android") {
          showIncomingCallNotification({ ...data, roomId });
        }
        return;
      }

      // App IS in focus -> show the call info and ring state so CallBanner displays
      applyCallInfo(newCallInfo);
      setStatus("ringing");

      if (Platform.OS === "android") {
        showIncomingCallNotification({ ...data, roomId });
      }
    },
    [applyCallInfo, setStatus]
  );

  useEffect(() => {
    if (callStatus !== "ringing") return;
    const t = setTimeout(() => {
      if (callStatusRef.current !== "ringing") return;
      if (callInfoRef.current?.isCaller) endCallRef.current();
      else handleRemoteEnded(callInfoRef.current?.roomId);
    }, RING_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [callStatus, handleRemoteEnded]);

  useEffect(() => {
    const unsubscribe = notifee.onForegroundEvent(
      async ({ type, detail }: Event) => {
        if (type !== EventType.ACTION_PRESS) return;
        const d = (detail.notification?.data ?? {}) as Record<string, string>;
        const roomId = d.roomId;

        if (detail.pressAction?.id === "accept_call") {
          if (!callInfoRef.current && roomId) {
            handleIncomingCall(d as unknown as IncomingCallPayload);
          }
          acceptAndOpenRef.current();
        } else if (detail.pressAction?.id === "decline_call") {
          if (!callInfoRef.current && roomId) {
            handleIncomingCall(d as unknown as IncomingCallPayload);
          }
          endCallRef.current();
          cancelCallNotification(roomId);
        }
      }
    );
    return unsubscribe;
  }, [handleIncomingCall]);

  useEffect(() => {
    const check = () => {
      const roomId = consumePendingAccept();
      if (roomId && callInfoRef.current?.roomId === roomId) {
        acceptAndOpenRef.current();
      }
    };
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") check();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (callStatus === "connected") {
      durationTimerRef.current = setInterval(
        () => setCallDuration((p) => p + 1),
        1000
      );
    } else {
      if (durationTimerRef.current) {
        clearInterval(durationTimerRef.current);
        durationTimerRef.current = null;
      }
      if (callStatus === "idle" || callStatus === "ended") setCallDuration(0);
    }
    return () => {
      if (durationTimerRef.current) {
        clearInterval(durationTimerRef.current);
        durationTimerRef.current = null;
      }
    };
  }, [callStatus]);

  useEffect(() => {
    if (!socket) return;

    const flushPendingIce = async () => {
      const queued = pendingIceRef.current;
      pendingIceRef.current = [];
      for (const c of queued) {
        try {
          await pc.current?.addIceCandidate(new RTCIceCandidate(c));
        } catch (e) {
          console.warn("⚠️ queued ICE add failed:", e);
        }
      }
    };

    const onIncoming = (data: IncomingCallPayload) => handleIncomingCall(data);

    const onUserConnected = async () => {
      const connection = pc.current;
      if (!connection || !callInfoRef.current?.isCaller) return;
      if (offerSentRef.current) return;
      offerSentRef.current = true;
      try {
        const offer = await connection.createOffer({});
        await connection.setLocalDescription(offer);
        socket.emit("kookohor-offer", {
          offer,
          roomId: activeRoomIdRef.current,
        });
      } catch (err) {
        offerSentRef.current = false;
        console.error("💥 createOffer error:", err);
      }
    };

    const onOffer = async ({ offer }: { offer: RTCSessionDescriptionInit }) => {
      const connection = pc.current;
      if (!connection) return;
      if (connection.signalingState !== "stable") return;
      try {
        await connection.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingIce();
        const answer = await connection.createAnswer();
        await connection.setLocalDescription(answer);
        socket.emit("kookohor-answer", {
          answer,
          roomId: activeRoomIdRef.current,
        });
      } catch (err) {
        console.error("💥 answer offer error:", err);
      }
    };

    const onAnswer = async ({
      answer,
    }: {
      answer: RTCSessionDescriptionInit;
    }) => {
      const connection = pc.current;
      if (!connection) return;
      if (connection.signalingState !== "have-local-offer") return;
      try {
        await connection.setRemoteDescription(
          new RTCSessionDescription(answer)
        );
        await flushPendingIce();
      } catch (err) {
        console.error("💥 set answer error:", err);
      }
    };

    const onIce = async ({ candidate }: { candidate: RTCIceCandidateInit }) => {
      const connection = pc.current;
      if (!connection || !candidate) return;
      if (!connection.remoteDescription) {
        pendingIceRef.current.push(candidate);
        return;
      }
      try {
        await connection.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn("⚠️ addIceCandidate error:", err);
      }
    };

    const onEnded = (payload?: { roomId?: string }) =>
      handleRemoteEnded(payload?.roomId);

    socket.on("incoming-call", onIncoming);
    socket.on("kookohor-user-connected", onUserConnected);
    socket.on("kookohor-offer", onOffer);
    socket.on("kookohor-answer", onAnswer);
    socket.on("kookohor-ice-candidate", onIce);
    socket.on("call-ended", onEnded);

    return () => {
      socket.off("incoming-call", onIncoming);
      socket.off("kookohor-user-connected", onUserConnected);
      socket.off("kookohor-offer", onOffer);
      socket.off("kookohor-answer", onAnswer);
      socket.off("kookohor-ice-candidate", onIce);
      socket.off("call-ended", onEnded);
    };
  }, [socket, handleIncomingCall, handleRemoteEnded]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !next));
    setIsMuted(next);
  }, []);

  const toggleSpeaker = useCallback(() => {
    const next = !isSpeakerOnRef.current;
    isSpeakerOnRef.current = next;
    safeInCallManager.setForceSpeakerphone(next);
    setIsSpeakerOn(next);
  }, []);

  const setOnCallScreen = useCallback((onScreen: boolean) => {
    isOnCallScreenRef.current = onScreen;
    setIsOnCallScreen(onScreen);
  }, []);

  const isBannerVisible =
    isAppInFocus &&
    !!callInfo &&
    callStatus !== "idle" &&
    callStatus !== "ended" &&
    !isOnCallScreen;

  const value: CallContextValue = {
    socket,
    callStatus,
    callInfo,
    callDuration,
    isOnCallScreen,
    isBannerVisible,
    isMuted,
    isSpeakerOn,
    isAppInFocus,
    acceptCall,
    acceptAndOpenCall,
    connectCall,
    endCall,
    toggleMute,
    toggleSpeaker,
    setOnCallScreen,
    handleIncomingCall,
    handleRemoteEnded,
  };

  return <CallContext.Provider value={value}>{children}</CallContext.Provider>;
};

export const useCall = (): CallContextValue => {
  const ctx = useContext(CallContext);
  if (!ctx) {
    throw new Error("useCall must be used within a <CallProvider>.");
  }
  return ctx;
};
