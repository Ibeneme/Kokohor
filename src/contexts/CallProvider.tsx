import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { AppState, DeviceEventEmitter, Platform } from "react-native";
import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
  MediaStream,
  MediaStreamTrack,
} from "@livekit/react-native-webrtc";
import { audioDeviceModuleEvents } from "@livekit/react-native-webrtc";

// iOS: the WebRTC audio engine asks JavaScript to approve each step of
// starting up (created → will enable → will start …) and waits up to 2 s
// for every answer. The library only tells it "nobody is listening, don't
// wait" from registerGlobals(), which this app never calls — so every call
// froze for ~12 s right after pickup (the caller sat on "connecting" and
// neither side heard the other). Registering here clears those waits.
if (Platform.OS === "ios") {
  try {
    audioDeviceModuleEvents.setupListeners();
  } catch (e) {
    console.warn("[CallProvider] audio engine listener setup failed:", e);
  }
}
import InCallManager from "react-native-incall-manager";
import { Socket } from "socket.io-client";
import { router } from "expo-router";
import notifee, { EventType, Event } from "@notifee/react-native";
import { useSocket } from "@/src/contexts/SocketProvider";
import { getIceServers, invalidateIceServers } from "@/src/services/iceServers";
import {
  ensureCallPermissions,
  ensureCameraPermission,
  alertMicPermission,
} from "@/src/services/callPermissions";
import {
  IncomingCallPayload,
  showIncomingCallNotification,
  cancelCallNotification,
  dismissStrayCallNotifications,
  isStaleCall,
} from "@/src/services/callNotifications";
import {
  consumePendingAccept,
  emitEndCallOnce,
} from "@/src/services/Callbackground";
import {
  beginSystemCall,
  endSystemCall,
  hasSystemCall,
  initSystemCalls,
  markSystemCallConnected,
  reportSystemIncoming,
} from "@/src/services/systemCall";
import {
  startCallForegroundService,
  stopCallForegroundService,
} from "@/src/services/callForegroundService";
import {
  startIncomingRing,
  startOutgoingRing,
  stopAllRinging,
  MEDIA_INTERRUPT_EVENT,
} from "@/src/services/callSounds";

export type CallType = "audio" | "video";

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
    // The library's method is `setForceSpeakerphoneOn`. This used to look
    // for `setForceSpeakerphone`, which does not exist, so the check below
    // was always false and the speaker button (and the automatic switch to
    // speaker on video calls) silently did nothing.
    try {
      const mgr: any =
        typeof (InCallManager as any)?.setForceSpeakerphoneOn === "function"
          ? InCallManager
          : (InCallManager as any)?.default;
      mgr?.setForceSpeakerphoneOn?.(flag);
    } catch (e) {
      console.warn("InCallManager.setForceSpeakerphoneOn error:", e);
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
  callType?: CallType;
  callKey?: string;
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
  isAppInFocus: boolean;
  callDebug: string;
  isVideoCall: boolean;
  isCameraOff: boolean;
  isFrontCamera: boolean;
  localVideoStream: MediaStream | null;
  remoteVideoStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  upgradeToVideo: () => Promise<boolean>;
  toggleCamera: () => Promise<boolean>;
  switchCamera: () => void;
  acceptCall: () => void;
  acceptAndOpenCall: () => void;
  connectCall: (info: CallInfo) => void;
  endCall: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => void;
  setOnCallScreen: (onScreen: boolean) => void;
  handleIncomingCall: (payload: IncomingCallPayload) => void;
  handleRemoteEnded: (roomId?: string, callKey?: string) => void;
  handleCancelPush: (roomId: string) => void;
}

// ICE servers come from our API now (no TURN key in the app bundle).

/**
 * Keeps video latency low on mobile networks: caps bitrate/frame rate so the
 * encoder never sends more than the link can carry (an over-full link —
 * especially a TURN relay over TCP — queues packets and the picture drifts
 * seconds behind), and prefers dropping resolution over frame rate.
 */
const VIDEO_MAX_BITRATE = 600_000; // bps
const VIDEO_MAX_FRAMERATE = 20;
function tuneVideoSender(sender: any) {
  try {
    if (!sender?.getParameters || !sender?.setParameters) return;
    const params = sender.getParameters() || {};
    const encodings =
      Array.isArray(params.encodings) && params.encodings.length ? params.encodings : [{}];
    params.encodings = encodings.map((e: any) => ({
      ...e,
      maxBitrate: VIDEO_MAX_BITRATE,
      maxFramerate: VIDEO_MAX_FRAMERATE,
    }));
    params.degradationPreference = "balanced";
    const res = sender.setParameters(params);
    if (res && typeof res.catch === "function") {
      res.catch((e: any) => console.warn("📷 setParameters failed:", e?.message || e));
    }
  } catch (e) {
    console.warn("📷 tuneVideoSender failed:", e);
  }
}

const RING_TIMEOUT_MS = 45_000;
// How long a dropped connection may try to recover (ICE restart / socket
// rejoin after a Wi-Fi <-> mobile data switch) before the call is ended.
const DISCONNECT_GRACE_MS = 30_000;
const MAX_ICE_RESTARTS = 3;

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
  const [callDebug, setCallDebug] = useState("");
  const statsTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [isVideoCall, setIsVideoCall] = useState(false);
  const [isCameraOff, setIsCameraOff] = useState(false);
  const [isFrontCamera, setIsFrontCamera] = useState(true);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(
    null
  );
  const [remoteVideoStream, setRemoteVideoStream] =
    useState<MediaStream | null>(null);
  const [remoteAudioStream, setRemoteAudioStream] =
    useState<MediaStream | null>(null);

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
  const endedRoomsRef = useRef<Map<string, number>>(new Map());
  const endedCallKeysRef = useRef<Set<string>>(new Set());
  const localVideoTrackRef = useRef<MediaStreamTrack | null>(null);
  const makingOfferRef = useRef(false);
  const firstNegotiationDoneRef = useRef(false);
  const iceRestartedRef = useRef(false);
  const iceRestartCountRef = useRef(0);
  const needsIceRestartRef = useRef(false);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartIceRef = useRef<(why: string) => void>(() => {});
  const joinedRoomRef = useRef<string | null>(null);
  // Cleared on teardown so a retry timer can never outlive its call.
  const pickupWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // When the latest answer was applied: the watchdog leaves ICE alone while
  // it is still checking shortly after that.
  const answerAppliedAtRef = useRef(0);
  // Incoming call that arrived while the app was in the background: if the
  // user opens the app while it's still ringing, it rings in-app.
  const backgroundRingRef = useRef<{ data: IncomingCallPayload; at: number } | null>(null);
  const handleIncomingCallRef = useRef<(d: IncomingCallPayload) => void>(
    () => {}
  );
  const disconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const durationTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // When the call actually connected; the timer is computed from it, so it
  // stays exact even if JS timers are delayed (busy UI, backgrounded app).
  const connectedAtRef = useRef<number | null>(null);
  const connectionDelayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const isOnCallScreenRef = useRef(false);
  const isMutedRef = useRef(false);
  const isSpeakerOnRef = useRef(false);
  const isAppInFocusRef = useRef(AppState.currentState === "active");

  const endCallRef = useRef<() => void>(() => {});
  const connectCallRef = useRef<(i: CallInfo) => void>(() => {});
  const acceptAndOpenRef = useRef<() => void>(() => {});

  const isEnded = (roomId: string, callKey?: string) => {
    if (callKey) return endedCallKeysRef.current.has(callKey);
    const t = endedRoomsRef.current.get(roomId);
    return !!t && Date.now() - t < 2000;
  };

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);

  // Warm the STUN/TURN list as soon as we're signed in (socket exists), so
  // creating the peer connection never waits on the network.
  useEffect(() => {
    if (socket) getIceServers();
  }, [socket]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      const inFocus = nextAppState === "active";
      isAppInFocusRef.current = inFocus;
      setIsAppInFocus(inFocus);
      if (inFocus) {
        dismissStrayCallNotifications();
        const bg = backgroundRingRef.current;
        backgroundRingRef.current = null;
        if (
          bg &&
          Date.now() - bg.at < RING_TIMEOUT_MS &&
          callStatusRef.current === "idle" &&
          // iOS: the system call screen is already ringing for it.
          !hasSystemCall(String(bg.data.roomId))
        ) {
          // Still ringing: show it in-app (with ringtone) instead of the notification.
          setTimeout(() => {
            if (callStatusRef.current !== "idle") return;
            handleIncomingCallRef.current(bg.data);
            if (callInfoRef.current?.roomId === bg.data.roomId) {
              cancelCallNotification(bg.data.roomId);
            }
          }, 300);
        }
      }
      console.log(`📱 [CallProvider] App focus changed: active = ${inFocus}`);
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const setStatus = useCallback((s: CallStatus) => {
    if (callStatusRef.current === s) return;
    console.log(
      `🔄 [CallProvider] Setting call status: ${callStatusRef.current} -> ${s}`
    );
    callStatusRef.current = s;
    setCallStatusState(s);
  }, []);

  const applyCallInfo = useCallback((info: CallInfo | null) => {
    console.log(`📋 [CallProvider] Applying call info:`, info);
    callInfoRef.current = info;
    setCallInfo(info);
  }, []);

  const leaveCallScreen = useCallback(() => {
    if (!isOnCallScreenRef.current) return;
    const canGoBack = router.canGoBack();
    console.log(
      `🚪 [CallProvider] Leaving call screen, router canGoBack: ${canGoBack}`
    );
    try {
      if (canGoBack) {
        router.back();
      } else {
        // No history to pop — e.g. the app was cold-started straight into
        // the call from a notification, or the call screen ended up as the
        // navigation root. Previously this did nothing while still flipping
        // the ref, which stranded the user on a dead call screen whose
        // controls are all disabled once the status is "ended". Replacing
        // with home guarantees they always get out.
        router.replace("/(tabs)/home");
      }
    } catch (err) {
      console.warn("⚠️ [CallProvider] Failed to leave call screen:", err);
    } finally {
      isOnCallScreenRef.current = false;
    }
  }, []);

  const markEnded = useCallback(
    (roomId?: string | null, callKey?: string | null) => {
      if (!roomId) return;
      const stamp = Date.now();
      console.log(
        `🛑 [CallProvider] Marking room ${roomId} as ended at stamp: ${stamp}`
      );
      endedRoomsRef.current.set(roomId, stamp);
      if (callKey) {
        endedCallKeysRef.current.add(callKey);
        setTimeout(() => endedCallKeysRef.current.delete(callKey), 120_000);
      }
      shownCallsRef.current.delete(roomId);
      cancelCallNotification(roomId);
      setTimeout(() => {
        if (endedRoomsRef.current.get(roomId) === stamp) {
          endedRoomsRef.current.delete(roomId);
        }
      }, 120_000);
    },
    []
  );

  const cleanupConnection = useCallback(() => {
    console.log(
      `🧹 [CallProvider] Cleaning up WebRTC connection and media streams`
    );
    if (statsTimerRef.current) {
      clearInterval(statsTimerRef.current);
      statsTimerRef.current = null;
    }
    if (connectionDelayTimerRef.current) {
      clearTimeout(connectionDelayTimerRef.current);
      connectionDelayTimerRef.current = null;
    }
    setCallDebug("");
    if (disconnectTimerRef.current) {
      clearTimeout(disconnectTimerRef.current);
      disconnectTimerRef.current = null;
    }
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    // Stop every local track (mic + camera) so the OS releases the devices
    // (and the green privacy dot) the moment the call ends.
    const local = localStreamRef.current;
    local?.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {}
    });
    try {
      (local as any)?.release?.();
    } catch {}
    localStreamRef.current = null;
    try {
      localVideoTrackRef.current?.stop();
    } catch {}
    localVideoTrackRef.current = null;
    setLocalVideoStream(null);
    setRemoteVideoStream(null);
    setRemoteAudioStream(null);
    setIsVideoCall(false);
    setIsCameraOff(false);
    setIsFrontCamera(true);
    makingOfferRef.current = false;
    firstNegotiationDoneRef.current = false;
    iceRestartedRef.current = false;
    iceRestartCountRef.current = 0;
    needsIceRestartRef.current = false;
    joinedRoomRef.current = null;
    if (pc.current) {
      const old = pc.current;
      old.onicecandidate = null as any;
      (old as any).ontrack = null;
      (old as any).onconnectionstatechange = null;
      (old as any).oniceconnectionstatechange = null;
      try {
        pc.current.close();
      } catch (err) {
        console.warn("⚠️ [CallProvider] Error closing peer connection:", err);
      }
      pc.current = null;
    }
    stopAllRinging();
    safeInCallManager.stop();
    stopCallForegroundService();
    endSystemCall(activeRoomIdRef.current || callInfoRef.current?.roomId);
    connectingRoomRef.current = null;
    activeRoomIdRef.current = null;
    pendingIceRef.current = [];
    offerSentRef.current = false;
    answerAppliedAtRef.current = 0;
    pendingConnectRef.current = null;
  }, []);

  const finishCall = useCallback(
    (roomId?: string | null) => {
      const rid =
        roomId || activeRoomIdRef.current || callInfoRef.current?.roomId;
      console.log(`🏁 [CallProvider] Finishing call for room: ${rid}`);
      markEnded(rid, callInfoRef.current?.callKey);
      setStatus("ended");
      cleanupConnection();
      isMutedRef.current = false;
      isSpeakerOnRef.current = false;
      setIsMuted(false);
      setIsSpeakerOn(false);

      setTimeout(() => {
        if (callStatusRef.current === "ended") {
          console.log(`🔄 [CallProvider] Resetting status from ended to idle`);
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
    console.log(`🔴 [CallProvider] endCall requested. Current status: ${st}`);
    if (st === "idle" || st === "ended") return;

    const info = callInfoRef.current;
    const s = socketRef.current;
    if (s && info) {
      console.log(
        `📡 [CallProvider] Emitting kookohor-end-call for room: ${info.roomId}`
      );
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
    (roomId?: string, callKey?: string) => {
      console.log(
        `📞 [CallProvider] handleRemoteEnded called with room: ${roomId}, callKey: ${callKey}`
      );
      const cur = callInfoRef.current;
      const current = cur?.roomId || activeRoomIdRef.current;
      // iOS: stop the system call screen too — including a call that was
      // only ever ringing there and that this provider never took over.
      if (roomId) {
        endSystemCall(roomId, true);
        if (backgroundRingRef.current?.data.roomId === roomId) {
          backgroundRingRef.current = null;
        }
      }

      if (callKey && cur?.callKey && callKey !== cur.callKey) {
        markEnded(roomId, callKey);
        return;
      }
      if (roomId && current && roomId !== current) {
        markEnded(roomId, callKey);
        return;
      }

      const st = callStatusRef.current;
      if (st === "idle" || st === "ended") {
        markEnded(roomId || current, callKey);
        leaveCallScreen();
        return;
      }

      finishCall(roomId || current);
      leaveCallScreen();
    },
    [finishCall, markEnded, leaveCallScreen]
  );

  /**
   * A "call_cancelled" PUSH arrived for this room.
   *
   * A push is only allowed to stop a call that is still RINGING here. It
   * must never end a call this phone has answered or placed: the server
   * used to send that same push to the callee the moment they accepted (to
   * clear the ringing notification), it arrived a second later on the very
   * phone that had just picked up, and the app treated it as "the caller
   * hung up" — so the call screen vanished on that phone while the other
   * one sat on "connecting" with no audio and no timer.
   *
   * For a call in progress the socket's "call-ended" is the authority; the
   * push only prompts a check with the server.
   */
  const handleCancelPush = useCallback(
    (roomId: string) => {
      const cur = callInfoRef.current;
      const st = callStatusRef.current;
      const inProgress =
        cur?.roomId === roomId &&
        (cur.isCaller || st === "connecting" || st === "connected");
      if (!inProgress) {
        handleRemoteEnded(roomId);
        return;
      }
      const s = socketRef.current;
      if (!s?.connected) return;
      s.emit(
        "kookohor-call-alive",
        { roomId, callKey: cur?.callKey },
        (ack: { alive: boolean } | undefined) => {
          if (ack && !ack.alive && callInfoRef.current?.roomId === roomId) {
            handleRemoteEnded(roomId, cur?.callKey);
          }
        }
      );
    },
    [handleRemoteEnded]
  );

  const acquireCameraTrack = useCallback(async () => {
    try {
      console.log(`📷 [CallProvider] Acquiring camera track...`);
      if (!(await ensureCameraPermission())) {
        console.warn("📷 [CallProvider] Camera permission denied");
        return null;
      }
      const camStream = (await mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: "user",
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 24 },
        },
      })) as MediaStream;
      console.log(`✅ [CallProvider] Camera track acquired successfully`);
      return camStream.getVideoTracks()[0] ?? null;
    } catch (err) {
      console.warn("📷 [CallProvider] getUserMedia(video) failed:", err);
      return null;
    }
  }, []);

  const addLocalVideo = useCallback(async (): Promise<boolean> => {
    const connection = pc.current;
    if (!connection) {
      console.log(
        `❌ [CallProvider] addLocalVideo failed: No active peer connection`
      );
      return false;
    }
    if (localVideoTrackRef.current) {
      console.log(`ℹ️ [CallProvider] Local video track already exists`);
      return true;
    }

    const track = await acquireCameraTrack();
    if (!track) return false;
    if (pc.current !== connection) {
      console.log(
        `⚠️ [CallProvider] Peer connection changed while acquiring camera. Stopping track.`
      );
      track.stop();
      return false;
    }

    localVideoTrackRef.current = track;
    try {
      (track as any).contentHint = "motion";
    } catch {}
    // Video goes in its OWN stream. When audio and video share a stream the
    // receiver lip-syncs them, so every time the video falls behind (weak
    // network, TURN relay) the AUDIO is delayed with it — that's the
    // multi-second lag. Separate streams keep audio real-time.
    const videoStream = new MediaStream([track]);
    const sender = connection.addTrack(track, videoStream);
    tuneVideoSender(sender);
    setLocalVideoStream(videoStream);
    setIsCameraOff(false);
    setIsFrontCamera(true);
    setIsVideoCall(true);
    // Add the "camera" type to the call's foreground service so video keeps
    // running when the app is backgrounded (Android 14+).
    startCallForegroundService("Kokohor call", "Video call in progress", { video: true });
    console.log(`✅ [CallProvider] Local video added to peer connection`);
    return true;
  }, [acquireCameraTrack]);

  const applySpeaker = useCallback((on: boolean) => {
    console.log(`🔊 [CallProvider] Applying speaker state: ${on}`);
    isSpeakerOnRef.current = on;
    safeInCallManager.setForceSpeakerphone(on);
    setIsSpeakerOn(on);
  }, []);

  const renegotiate = useCallback(async () => {
    const connection = pc.current;
    const s = socketRef.current;
    if (!connection || !s) return false;
    if (connection.signalingState !== "stable") {
      console.log(
        `⚠️ [CallProvider] Renegotiate skipped: signalingState is ${connection.signalingState}`
      );
      return false;
    }
    makingOfferRef.current = true;
    console.log(`🔄 [CallProvider] Starting renegotiation offer creation...`);
    try {
      const offer = await connection.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true,
      } as any);
      await connection.setLocalDescription(offer);
      s.emit("kookohor-offer", { offer, roomId: activeRoomIdRef.current });
      console.log(`✅ [CallProvider] Renegotiation offer sent`);
      return true;
    } catch (err) {
      console.error("💥 renegotiate error:", err);
      return false;
    } finally {
      makingOfferRef.current = false;
    }
  }, []);

  const upgradeToVideo = useCallback(async () => {
    console.log(`📹 [CallProvider] Upgrading call to video...`);
    if (!pc.current) return false;
    setIsVideoCall(true);
    applySpeaker(true);
    if (!localVideoTrackRef.current) {
      const ok = await addLocalVideo();
      if (!ok) {
        if (!remoteVideoStream) setIsVideoCall(false);
        return false;
      }
      await renegotiate();
    }
    return true;
  }, [addLocalVideo, renegotiate, applySpeaker, remoteVideoStream]);

  const toggleCamera = useCallback(async () => {
    const track = localVideoTrackRef.current;
    if (!track) return upgradeToVideo();
    track.enabled = !track.enabled;
    const nextState = !track.enabled;
    console.log(
      `📷 [CallProvider] Toggling camera enabled state: ${!nextState}`
    );
    setIsCameraOff(nextState);
    return true;
  }, [upgradeToVideo]);

  const switchCamera = useCallback(() => {
    const track = localVideoTrackRef.current as any;
    if (!track) return;
    try {
      console.log(`🔄 [CallProvider] Switching camera (front/back)...`);
      track._switchCamera();
      setIsFrontCamera((p) => !p);
    } catch (err) {
      console.warn("📷 switchCamera failed:", err);
    }
  }, []);

  const startStatsPoll = useCallback((connection: RTCPeerConnection) => {
    if (statsTimerRef.current) clearInterval(statsTimerRef.current);
    let lastIn = 0;
    let lastOut = 0;
    let lastLine = "";
    let tick = 0;
    // getStats() is fairly expensive with video on low-end phones; every 2s
    // is plenty. It also backs up the "connected" detection: once audio is
    // flowing both ways the call IS connected, even if a state event was missed.
    statsTimerRef.current = setInterval(async () => {
      if (pc.current !== connection) return;
      try {
        const report: any = await (connection as any).getStats();
        let inBytes = 0;
        let outBytes = 0;
        let route = "?";
        let rtt = "";
        report.forEach((r: any) => {
          const audio = r.kind === "audio" || r.mediaType === "audio";
          if (r.type === "inbound-rtp" && audio) inBytes = r.bytesReceived ?? 0;
          if (r.type === "outbound-rtp" && audio) outBytes = r.bytesSent ?? 0;
          if (
            r.type === "candidate-pair" &&
            (r.nominated || r.selected) &&
            r.state === "succeeded"
          ) {
            const l = report.get?.(r.localCandidateId);
            const rem = report.get?.(r.remoteCandidateId);
            route = `${l?.candidateType ?? "?"}/${rem?.candidateType ?? "?"}${
              l?.protocol ? ` ${l.protocol}` : ""
            }`;
            if (typeof r.currentRoundTripTime === "number") {
              rtt = ` · ${Math.round(r.currentRoundTripTime * 1000)}ms`;
            }
          }
        });

        const receiving = inBytes > lastIn;
        const sending = outBytes > lastOut;
        lastIn = inBytes;
        lastOut = outBytes;

        if (receiving && sending) {
          const cs = callStatusRef.current;
          if (cs === "connecting" || cs === "ringing") {
            if (connectionDelayTimerRef.current) {
              clearTimeout(connectionDelayTimerRef.current);
              connectionDelayTimerRef.current = null;
            }
            stopAllRinging();
            setStatus("connected");
          }
        }

        const line = `mic→peer ${sending ? "OK" : "NONE"} · peer→me ${
          receiving ? "OK" : "NONE"
        } · ${route}${rtt}`;
        if (tick++ % 5 === 0) console.log("📊 [CallProvider] audio:", line);
        // Only re-render when it changed (this state lives in the app-wide
        // call context; updating it every tick re-rendered everything).
        if (line !== lastLine) {
          lastLine = line;
          setCallDebug(line);
        }
      } catch (err) {
        console.warn("⚠️ [CallProvider] Stats poll error:", err);
      }
    }, 2000);
  }, []);

  const connectCall = useCallback(
    async (infoIn: CallInfo) => {
      const prev = callInfoRef.current;
      const inherit =
        prev?.roomId === infoIn.roomId &&
        (!infoIn.isCaller || connectingRoomRef.current === infoIn.roomId);
      const info: CallInfo = {
        ...infoIn,
        callKey: infoIn.callKey ?? (inherit ? prev?.callKey : undefined),
      };

      console.log(
        `🚀 [CallProvider] connectCall invoked for room: ${info.roomId}, isCaller: ${info.isCaller}, callKey: ${info.callKey}`
      );
      if (info.isCaller) {
        endedRoomsRef.current.delete(info.roomId);
      } else if (isEnded(info.roomId, info.callKey)) {
        console.log(
          `⚠️ [CallProvider] connectCall aborted: Call room/key is already ended.`
        );
        return;
      }

      const activeSocket = socketRef.current;
      if (!activeSocket) {
        console.log(
          `⚠️ [CallProvider] No active socket found. Queuing pendingConnectRef.`
        );
        pendingConnectRef.current = info;
        applyCallInfo(info);
        return;
      }

      if (connectingRoomRef.current === info.roomId) {
        console.log(
          `ℹ️ [CallProvider] Already connecting or connected to room: ${info.roomId}`
        );
        applyCallInfo(info);
        return;
      }
      if (connectingRoomRef.current) cleanupConnection();

      connectingRoomRef.current = info.roomId;
      activeRoomIdRef.current = info.roomId;
      pendingIceRef.current = [];
      offerSentRef.current = false;
      firstNegotiationDoneRef.current = false;
      iceRestartedRef.current = false;

      const wantsVideo = info.callType === "video";

      applyCallInfo(info);
      setStatus(info.isCaller ? "ringing" : "connecting");
      setCallDuration(0);
      setIsVideoCall(wantsVideo);
      shownCallsRef.current.add(info.roomId);
      cancelCallNotification(info.roomId);

      const stillCurrent = () => connectingRoomRef.current === info.roomId;

      try {
        // Mic (+ camera for video, + Bluetooth headset) BEFORE the foreground
        // service: Android 14 refuses a microphone service without it.
        const perms = await ensureCallPermissions({ video: wantsVideo });
        if (!perms.mic) {
          alertMicPermission(perms.blocked);
          throw new Error("Microphone permission denied");
        }
        if (!stillCurrent()) return;

        console.log(
          `📞 [CallProvider] Starting InCallManager for media type: ${
            wantsVideo ? "video" : "audio"
          }`
        );
        // iOS: every call needs a CallKit session or it has no audio at
        // all (see src/services/systemCall.ts). A call answered on the
        // system call screen already has one and is left alone.
        beginSystemCall(
          info.roomId,
          info.isCaller
            ? {
                id: info.receiverId,
                name: info.receiverName,
                avatar: info.receiverProfilePicture,
              }
            : {
                id: info.callerId,
                name: info.callerName,
                avatar: info.callerProfilePicture,
              },
          wantsVideo
        );
        safeInCallManager.start({ media: wantsVideo ? "video" : "audio" });
        applySpeaker(wantsVideo);
        DeviceEventEmitter.emit(MEDIA_INTERRUPT_EVENT, { reason: "call" });
        if (info.isCaller && callStatusRef.current === "ringing") startOutgoingRing();
        else stopAllRinging();
        // Keeps the mic alive if the app is backgrounded / screen locks (Android).
        startCallForegroundService(
          "Kokohor call",
          wantsVideo ? "Video call in progress" : "Voice call in progress",
          { video: wantsVideo && perms.camera }
        );

        const iceServers = await getIceServers();
        if (!stillCurrent()) return;
        console.log(
          `🔌 [CallProvider] Creating RTCPeerConnection with ${iceServers.length} ICE servers`
        );
        const connection = new RTCPeerConnection({
          iceServers,
          iceCandidatePoolSize: 0,
          bundlePolicy: "max-bundle",
          rtcpMuxPolicy: "require",
        } as any);
        pc.current = connection;

        startStatsPoll(connection);

        connection.onicecandidate = (event) => {
          if (pc.current !== connection) return;
          if (event.candidate) {
            const c = event.candidate.candidate || "";
            const type = / typ (\w+)/.exec(c)?.[1];
            const proto = /^candidate:\S+ \d+ (\w+)/.exec(c)?.[1];
            console.log(
              `🧊 [${Date.now() % 100000}] local candidate: ${type}/${proto}`
            );

            if (socketRef.current) {
              socketRef.current.emit("kookohor-ice-candidate", {
                candidate: event.candidate,
                roomId: info.roomId,
              });
            }
          }
        };

        connection.ontrack = (event: any) => {
          if (pc.current !== connection) return;
          const track = event.track;
          const stream = event.streams?.[0];
          console.log(
            `📥 [CallProvider] ontrack received: kind = ${track?.kind}`
          );

          if (track?.kind === "audio") {
            console.log("🔊 [CallProvider] remote audio track received");
            if (stream) {
              setRemoteAudioStream(stream);
            } else {
              setRemoteAudioStream(new MediaStream([track]));
            }
          }

          if (track?.kind === "video") {
            console.log("📹 [CallProvider] remote video track received");
            const videoStream = stream || new MediaStream([track]);
            setRemoteVideoStream(videoStream);
            // Unmount the remote <RTCView> as soon as that track ends.
            const onEnded = () => {
              if (pc.current !== connection) return;
              setRemoteVideoStream((cur: MediaStream | null) => (cur === videoStream ? null : cur));
            };
            try {
              track.addEventListener?.("ended", onEnded);
            } catch {}
            setIsVideoCall(true);
            applySpeaker(true);
          }
        };

        // ---- Connection health: recover instead of hanging up ----
        // Wi-Fi <-> mobile data switches, CGNAT rebinding and lifts make the
        // connection go "disconnected" / "failed" for a while. Restart ICE
        // (new candidates, incl. TURN relay) and only end the call if it
        // hasn't recovered within DISCONNECT_GRACE_MS.
        const isConnectedState = () => {
          const st = (connection as any).connectionState;
          const ice = (connection as any).iceConnectionState;
          // ICE state is the leading signal (connectionState lags behind it).
          return ice ? ice === "connected" || ice === "completed" : st === "connected";
        };

        const restartIce = async (why: string) => {
          if (pc.current !== connection || isConnectedState()) return;
          const s = socketRef.current;
          if (!s || !s.connected) {
            // Signaling is down: do it once the socket has rejoined the call.
            needsIceRestartRef.current = true;
            return;
          }
          if (iceRestartCountRef.current >= MAX_ICE_RESTARTS) return;
          if (connection.signalingState !== "stable" || makingOfferRef.current) {
            // Mid-negotiation: try again shortly instead of giving up.
            if (!restartTimerRef.current) {
              restartTimerRef.current = setTimeout(() => {
                restartTimerRef.current = null;
                restartIce(why);
              }, 2000);
            }
            return;
          }
          iceRestartCountRef.current += 1;
          needsIceRestartRef.current = false;
          iceRestartedRef.current = true;
          console.log(`🔄 [CallProvider] ICE restart #${iceRestartCountRef.current} (${why})`);
          makingOfferRef.current = true;
          try {
            // Fresh TURN credentials in case the old ones expired.
            invalidateIceServers();
            const fresh = await getIceServers();
            try {
              (connection as any).setConfiguration?.({
                iceServers: fresh,
                bundlePolicy: "max-bundle",
                rtcpMuxPolicy: "require",
              });
            } catch {}
            if (pc.current !== connection) return;
            const offer = await connection.createOffer({ iceRestart: true } as any);
            await connection.setLocalDescription(offer);
            s.emit("kookohor-offer", { offer, roomId: activeRoomIdRef.current });
          } catch (err) {
            console.warn("❌ [CallProvider] ICE restart failed:", err);
          } finally {
            makingOfferRef.current = false;
          }
        };
        restartIceRef.current = restartIce;

        const onHealthChange = () => {
          if (pc.current !== connection) return;
          const st = (connection as any).connectionState;
          const ice = (connection as any).iceConnectionState;
          console.log(`🔄 [${Date.now() % 100000}] connection: ${st} / ice: ${ice}`);

          if (isConnectedState()) {
            if (disconnectTimerRef.current) {
              clearTimeout(disconnectTimerRef.current);
              disconnectTimerRef.current = null;
            }
            if (restartTimerRef.current) {
              clearTimeout(restartTimerRef.current);
              restartTimerRef.current = null;
            }
            iceRestartCountRef.current = 0;
            needsIceRestartRef.current = false;
            const cs = callStatusRef.current;
            if (cs === "connecting" || cs === "ringing") {
              if (connectionDelayTimerRef.current) {
                clearTimeout(connectionDelayTimerRef.current);
                connectionDelayTimerRef.current = null;
              }
              stopAllRinging();
              setStatus("connected");
            }
            return;
          }

          const broken = st === "failed" || ice === "failed";
          const shaky = st === "disconnected" || ice === "disconnected";
          if (!broken && !shaky) return;

          // Give up only if it never comes back.
          if (!disconnectTimerRef.current) {
            disconnectTimerRef.current = setTimeout(() => {
              disconnectTimerRef.current = null;
              if (pc.current === connection && !isConnectedState()) {
                console.log("⏰ [CallProvider] Connection didn't recover. Ending call.");
                endCallRef.current();
              }
            }, DISCONNECT_GRACE_MS);
          }

          // The caller restarts first; the callee only as a backup, later,
          // so both sides don't offer at the same time.
          const delay = broken
            ? callInfoRef.current?.isCaller ? 0 : 2500
            : callInfoRef.current?.isCaller ? 1500 : 5000;
          if (restartTimerRef.current) clearTimeout(restartTimerRef.current);
          restartTimerRef.current = setTimeout(() => {
            restartTimerRef.current = null;
            restartIce(broken ? "failed" : "disconnected");
          }, delay);
        };

        (connection as any).oniceconnectionstatechange = onHealthChange;
        connection.onconnectionstatechange = onHealthChange;

        console.log(
          `🎙️ [CallProvider] Requesting local audio media stream via getUserMedia...`
        );
        const stream = (await mediaDevices.getUserMedia({
          audio: true,
          video: false,
        })) as MediaStream;

        if (!stillCurrent()) {
          console.log(
            `⚠️ [CallProvider] Connection setup superseded. Stopping stream tracks.`
          );
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        localStreamRef.current = stream;
        stream
          .getTracks()
          .forEach((track) => connection.addTrack(track, stream));

        if (wantsVideo) {
          const ok = await addLocalVideo();
          if (!ok) console.warn("📷 Continuing video call without camera");
          if (!stillCurrent()) return;
        }

        console.log(
          `📡 [CallProvider] Emitting kookohor-join-room for room: ${info.roomId}`
        );
        // Use the live socket (it may have been replaced while we awaited).
        (socketRef.current || activeSocket).emit("kookohor-join-room", {
          roomId: info.roomId,
          callerId: info.callerId,
          receiverId: info.receiverId,
          isCaller: info.isCaller,
          callType: wantsVideo ? "video" : "audio",
        });
        joinedRoomRef.current = info.roomId;
      } catch (err) {
        console.error("💥 [CallProvider] connectCall error:", err);
        if (stillCurrent()) endCallRef.current();
      }
    },
    [
      applyCallInfo,
      cleanupConnection,
      setStatus,
      addLocalVideo,
      applySpeaker,
      startStatsPoll,
    ]
  );

  useEffect(() => {
    connectCallRef.current = connectCall;
  }, [connectCall]);

  useEffect(() => {
    if (socket && pendingConnectRef.current) {
      console.log(
        `🔌 [CallProvider] Socket available. Processing pending connect call.`
      );
      const info = pendingConnectRef.current;
      pendingConnectRef.current = null;
      connectCallRef.current(info);
    }
  }, [socket]);

  const acceptCall = useCallback(() => {
    const info = callInfoRef.current;
    if (info && !info.isCaller) {
      socketRef.current?.emit("kookohor-accept-call", { roomId: info.roomId });
    }
    console.log(`🟢 [CallProvider] acceptCall triggered`);
    setStatus("connecting");
    if (callInfoRef.current) connectCall(callInfoRef.current);
  }, [connectCall, setStatus]);

  const acceptAndOpenCall = useCallback(() => {
    const info = callInfoRef.current;
    if (info && !info.isCaller) {
      socketRef.current?.emit("kookohor-accept-call", { roomId: info.roomId });
    }
    console.log(
      `🟢 [CallProvider] acceptAndOpenCall triggered for room: ${info?.roomId}`
    );
    if (!info) return;
    setStatus("connecting");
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
        callType: info.callType ?? "audio",
        initialMode: info.callType === "video" ? "video" : "audio",
      },
    });
  }, [connectCall, setStatus]);

  useEffect(() => {
    acceptAndOpenRef.current = acceptAndOpenCall;
  }, [acceptAndOpenCall]);

  const handleIncomingCall = useCallback(
    (data: IncomingCallPayload) => {
      const roomId = data?.roomId ? String(data.roomId) : "";
      if (!roomId) return;
      const callKey = data.sentAt ? String(data.sentAt) : undefined;

      console.log(
        `📥 [CallProvider] handleIncomingCall received for room: ${roomId}, callKey: ${callKey}`
      );
      if (isStaleCall(data)) return;
      if (isEnded(roomId, callKey)) return;
      getIceServers(); // warm up while it rings

      const cur = callInfoRef.current;
      const st = callStatusRef.current;
      const busy =
        st === "connecting" || st === "connected" || st === "ringing";

      if (busy && cur && cur.roomId !== roomId) return;

      if (busy && cur && cur.roomId === roomId) {
        if (!callKey || cur.callKey === callKey) return;
        finishCall(roomId);
        leaveCallScreen();
      } else if (!callKey && shownCallsRef.current.has(roomId)) {
        return;
      }

      const newCallInfo: CallInfo = {
        roomId,
        callerId: String(data.callerId),
        receiverId: String(data.receiverId),
        receiverName: data.receiverName || "You",
        receiverProfilePicture: data.receiverProfilePicture || "",
        callerName: data.callerName || "Family",
        callerProfilePicture: data.callerProfilePicture || "",
        isCaller: false,
        callType: data.callType === "video" ? "video" : "audio",
        callKey,
      };

      // A hidden browser tab still rings by itself.
      if (!isAppInFocusRef.current && Platform.OS !== "web") {
        console.log(
          "📴 [CallProvider] App is NOT in focus. Showing the call notification."
        );
        // Remembered so that opening the app while it still rings switches
        // to the in-app ringing screen + ringtone (see the AppState effect).
        backgroundRingRef.current = { data: { ...data, roomId }, at: Date.now() };
        // Tell the server this phone really is ringing; without that it
        // sends the call by push instead (index.js, RING_ACK_MS).
        const confirmRinging = () =>
          socketRef.current?.emit("kookohor-call-ringing", { roomId });
        if (Platform.OS === "android") {
          showIncomingCallNotification({ ...data, roomId }).then(confirmRinging);
        } else {
          // iOS: ring on the system call screen. If that is not possible
          // nothing is confirmed, and the server falls back to a push.
          reportSystemIncoming({ ...data, roomId }).then((ok) => {
            if (ok) confirmRinging();
          });
        }
        return;
      }

      // Not confirmed from a browser: that would stop the server from also
      // waking this person's phone, which may be the only one they can hear.
      if (Platform.OS !== "web") {
        socketRef.current?.emit("kookohor-call-ringing", { roomId });
      }
      backgroundRingRef.current = null;
      shownCallsRef.current.add(roomId);
      // The app is open: it rings in-app now, so remove the system call
      // notification (e.g. the one that woke the phone) — otherwise both
      // ringtones play at once.
      cancelCallNotification(roomId);
      applyCallInfo(newCallInfo);
      setStatus("ringing");
    },
    [applyCallInfo, setStatus, finishCall, leaveCallScreen]
  );

  useEffect(() => {
    handleIncomingCallRef.current = handleIncomingCall;
  }, [handleIncomingCall]);

  // Ringer: incoming calls ring while "ringing"; outgoing ringback is started
  // in connectCall once the call audio session is up. Any other status
  // (connecting after answer, connected, ended, idle) stops both at once.
  useEffect(() => {
    if (callStatus === "ringing" && callInfo && !callInfo.isCaller) {
      startIncomingRing();
      return;
    }
    if (callStatus === "ringing" && callInfo?.isCaller) return; // ringback already running
    stopAllRinging();
  }, [callStatus, callInfo]);

  useEffect(() => () => stopAllRinging(), []);

  useEffect(() => {
    if (callStatus !== "ringing") return;
    console.log(
      `⏰ [CallProvider] Ringing timer started (${RING_TIMEOUT_MS}ms)`
    );
    const t = setTimeout(() => {
      if (callStatusRef.current !== "ringing") return;
      console.log(`⏰ [CallProvider] Ringing timeout reached. Ending call.`);
      if (callInfoRef.current?.isCaller) endCallRef.current();
      else
        handleRemoteEnded(
          callInfoRef.current?.roomId,
          callInfoRef.current?.callKey
        );
    }, RING_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [callStatus, handleRemoteEnded]);

  useEffect(() => {
    const unsubscribe = notifee.onForegroundEvent(
      async ({ type, detail }: Event) => {
        if (type !== EventType.ACTION_PRESS && type !== EventType.PRESS) return;
        const d = (detail.notification?.data ?? {}) as Record<string, string>;
        const roomId = d.roomId;
        console.log(
          `🔔 [CallProvider] Notifee foreground event: ${type}, action: ${detail.pressAction?.id}, roomId: ${roomId}`
        );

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
        } else if (type === EventType.PRESS && roomId) {
          isAppInFocusRef.current = true;
          handleIncomingCall(d as unknown as IncomingCallPayload);
        }
      }
    );
    return unsubscribe;
  }, [handleIncomingCall]);

  useEffect(() => {
    const check = () => {
      const data = consumePendingAccept();
      if (!data?.roomId) return;
      isAppInFocusRef.current = true;
      if (callInfoRef.current?.roomId !== data.roomId) {
        shownCallsRef.current.delete(data.roomId);
        handleIncomingCallRef.current(data as unknown as IncomingCallPayload);
      }
      if (callInfoRef.current?.roomId === data.roomId) {
        acceptAndOpenRef.current();
      }
    };

    check(); // app opened by tapping Answer

    // fallback if the background handler's state didn't reach this JS context
    notifee.getInitialNotification().then((init) => {
      const d = init?.notification?.data as Record<string, string> | undefined;
      if (!d?.roomId) return;
      isAppInFocusRef.current = true;
      shownCallsRef.current.delete(d.roomId);
      handleIncomingCallRef.current(d as unknown as IncomingCallPayload);
      if (init?.pressAction?.id === "accept_call") acceptAndOpenRef.current();
    });

    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") check();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (callStatus === "connected") {
      console.log(`⏱️ [CallProvider] Call connected. Starting duration timer.`);
      if (!connectedAtRef.current) connectedAtRef.current = Date.now();
      const tick = () => {
        const at = connectedAtRef.current;
        if (at) setCallDuration(Math.max(0, Math.floor((Date.now() - at) / 1000)));
      };
      tick();
      if (durationTimerRef.current) clearInterval(durationTimerRef.current);
      durationTimerRef.current = setInterval(tick, 1000);
    } else {
      if (durationTimerRef.current) {
        clearInterval(durationTimerRef.current);
        durationTimerRef.current = null;
      }
      if (callStatus === "idle" || callStatus === "ended") {
        connectedAtRef.current = null;
        setCallDuration(0);
      }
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
      console.log(
        `🧊 [CallProvider] Flushing ${queued.length} queued ICE candidate(s)`
      );
      for (const c of queued) {
        try {
          await pc.current?.addIceCandidate(new RTCIceCandidate(c));
        } catch (e) {
          console.warn("⚠️ queued ICE add failed:", e);
        }
      }
    };

    const onIncoming = (data: IncomingCallPayload) => handleIncomingCall(data);

    const sendOffer = async (reason: string) => {
      console.log(`👥 [CallProvider] negotiation trigger: ${reason}`);
      const connection = pc.current;
      if (!connection || !callInfoRef.current?.isCaller) return;

      if (callStatusRef.current === "ringing") setStatus("connecting");

      if (offerSentRef.current) {
        console.log(`ℹ️ [CallProvider] Offer already sent. Skipping.`);
        return;
      }
      offerSentRef.current = true;
      try {
        makingOfferRef.current = true;
        console.log(`📦 [CallProvider] Creating WebRTC offer...`);
        const offer = await connection.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: callInfoRef.current?.callType === "video",
        } as any);
        await connection.setLocalDescription(offer);
        socket.emit("kookohor-offer", {
          offer,
          roomId: activeRoomIdRef.current,
        });
        console.log(
          `✅ [CallProvider] offer sent (${reason}) for room ${activeRoomIdRef.current}`
        );
      } catch (err) {
        offerSentRef.current = false;
        console.error("💥 createOffer error:", err);
      } finally {
        makingOfferRef.current = false;
      }
    };

    const onUserConnected = () => sendOffer("peer joined");

    /**
     * The server tells a joining socket who is ALREADY in the room. Without
     * this, negotiation only started when the callee joined second — if the
     * caller had reconnected, or the callee joined first, no offer was ever
     * created and the call hung at "connecting" after pickup.
     */
    const onPeerPresent = ({ peers }: { peers?: string[] } = {}) => {
      console.log(
        `🔗 [CallProvider] peer already present (${peers?.length ?? 0}) — negotiating`
      );
      sendOffer("peer already present");
    };

    /**
     * Pickup watchdog. If the call is answered but ICE has not reached a
     * connected state, re-offer with an ICE restart. Covers a dropped
     * handshake that no event will retry on its own.
     */
    const startPickupWatchdog = () => {
      if (!callInfoRef.current?.isCaller) return;

      let attempts = 0;
      let waits = 0;
      const retry = () => {
        const connection = pc.current;
        const ice = connection?.iceConnectionState;
        if (!connection || callStatusRef.current === "ended") return;
        if (ice === "connected" || ice === "completed") {
          console.log(`🎉 [CallProvider] media connected (ice=${ice})`);
          return;
        }
        // The answer has only just been applied and ICE is still working
        // through candidates (TURN relays take a few seconds). Re-offering
        // now restarts that work from scratch — it is what used to delay
        // calls and leave both sides on "connecting" with no audio. Check
        // again shortly instead.
        // An offer / answer is still being applied: a new offer now only
        // queues behind it and causes a second renegotiation. Wait.
        // (Capped, so a lost answer still gets a fresh offer.)
        if (
          (connection.signalingState !== "stable" || makingOfferRef.current) &&
          waits < 8
        ) {
          waits += 1;
          pickupWatchdogRef.current = setTimeout(retry, 1500);
          return;
        }
        waits = 0;
        const sinceAnswer = Date.now() - answerAppliedAtRef.current;
        if (
          answerAppliedAtRef.current &&
          (ice === "checking" || ice === "new") &&
          sinceAnswer < 10000
        ) {
          pickupWatchdogRef.current = setTimeout(retry, 1500);
          return;
        }
        attempts += 1;
        if (attempts > 3) {
          console.warn(
            `⛔ [CallProvider] still not connected after ${attempts} attempts (ice=${ice})`
          );
          return;
        }
        console.warn(
          `🔁 [CallProvider] post-pickup retry ${attempts} (ice=${ice}) — re-offering`
        );
        offerSentRef.current = false;
        sendOffer(`watchdog retry ${attempts}`);
        pickupWatchdogRef.current = setTimeout(retry, 5000);
      };
      if (pickupWatchdogRef.current) clearTimeout(pickupWatchdogRef.current);
      pickupWatchdogRef.current = setTimeout(retry, 5000);
    };

    const onOffer = async ({ offer }: { offer: RTCSessionDescriptionInit }) => {
      console.log(`📥 [CallProvider] kookohor-offer received`);
      const connection = pc.current;
      if (!connection || !offer) return;

      const polite = !callInfoRef.current?.isCaller;
      const collision =
        makingOfferRef.current || connection.signalingState !== "stable";
      if (collision && !polite) {
        console.log(
          `⚠️ [CallProvider] Offer collision detected and not polite. Ignoring.`
        );
        return;
      }

      try {
        if (collision) {
          console.log(
            `🔄 [CallProvider] Rolling back local description due to collision...`
          );
          await connection.setLocalDescription({ type: "rollback" } as any);
        }
        await connection.setRemoteDescription(new RTCSessionDescription(offer));
        await flushPendingIce();

        const m = /^m=video\s+(\d+)/m.exec(offer.sdp || "");
        const remoteSendsVideo = !!m && m[1] !== "0";
        if (remoteSendsVideo) {
          setIsVideoCall(true);
          if (!firstNegotiationDoneRef.current && !localVideoTrackRef.current) {
            await addLocalVideo();
          }
        }

        console.log(`📦 [CallProvider] Creating WebRTC answer...`);
        const answer = await connection.createAnswer();
        await connection.setLocalDescription(answer);
        firstNegotiationDoneRef.current = true;
        socket.emit("kookohor-answer", {
          answer,
          roomId: activeRoomIdRef.current,
        });
        console.log(`✅ [CallProvider] WebRTC answer sent`);
      } catch (err) {
        console.error("💥 answer offer error:", err);
      }
    };

    const onAnswer = async ({
      answer,
    }: {
      answer: RTCSessionDescriptionInit;
    }) => {
      console.log(`📥 [CallProvider] kookohor-answer received`);
      const connection = pc.current;
      if (!connection) return;
      if (connection.signalingState !== "have-local-offer") {
        console.log(
          `⚠️ [CallProvider] Answer received in unexpected state: ${connection.signalingState}`
        );
        return;
      }
      try {
        await connection.setRemoteDescription(
          new RTCSessionDescription(answer)
        );
        firstNegotiationDoneRef.current = true;
        answerAppliedAtRef.current = Date.now();
        await flushPendingIce();
        console.log(
          `✅ [CallProvider] Remote description set successfully from answer`
        );
      } catch (err) {
        console.error("💥 set answer error:", err);
      }
    };

    const onIce = async ({ candidate }: { candidate: RTCIceCandidateInit }) => {
      if (!candidate) return;
      const connection = pc.current;
      if (!connection) {
        // The peer connection is still being created (permissions / ICE
        // server fetch): keep the candidate for this call instead of dropping it.
        if (activeRoomIdRef.current) pendingIceRef.current.push(candidate);
        return;
      }
      if (!connection.remoteDescription) {
        console.log(
          `🧊 [CallProvider] Remote description not set yet. Queuing ICE candidate.`
        );
        pendingIceRef.current.push(candidate);
        return;
      }
      try {
        await connection.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (err) {
        console.warn("⚠️ addIceCandidate error:", err);
      }
    };

    const onEnded = (payload?: { roomId?: string; callKey?: string }) => {
      console.log(
        `🛑 [CallProvider] call-ended event received from socket`,
        payload
      );
      handleRemoteEnded(payload?.roomId, payload?.callKey);
    };

    const onCallStarted = ({
      roomId,
      callKey,
    }: {
      roomId: string;
      callKey?: string;
    }) => {
      const cur = callInfoRef.current;
      if (cur && cur.roomId === roomId && callKey) {
        applyCallInfo({ ...cur, callKey });
      }
    };

    const onAccepted = ({
      roomId,
      callKey,
    }: {
      roomId: string;
      callKey?: string;
    }) => {
      const cur = callInfoRef.current;
      if (!cur || cur.roomId !== roomId) return;
      if (callKey && cur.callKey && callKey !== cur.callKey) return;
      const st = callStatusRef.current;
      stopAllRinging();
      if (!cur.isCaller && st === "ringing") {
        // Answered on this person's other device (phone / browser). Close
        // the ringing screen here without ending the call for them.
        finishCall(roomId);
        leaveCallScreen();
        return;
      }
      if (st === "ringing" || st === "connecting") {
        // "connected" is normally set by the peer connection itself (see
        // onHealthChange). This is only a fallback for devices that never
        // report it.
        const conn = pc.current as any;
        if (
          conn &&
          (conn.connectionState === "connected" ||
            conn.iceConnectionState === "connected" ||
            conn.iceConnectionState === "completed")
        ) {
          setStatus("connected");
          return;
        }
        // Actively retry the handshake rather than only waiting it out.
        startPickupWatchdog();

        if (connectionDelayTimerRef.current)
          clearTimeout(connectionDelayTimerRef.current);
        connectionDelayTimerRef.current = setTimeout(() => {
          if (callStatusRef.current !== "connecting") return;
          const conn = pc.current as any;
          const ice = conn?.iceConnectionState;
          // Only claim "connected" if media actually got there. The old
          // unconditional version is why a call could pick up, show as
          // connected, and have no audio in either direction.
          if (ice === "connected" || ice === "completed") {
            console.log(`✅ [CallProvider] media confirmed after delay (ice=${ice})`);
            setStatus("connected");
          } else {
            console.warn(
              `⚠️ [CallProvider] 24s elapsed, media never established (ice=${ice}) — keeping "connecting"`
            );
          }
        }, 24000);
      }
    };

    // ---- Socket reconnected (network switch / app resumed) ----
    // Put the new socket back in the call room; the ack says whether the
    // call still exists, so a call that ended while we were offline doesn't
    // stay on screen as a ghost.
    // This build confirms ringing; the server only relies on that
    // confirmation for sockets that announce it.
    const announceCaps = () =>
      socket.emit("kokohor-client-caps", { ringAck: true });
    if (socket.connected) announceCaps();

    const onSocketConnect = () => {
      announceCaps();
      const info = callInfoRef.current;
      const st = callStatusRef.current;
      if (!info || st === "idle" || st === "ended") return;
      if (joinedRoomRef.current === info.roomId) {
        socket.emit(
          "kookohor-rejoin-room",
          { roomId: info.roomId },
          (ack: { ok: boolean; reason?: string } | undefined) => {
            if (callInfoRef.current?.roomId !== info.roomId) return;
            if (ack && !ack.ok) {
              console.log(`👻 [CallProvider] Call ${info.roomId} is gone on the server (${ack.reason}).`);
              handleRemoteEnded(info.roomId, info.callKey);
              return;
            }
            const conn = pc.current as any;
            const healthy =
              conn &&
              (conn.connectionState === "connected" ||
                conn.iceConnectionState === "connected" ||
                conn.iceConnectionState === "completed");
            if (conn && !healthy && (info.isCaller || needsIceRestartRef.current)) {
              restartIceRef.current("socket rejoined");
            }
          }
        );
      } else if (!info.isCaller && st === "ringing") {
        socket.emit(
          "kookohor-call-alive",
          { roomId: info.roomId, callKey: info.callKey },
          (ack: { alive: boolean } | undefined) => {
            if (ack && !ack.alive && callInfoRef.current?.roomId === info.roomId) {
              handleRemoteEnded(info.roomId, info.callKey);
            }
          }
        );
      }
    };

    const onPeerRejoined = ({ roomId }: { roomId?: string } = {}) => {
      if (!roomId || roomId !== activeRoomIdRef.current) return;
      const conn = pc.current as any;
      if (!conn) return;
      const healthy =
        conn.connectionState === "connected" ||
        conn.iceConnectionState === "connected" ||
        conn.iceConnectionState === "completed";
      if (!healthy && callInfoRef.current?.isCaller) restartIceRef.current("peer rejoined");
    };

    socket.on("connect", onSocketConnect);
    socket.on("kookohor-peer-rejoined", onPeerRejoined);
    socket.on("incoming-call", onIncoming);
    socket.on("kookohor-user-connected", onUserConnected);
    socket.on("kookohor-peer-present", onPeerPresent);
    socket.on("kookohor-offer", onOffer);
    socket.on("kookohor-answer", onAnswer);
    socket.on("kookohor-ice-candidate", onIce);
    socket.on("call-ended", onEnded);
    socket.on("kookohor-call-started", onCallStarted);
    socket.on("call-accepted", onAccepted);

    return () => {
      socket.off("connect", onSocketConnect);
      socket.off("kookohor-peer-rejoined", onPeerRejoined);
      socket.off("incoming-call", onIncoming);
      socket.off("kookohor-user-connected", onUserConnected);
      socket.off("kookohor-peer-present", onPeerPresent);
      if (pickupWatchdogRef.current) {
        clearTimeout(pickupWatchdogRef.current);
        pickupWatchdogRef.current = null;
      }
      socket.off("kookohor-offer", onOffer);
      socket.off("kookohor-answer", onAnswer);
      socket.off("kookohor-ice-candidate", onIce);
      socket.off("call-ended", onEnded);
      socket.off("kookohor-call-started", onCallStarted);
      socket.off("call-accepted", onAccepted);
    };
  }, [
    socket,
    handleIncomingCall,
    handleRemoteEnded,
    handleCancelPush,
    addLocalVideo,
    applyCallInfo,
    setStatus,
    finishCall,
    leaveCallScreen,
  ]);

  // Closing the browser tab hangs up, instead of leaving the other person
  // waiting for a reconnect. A call still ringing here is left alone: it may
  // be about to be answered on the phone.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const hangUp = () => {
      if (callInfoRef.current?.isCaller || callStatusRef.current !== "ringing") endCallRef.current();
    };
    window.addEventListener("pagehide", hangUp);
    return () => window.removeEventListener("pagehide", hangUp);
  }, []);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !isMutedRef.current;
    console.log(`🎤 [CallProvider] Toggling mute state: ${next}`);
    isMutedRef.current = next;
    localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !next));
    setIsMuted(next);
  }, []);

  // iOS system call screen (CallKit): Answer / Decline / End / Mute.
  const toggleMuteRef = useRef(toggleMute);
  useEffect(() => {
    toggleMuteRef.current = toggleMute;
  }, [toggleMute]);

  useEffect(
    () =>
      initSystemCalls({
        onAnswer: (payload) => {
          const roomId = String(payload.roomId);
          isAppInFocusRef.current = true;
          backgroundRingRef.current = null;
          if (callInfoRef.current?.roomId !== roomId) {
            shownCallsRef.current.delete(roomId);
            handleIncomingCallRef.current(payload);
          }
          if (callInfoRef.current?.roomId === roomId) {
            acceptAndOpenRef.current();
          } else {
            // Stale or already-ended call: close the system screen.
            endSystemCall(roomId, true);
          }
          isAppInFocusRef.current = AppState.currentState === "active";
        },
        onEnd: (roomId, payload) => {
          if (backgroundRingRef.current?.data.roomId === roomId) {
            backgroundRingRef.current = null;
          }
          const cur = callInfoRef.current;
          const st = callStatusRef.current;
          if (cur?.roomId === roomId && st !== "idle" && st !== "ended") {
            endCallRef.current();
            return;
          }
          // Declined on the system screen before the app took the call
          // over (app in the background or just woken by the push).
          const data = {
            roomId,
            callerId: payload?.callerId,
            receiverId: payload?.receiverId,
          };
          const s = socketRef.current;
          if (s?.connected) s.emit("kookohor-end-call", data);
          else emitEndCallOnce(data);
        },
        onMute: (muted) => {
          if (isMutedRef.current !== muted) toggleMuteRef.current();
        },
      }),
    []
  );

  useEffect(() => {
    if (callStatus === "connected" && callInfoRef.current?.roomId) {
      markSystemCallConnected(callInfoRef.current.roomId);
    }
  }, [callStatus]);

  const toggleSpeaker = useCallback(() => {
    console.log(
      `🔊 [CallProvider] Toggling speaker from: ${
        isSpeakerOnRef.current
      } to: ${!isSpeakerOnRef.current}`
    );
    applySpeaker(!isSpeakerOnRef.current);
  }, [applySpeaker]);

  const setOnCallScreen = useCallback((onScreen: boolean) => {
    console.log(`📱 [CallProvider] setOnCallScreen: ${onScreen}`);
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
    callDebug,
    isVideoCall,
    isCameraOff,
    isFrontCamera,
    localVideoStream,
    remoteVideoStream,
    remoteAudioStream,
    upgradeToVideo,
    toggleCamera,
    switchCamera,
    acceptCall,
    acceptAndOpenCall,
    connectCall,
    endCall,
    toggleMute,
    toggleSpeaker,
    setOnCallScreen,
    handleIncomingCall,
    handleRemoteEnded,
    handleCancelPush,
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
