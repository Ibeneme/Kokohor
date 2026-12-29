import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useSelector } from "react-redux";
import io, { Socket } from "socket.io-client";
import { router } from "expo-router";
import {
  RTCPeerConnection,
  RTCIceCandidate,
  RTCSessionDescription,
  mediaDevices,
  MediaStream,
} from "@livekit/react-native-webrtc";
import InCallManager from "react-native-incall-manager";
import { DeviceEventEmitter } from "react-native";
import {
  beginSystemCall,
  endSystemCall,
  markSystemCallConnected,
} from "@/src/services/systemCall";
import * as Notifications from "expo-notifications";
import { BASE_SOCKET } from "@/src/redux/services/config";
import { useSocket, SOCKET_OPTIONS, keepSocketAlive } from "@/src/contexts/SocketProvider";
import { useCall } from "@/src/contexts/CallProvider";
import { getIceServers, invalidateIceServers } from "@/src/services/iceServers";
import { ensureCallPermissions, alertMicPermission } from "@/src/services/callPermissions";
import {
  startCallForegroundService,
  stopCallForegroundService,
} from "@/src/services/callForegroundService";
import {
  startIncomingRing,
  startOutgoingRing,
  stopAllRinging,
  stopIncomingRing,
  stopOutgoingRing,
  MEDIA_INTERRUPT_EVENT,
} from "@/src/services/callSounds";

const INCOMING_TIMEOUT_MS = 45_000;
const GROUP_SYSTEM_CALL = "group-call";

let micBlocked = false;

/** Android needs RECORD_AUDIO granted at runtime before getUserMedia (and
 * before the microphone foreground service). Bluetooth is optional. */
async function ensureMicPermission(): Promise<boolean> {
  const res = await ensureCallPermissions({ video: false });
  micBlocked = res.blocked;
  return res.mic;
}

function startCallAudio() {
  DeviceEventEmitter.emit(MEDIA_INTERRUPT_EVENT, { reason: "call" });
  try {
    InCallManager.start({ media: "audio" });
    InCallManager.setForceSpeakerphoneOn(true);
    InCallManager.setKeepScreenOn(true);
  } catch {}
  // iOS: without a CallKit session the call has no audio at all
  // (src/services/systemCall.ts).
  beginSystemCall(
    GROUP_SYSTEM_CALL,
    { id: "kokohor-group-call", name: "Kokohor group call" },
    false
  ).then(() => markSystemCallConnected(GROUP_SYSTEM_CALL));
  startCallForegroundService("Kokohor group call", "Group call in progress");
}

function stopCallAudio() {
  stopAllRinging();
  endSystemCall(GROUP_SYSTEM_CALL);
  try {
    InCallManager.setKeepScreenOn(false);
    InCallManager.stop();
  } catch {}
  stopCallForegroundService();
}
import { RootState } from "@/src/redux/store";

/**
 * Family / small-group AUDIO calling, built entirely on top of the
 * already-existing server signaling layer (sockets/kokohor/groupCallSocket.js,
 * namespace "/kokohor-group-calls"). Deliberately separate from
 * src/contexts/CallProvider.tsx (the existing, working 1-1 call system) —
 * nothing here touches that file or its state, so a bug here can't regress
 * 1-1 calling.
 *
 * Scope, on purpose: AUDIO ONLY. A full N-way video mesh is meaningfully
 * more work (bandwidth/quality tradeoffs, per-participant video layout,
 * renegotiation) and this environment has no way to verify real WebRTC
 * media end-to-end (no physical devices/network here) — shipping untested
 * video-mesh code into a production app is a worse outcome than shipping a
 * smaller, carefully-reasoned audio path and calling out video group calls
 * as a dedicated follow-up.
 *
 * Mesh topology: one RTCPeerConnection per remote participant, keyed by
 * their socket id (matches the server's targetSocketId-based relay). To
 * avoid both sides of a pair racing to offer each other (glare), the
 * participant with the lexicographically SMALLER userId always initiates
 * the offer for that pair — deterministic, no coordination needed.
 */

type CallStatus = "idle" | "outgoing" | "incoming" | "active";

export interface GroupCallParticipant {
  socketId: string;
  userId: string;
  audioMuted: boolean;
  videoOff: boolean;
  /** Supplied by the server on join so each tile can render an identity
   *  without a second round-trip. Optional because an older server build
   *  (or a reconnect race) may omit them — the tile falls back to the
   *  character avatar, then to initials. */
  name?: string;
  profilePicture?: string | null;
  avatarConfig?: Record<string, any> | null;
  screenSharing?: boolean;
}

interface IncomingGroupCall {
  callId: string;
  callerId: string;
  callType: "audio" | "video";
  familyIds: string[];
}

interface GroupCallContextValue {
  status: CallStatus;
  callId: string | null;
  familyIds: string[];
  incomingCall: IncomingGroupCall | null;
  participants: GroupCallParticipant[];
  remoteStreams: Record<string, MediaStream>;
  isMuted: boolean;
  isSpeakerOn: boolean;
  startGroupCall: (args: { familyIds: string[]; targetUserIds?: string[] }) => Promise<void>;
  joinGroupCall: (callId: string, familyIds: string[]) => Promise<boolean>;
  acceptIncomingCall: () => Promise<void>;
  declineIncomingCall: () => void;
  leaveCall: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => void;
}

const GroupCallContext = createContext<GroupCallContextValue | undefined>(undefined);

export const useGroupCall = () => {
  const ctx = useContext(GroupCallContext);
  if (!ctx) throw new Error("useGroupCall must be used within a GroupCallProvider");
  return ctx;
};

// ICE servers come from our API now (no TURN key in the app bundle).

export const GroupCallProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const userId = useSelector((state: RootState) => state.user.user?._id);

  const [status, setStatus] = useState<CallStatus>("idle");
  const [callId, setCallId] = useState<string | null>(null);
  const [familyIds, setFamilyIds] = useState<string[]>([]);
  const [incomingCall, setIncomingCall] = useState<IncomingGroupCall | null>(null);
  const [participants, setParticipants] = useState<GroupCallParticipant[]>([]);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);

  const nsSocketRef = useRef<Socket | null>(null);
  // State copy so the listener effects re-subscribe when the socket changes.
  const [nsSocket, setNsSocket] = useState<Socket | null>(null);
  const incomingCallIdRef = useRef<string | null>(null);
  const { callStatus: oneToOneStatus } = useCall();
  const oneToOneBusyRef = useRef(false);
  oneToOneBusyRef.current =
    oneToOneStatus === "ringing" || oneToOneStatus === "connecting" || oneToOneStatus === "connected";
  const mainSocketRef = useRef<Socket | null>(null);
  const callIdRef = useRef<string | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const participantUserIdRef = useRef<Map<string, string>>(new Map());
  const pendingIceRef = useRef<Map<string, any[]>>(new Map());

  callIdRef.current = callId;

  // --- Connect this feature's own dedicated namespace socket, independent
  // of the main app socket (SocketProvider) so a glitch in one never takes
  // the other down. ---
  useEffect(() => {
    if (!userId) return;
    const s = io(`${BASE_SOCKET}/kokohor-group-calls`, SOCKET_OPTIONS as any);
    nsSocketRef.current = s;
    setNsSocket(s);
    const stopKeepAlive = keepSocketAlive(s);
    return () => {
      stopKeepAlive();
      s.disconnect();
      nsSocketRef.current = null;
      setNsSocket(null);
    };
  }, [userId]);

  // --- "Someone is calling" arrives on the MAIN app socket's per-user room
  // (see groupCallSocket.js's comment on why), so this needs its own
  // lightweight connection to that socket purely to listen for it — reusing
  // SocketProvider's shared instance isn't necessary since register_user is
  // cheap and idempotent. ---
  // Uses the app's shared main socket (SocketProvider) — a second
  // connection here used to re-register the user and, when it dropped,
  // mark them offline for 1-1 calls even though the app was still open.
  const { socket: mainSocket } = useSocket();
  const incomingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outgoingRingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showIncoming = useCallback((payload: IncomingGroupCall) => {
    if (!payload?.callId || callIdRef.current) return; // already on a call
    if (oneToOneBusyRef.current) return; // on a 1-1 call
    // Same call delivered by socket AND push: ring / open once.
    if (incomingCallIdRef.current === payload.callId) return;
    incomingCallIdRef.current = payload.callId;
    setIncomingCall(payload);
    setStatus("incoming");
    startIncomingRing();
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    incomingTimerRef.current = setTimeout(() => {
      // Nobody answered: stop ringing and drop the incoming screen.
      stopIncomingRing();
      if (incomingCallIdRef.current === payload.callId) incomingCallIdRef.current = null;
      setIncomingCall((cur) => (cur?.callId === payload.callId ? null : cur));
      setStatus((st) => (st === "incoming" ? "idle" : st));
    }, INCOMING_TIMEOUT_MS);
    router.push("/family/group-call");
  }, []);

  useEffect(() => {
    if (!mainSocket || !userId) return;
    mainSocketRef.current = mainSocket;
    // The caller hung up before we answered: stop ringing at once.
    const onEndedBeforeAnswer = ({ callId: endedId }: { callId?: string } = {}) => {
      if (!endedId || incomingCallIdRef.current !== endedId || callIdRef.current) return;
      if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
      incomingCallIdRef.current = null;
      stopIncomingRing();
      setIncomingCall(null);
      setStatus((st) => (st === "incoming" ? "idle" : st));
    };
    mainSocket.on("kokohor:group-call:incoming", showIncoming);
    mainSocket.on("kokohor:group-call:ended", onEndedBeforeAnswer);
    return () => {
      mainSocket.off("kokohor:group-call:incoming", showIncoming);
      mainSocket.off("kokohor:group-call:ended", onEndedBeforeAnswer);
    };
  }, [mainSocket, userId, showIncoming]);

  // Incoming group call delivered by push (app in background / killed):
  // tapping the notification — or receiving it in the foreground — opens it.
  useEffect(() => {
    const parse = (data: any): IncomingGroupCall | null => {
      if (data?.type !== "group_call_incoming" || !data?.callId) return null;
      let fIds: string[] = [];
      try {
        fIds = Array.isArray(data.familyIds) ? data.familyIds : JSON.parse(data.familyIds || "[]");
      } catch {
        fIds = String(data.familyIds || "").split(",").filter(Boolean);
      }
      return { callId: String(data.callId), callerId: String(data.callerId || ""), callType: "audio", familyIds: fIds } as any;
    };
    const recv = Notifications.addNotificationReceivedListener((n) => {
      const p = parse(n.request.content.data);
      if (p) showIncoming(p);
    });
    const resp = Notifications.addNotificationResponseReceivedListener((r) => {
      const p = parse(r.notification.request.content.data);
      if (p) showIncoming(p);
    });
    return () => {
      recv.remove();
      resp.remove();
    };
  }, [showIncoming]);

  const cleanupPeers = useCallback(() => {
    peersRef.current.forEach((pc) => {
      try {
        pc.close();
      } catch {}
    });
    peersRef.current.clear();
    participantUserIdRef.current.clear();
    pendingIceRef.current.clear();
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
    setRemoteStreams({});
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    if (outgoingRingTimerRef.current) clearTimeout(outgoingRingTimerRef.current);
    stopCallAudio();
  }, []);

  const resetToIdle = useCallback(() => {
    incomingCallIdRef.current = null;
    cleanupPeers();
    setStatus("idle");
    setCallId(null);
    setFamilyIds([]);
    setIncomingCall(null);
    setParticipants([]);
    setIsMuted(false);
  }, [cleanupPeers]);

  const flushPendingIce = useCallback(async (socketId: string, pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.get(socketId) || [];
    pendingIceRef.current.delete(socketId);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch (e) {
        console.warn("[GroupCallProvider] addIceCandidate (flush) failed:", e);
      }
    }
  }, []);

  const createPeerConnection = useCallback(
    async (targetSocketId: string, targetUserId?: string) => {
      const existing = peersRef.current.get(targetSocketId);
      if (existing) return existing;

      if (targetUserId) participantUserIdRef.current.set(targetSocketId, targetUserId);
      const iceServers = await getIceServers();
      // Another event may have created it while we awaited the ICE servers.
      const raced = peersRef.current.get(targetSocketId);
      if (raced) return raced;
      const pc = new RTCPeerConnection({
        iceServers,
        bundlePolicy: "max-bundle",
        rtcpMuxPolicy: "require",
      } as any);

      localStreamRef.current?.getTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current as MediaStream);
      });

      (pc as any).onicecandidate = (event: any) => {
        if (event.candidate && callIdRef.current) {
          nsSocketRef.current?.emit("group-call:ice-candidate", {
            callId: callIdRef.current,
            targetSocketId,
            candidate: event.candidate,
          });
        }
      };

      (pc as any).ontrack = (event: any) => {
        const stream = event.streams?.[0];
        if (stream) setRemoteStreams((prev) => ({ ...prev, [targetSocketId]: stream }));
      };

      // Network change / NAT rebinding (common on Android when Wi-Fi ↔ mobile
      // data switches): restart ICE from the side that made the offer.
      let disconnectTimer: ReturnType<typeof setTimeout> | null = null;
      const restartIce = async () => {
        if (!callIdRef.current || pc.signalingState === "closed") return;
        const theirUserId = participantUserIdRef.current.get(targetSocketId);
        if (!userId || !theirUserId || !(userId < theirUserId)) return; // only the offerer restarts
        try {
          // Fresh TURN credentials in case the old ones expired.
          invalidateIceServers();
          const fresh = await getIceServers();
          try {
            (pc as any).setConfiguration?.({ iceServers: fresh, bundlePolicy: "max-bundle", rtcpMuxPolicy: "require" });
          } catch {}
          const offer = await pc.createOffer({ iceRestart: true } as any);
          await pc.setLocalDescription(offer);
          nsSocketRef.current?.emit("group-call:offer", { callId: callIdRef.current, targetSocketId, offer });
        } catch (e) {
          console.warn("[GroupCallProvider] ICE restart failed:", e);
        }
      };
      (pc as any).oniceconnectionstatechange = () => {
        const st = (pc as any).iceConnectionState;
        if (st === "failed") restartIce();
        if (st === "disconnected") {
          if (disconnectTimer) clearTimeout(disconnectTimer);
          disconnectTimer = setTimeout(() => {
            if ((pc as any).iceConnectionState === "disconnected") restartIce();
          }, 4000);
        }
        if (st === "connected" || st === "completed" || st === "closed") {
          if (disconnectTimer) clearTimeout(disconnectTimer);
        }
      };

      peersRef.current.set(targetSocketId, pc);
      return pc;
    },
    []
  );

  const initiateOfferTo = useCallback(
    async (targetSocketId: string, targetUserId: string) => {
      const pc = await createPeerConnection(targetSocketId, targetUserId);
      const offer = await pc.createOffer({});
      await pc.setLocalDescription(offer);
      nsSocketRef.current?.emit("group-call:offer", {
        callId: callIdRef.current,
        targetSocketId,
        offer,
      });
    },
    [createPeerConnection]
  );

  const ensureLocalStream = useCallback(async () => {
    if (localStreamRef.current) return localStreamRef.current;
    const granted = await ensureMicPermission();
    if (!granted) throw new Error("MIC_PERMISSION_DENIED");
    const stream = (await mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as any,
      video: false,
    })) as MediaStream;
    localStreamRef.current = stream;
    return stream;
  }, []);

  const micErrorAlert = (e: any) => {
    if (String(e?.message) === "MIC_PERMISSION_DENIED") alertMicPermission(micBlocked);
    else alertMicPermission(false);
  };

  /** Applies a just-learned roster against my own peer list — any existing
   * participant with a lexicographically smaller userId than mine initiates
   * to me, so I don't duplicate-offer them; everyone else I offer to. */
  const reconcileRoster = useCallback(
    (roster: GroupCallParticipant[], mySocketId?: string) => {
      roster.forEach((p) => {
        if (p.socketId === mySocketId) return;
        if (peersRef.current.has(p.socketId)) return;
        participantUserIdRef.current.set(p.socketId, p.userId);
        if (userId && userId < p.userId) {
          initiateOfferTo(p.socketId, p.userId).catch((e) =>
            console.warn("[GroupCallProvider] initial offer failed:", e)
          );
        }
      });
    },
    [initiateOfferTo, userId]
  );

  // --- Namespace socket event wiring ---
  useEffect(() => {
    const s = nsSocket;
    if (!s) return;

    const onParticipantJoined = (payload: {
      callId: string;
      socketId: string;
      userId: string;
      participants: GroupCallParticipant[];
    }) => {
      if (payload.callId !== callIdRef.current) return;
      setParticipants(payload.participants);
      if (payload.socketId !== s.id) stopOutgoingRing(); // someone answered
      if (userId && userId < payload.userId && payload.socketId !== s.id) {
        initiateOfferTo(payload.socketId, payload.userId).catch((e) =>
          console.warn("[GroupCallProvider] offer to new participant failed:", e)
        );
      }
    };

    const onParticipantLeft = (payload: {
      callId: string;
      socketId: string;
      participants: GroupCallParticipant[];
    }) => {
      if (payload.callId !== callIdRef.current) return;
      setParticipants(payload.participants);
      const pc = peersRef.current.get(payload.socketId);
      if (pc) {
        try {
          pc.close();
        } catch {}
        peersRef.current.delete(payload.socketId);
      }
      participantUserIdRef.current.delete(payload.socketId);
      setRemoteStreams((prev) => {
        const next = { ...prev };
        delete next[payload.socketId];
        return next;
      });
    };

    const onMediaUpdated = (payload: { callId: string; socketId: string; audioMuted: boolean; videoOff: boolean }) => {
      if (payload.callId !== callIdRef.current) return;
      setParticipants((prev) =>
        prev.map((p) =>
          p.socketId === payload.socketId
            ? { ...p, audioMuted: payload.audioMuted, videoOff: payload.videoOff }
            : p
        )
      );
    };

    const onOffer = async (payload: { callId: string; senderSocketId: string; offer: any }) => {
      if (payload.callId !== callIdRef.current) return;
      try {
        await ensureLocalStream();
        const pc = await createPeerConnection(payload.senderSocketId);
        if (payload.callId !== callIdRef.current) return;
        await pc.setRemoteDescription(new RTCSessionDescription(payload.offer));
        await flushPendingIce(payload.senderSocketId, pc);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        nsSocketRef.current?.emit("group-call:answer", {
          callId: callIdRef.current,
          targetSocketId: payload.senderSocketId,
          answer,
        });
      } catch (e) {
        console.warn("[GroupCallProvider] answering offer failed:", e);
      }
    };

    const onAnswer = async (payload: { callId: string; senderSocketId: string; answer: any }) => {
      if (payload.callId !== callIdRef.current) return;
      const pc = peersRef.current.get(payload.senderSocketId);
      if (!pc || pc.signalingState !== "have-local-offer") return;
      try {
        await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
        await flushPendingIce(payload.senderSocketId, pc);
      } catch (e) {
        console.warn("[GroupCallProvider] applying answer failed:", e);
      }
    };

    const onIce = async (payload: { callId: string; senderSocketId: string; candidate: any }) => {
      if (payload.callId !== callIdRef.current) return;
      const pc = peersRef.current.get(payload.senderSocketId);
      if (!pc || !pc.remoteDescription) {
        const queue = pendingIceRef.current.get(payload.senderSocketId) || [];
        queue.push(payload.candidate);
        pendingIceRef.current.set(payload.senderSocketId, queue);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      } catch (e) {
        console.warn("[GroupCallProvider] addIceCandidate failed:", e);
      }
    };

    const onEnded = (payload: { callId: string }) => {
      if (payload.callId !== callIdRef.current) return;
      resetToIdle();
    };

    s.on("group-call:participant-joined", onParticipantJoined);
    s.on("group-call:participant-left", onParticipantLeft);
    s.on("group-call:participant-media-updated", onMediaUpdated);
    s.on("group-call:offer", onOffer);
    s.on("group-call:answer", onAnswer);
    s.on("group-call:ice-candidate", onIce);
    s.on("group-call:ended", onEnded);

    return () => {
      s.off("group-call:participant-joined", onParticipantJoined);
      s.off("group-call:participant-left", onParticipantLeft);
      s.off("group-call:participant-media-updated", onMediaUpdated);
      s.off("group-call:offer", onOffer);
      s.off("group-call:answer", onAnswer);
      s.off("group-call:ice-candidate", onIce);
      s.off("group-call:ended", onEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nsSocket, userId, createPeerConnection, initiateOfferTo, ensureLocalStream, flushPendingIce, resetToIdle]);

  const startGroupCall = useCallback(
    async ({ familyIds: fIds, targetUserIds }: { familyIds: string[]; targetUserIds?: string[] }) => {
      if (!userId || !nsSocketRef.current) return;
      if (callIdRef.current) return; // already in a call
      // Drop a leftover incoming ring / half-started call before dialing.
      if (incomingCallIdRef.current || localStreamRef.current || peersRef.current.size) {
        resetToIdle();
      }
      try {
        await ensureLocalStream();
      } catch (e) {
        micErrorAlert(e);
        return;
      }
      startCallAudio();
      // Ringback until the first person picks up (or 45s pass).
      startOutgoingRing();
      if (outgoingRingTimerRef.current) clearTimeout(outgoingRingTimerRef.current);
      outgoingRingTimerRef.current = setTimeout(stopOutgoingRing, INCOMING_TIMEOUT_MS);
      setStatus("outgoing");
      setFamilyIds(fIds);
      router.push("/family/group-call");

      nsSocketRef.current.emit(
        "group-call:start",
        { familyIds: fIds, callerId: userId, callType: "audio", targetUserIds },
        (ack: { ok: boolean; callId?: string; participants?: GroupCallParticipant[]; message?: string }) => {
          if (!ack?.ok || !ack.callId) {
            console.warn("[GroupCallProvider] start failed:", ack?.message);
            resetToIdle();
            return;
          }
          setCallId(ack.callId);
          setStatus("active");
          setParticipants(ack.participants || []);
          reconcileRoster(ack.participants || [], nsSocketRef.current?.id);
        }
      );
    },
    [userId, ensureLocalStream, reconcileRoster, resetToIdle]
  );

  /** Enters a call that is already running. False when it is over. */
  const joinGroupCall = useCallback(
    async (joinId: string, fIds: string[]): Promise<boolean> => {
      if (!userId || !nsSocketRef.current || callIdRef.current) return false;
      try {
        await ensureLocalStream();
      } catch (e) {
        micErrorAlert(e);
        resetToIdle();
        throw e;
      }
      startCallAudio();
      setFamilyIds(fIds);

      return new Promise((resolve) => {
        nsSocketRef.current?.emit(
          "group-call:join",
          { callId: joinId, userId },
          (ack: { ok: boolean; participants?: GroupCallParticipant[]; message?: string }) => {
            if (!ack?.ok) {
              console.warn("[GroupCallProvider] join failed:", ack?.message);
              resetToIdle();
              resolve(false);
              return;
            }
            setCallId(joinId);
            setStatus("active");
            setIncomingCall(null);
            setParticipants(ack.participants || []);
            reconcileRoster(ack.participants || [], nsSocketRef.current?.id);
            resolve(true);
          }
        );
      });
    },
    [userId, ensureLocalStream, reconcileRoster, resetToIdle]
  );

  const acceptIncomingCall = useCallback(async () => {
    if (!incomingCall) return;
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    stopIncomingRing();
    await joinGroupCall(incomingCall.callId, incomingCall.familyIds).catch(() => {});
  }, [incomingCall, joinGroupCall]);

  const declineIncomingCall = useCallback(() => {
    if (incomingTimerRef.current) clearTimeout(incomingTimerRef.current);
    incomingCallIdRef.current = null;
    stopIncomingRing();
    setIncomingCall(null);
    setStatus("idle");
  }, []);

  // Namespace socket reconnected mid-call (network blip / app resumed):
  // the server dropped our old socket from the call, so re-join it.
  useEffect(() => {
    const s = nsSocket;
    if (!s || !userId) return;
    const onReconnect = () => {
      const cid = callIdRef.current;
      if (!cid) return;
      // Old peer connections point at our previous socket id — rebuild them.
      peersRef.current.forEach((pc) => {
        try {
          pc.close();
        } catch {}
      });
      peersRef.current.clear();
      setRemoteStreams({});
      s.emit("group-call:join", { callId: cid, userId }, (ack: any) => {
        if (!ack?.ok) {
          resetToIdle();
          return;
        }
        setParticipants(ack.participants || []);
        reconcileRoster(ack.participants || [], s.id);
      });
    };
    s.on("connect", onReconnect);
    return () => {
      s.off("connect", onReconnect);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nsSocket, userId, reconcileRoster, resetToIdle]);

  const leaveCall = useCallback(() => {
    if (callIdRef.current) {
      nsSocketRef.current?.emit("group-call:leave", { callId: callIdRef.current });
    }
    resetToIdle();
  }, [resetToIdle]);

  const toggleMute = useCallback(() => {
    const next = !isMuted;
    setIsMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => (t.enabled = !next));
    if (callIdRef.current) {
      nsSocketRef.current?.emit("group-call:media-state", { callId: callIdRef.current, audioMuted: next });
    }
  }, [isMuted]);

  const toggleSpeaker = useCallback(() => {
    const next = !isSpeakerOn;
    setIsSpeakerOn(next);
    try {
      InCallManager.setForceSpeakerphoneOn(next);
    } catch {}
  }, [isSpeakerOn]);

  return (
    <GroupCallContext.Provider
      value={{
        status,
        callId,
        familyIds,
        incomingCall,
        participants,
        remoteStreams,
        isMuted,
        isSpeakerOn,
        startGroupCall,
        joinGroupCall,
        acceptIncomingCall,
        declineIncomingCall,
        leaveCall,
        toggleMute,
        toggleSpeaker,
      }}
    >
      {children}
    </GroupCallContext.Provider>
  );
};
