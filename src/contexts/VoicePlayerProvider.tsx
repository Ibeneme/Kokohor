import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState, DeviceEventEmitter, TouchableOpacity, View } from "react-native";
import { Audio, AVPlaybackStatus } from "expo-av";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Pause, Play, X, Mic } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { useCall } from "@/src/contexts/CallProvider";
import { useGroupCall } from "@/src/contexts/GroupCallProvider";
import { MEDIA_INTERRUPT_EVENT } from "@/src/services/callSounds";
import { appAlert } from "@/src/ui/Dialog";

/**
 * Global voice-note player.
 *
 * One expo-av Sound for the whole app, so a voice note keeps playing while
 * you navigate between screens/chats, with a top mini-player banner
 * (play/pause, progress, dismiss). It stops and unloads on dismiss, on
 * completion, and the moment a call rings or starts (MEDIA_INTERRUPT_EVENT
 * from src/services/callSounds.ts); it refuses to start during a call.
 *
 *   const player = useVoicePlayer();
 *   player.toggle({ id, uri, title, subtitle });
 *   player.isPlaying(id)
 *
 * A screen that shows its own inline controls can hide the banner while
 * it's on screen: useVoicePlayerSource(`dm:${roomId}`) and pass the same
 * `sourceId` when playing.
 */

export interface VoiceTrack {
  id: string;
  uri: string;
  title?: string;
  subtitle?: string;
  /** Screen that started playback (banner hidden while that screen is focused). */
  sourceId?: string;
}

interface PlayerState {
  track: VoiceTrack | null;
  playing: boolean;
  positionMs: number;
  durationMs: number;
  loading: boolean;
}

interface VoicePlayerValue extends PlayerState {
  play: (track: VoiceTrack) => Promise<void>;
  toggle: (track: VoiceTrack) => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  stop: () => Promise<void>;
  isPlaying: (id: string) => boolean;
  registerSource: (id: string) => () => void;
}

const VoicePlayerContext = createContext<VoicePlayerValue | null>(null);

export function useVoicePlayer() {
  const ctx = useContext(VoicePlayerContext);
  if (!ctx) throw new Error("useVoicePlayer must be used within VoicePlayerProvider");
  return ctx;
}

/** While mounted+focused, hides the mini banner for tracks started from `sourceId`. */
export function useVoicePlayerSource(sourceId?: string) {
  const { registerSource } = useVoicePlayer();
  useEffect(() => {
    if (!sourceId) return;
    return registerSource(sourceId);
  }, [sourceId, registerSource]);
}

const fmt = (ms: number) => {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

const INITIAL: PlayerState = { track: null, playing: false, positionMs: 0, durationMs: 0, loading: false };

export function VoicePlayerProvider({ children }: { children: React.ReactNode }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { callStatus } = useCall();
  const { status: groupStatus } = useGroupCall();
  const inCall = (callStatus !== "idle" && callStatus !== "ended") || groupStatus !== "idle";

  const soundRef = useRef<Audio.Sound | null>(null);
  const loadSeq = useRef(0);
  const [state, setState] = useState<PlayerState>(INITIAL);
  const [sources, setSources] = useState<string[]>([]);

  const unload = useCallback(async () => {
    const s = soundRef.current;
    soundRef.current = null;
    if (s) {
      try {
        s.setOnPlaybackStatusUpdate(null);
        await s.stopAsync();
      } catch {}
      try {
        await s.unloadAsync();
      } catch {}
    }
  }, []);

  const stop = useCallback(async () => {
    loadSeq.current += 1; // cancels any in-flight load
    await unload();
    setState(INITIAL);
  }, [unload]);

  const onStatus = useCallback(
    (st: AVPlaybackStatus) => {
      if (!st.isLoaded) {
        if ((st as any).error) {
          console.warn("[VoicePlayer] playback error:", (st as any).error);
          stop();
        }
        return;
      }
      if (st.didJustFinish) {
        stop();
        return;
      }
      setState((prev) =>
        prev.track
          ? {
              ...prev,
              playing: st.isPlaying,
              positionMs: st.positionMillis || 0,
              durationMs: st.durationMillis || prev.durationMs,
              loading: false,
            }
          : prev
      );
    },
    [stop]
  );

  const play = useCallback(
    async (track: VoiceTrack) => {
      if (!track?.uri) return;
      if (inCall) {
        appAlert("On a call", "Voice notes can't play during a call.");
        return;
      }
      const seq = ++loadSeq.current;
      await unload();
      setState({ track, playing: false, positionMs: 0, durationMs: 0, loading: true });
      try {
        await Audio.setAudioModeAsync({
          playsInSilentModeIOS: true,
          staysActiveInBackground: false,
          shouldDuckAndroid: true,
          playThroughEarpieceAndroid: false,
        });
        const { sound } = await Audio.Sound.createAsync(
          { uri: track.uri },
          { shouldPlay: true, progressUpdateIntervalMillis: 400 },
          onStatus
        );
        if (seq !== loadSeq.current) {
          // Superseded (another note tapped / dismissed) while loading.
          sound.unloadAsync().catch(() => {});
          return;
        }
        soundRef.current = sound;
      } catch (e) {
        console.warn("[VoicePlayer] failed to load:", e);
        if (seq === loadSeq.current) setState(INITIAL);
      }
    },
    [inCall, unload, onStatus]
  );

  const pause = useCallback(async () => {
    try {
      await soundRef.current?.pauseAsync();
    } catch {}
  }, []);

  const resume = useCallback(async () => {
    if (inCall) return;
    try {
      await soundRef.current?.playAsync();
    } catch {}
  }, [inCall]);

  const toggle = useCallback(
    async (track: VoiceTrack) => {
      if (state.track?.id === track.id && soundRef.current) {
        if (state.playing) await pause();
        else await resume();
        return;
      }
      await play(track);
    },
    [state.track?.id, state.playing, pause, resume, play]
  );

  // Calls take over the audio: stop any voice note immediately.
  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(MEDIA_INTERRUPT_EVENT, () => {
      stop();
    });
    return () => sub.remove();
  }, [stop]);

  useEffect(() => {
    if (inCall && state.track) stop();
  }, [inCall, state.track, stop]);

  // Pause (don't keep the mic/speaker session) when the app goes to background.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active") pause();
    });
    return () => sub.remove();
  }, [pause]);

  useEffect(() => () => void unload(), [unload]);

  const registerSource = useCallback((id: string) => {
    setSources((prev) => [...prev, id]);
    return () =>
      setSources((prev) => {
        const i = prev.indexOf(id);
        if (i === -1) return prev;
        const next = [...prev];
        next.splice(i, 1);
        return next;
      });
  }, []);

  const value = useMemo<VoicePlayerValue>(
    () => ({
      ...state,
      play,
      toggle,
      pause,
      resume,
      stop,
      registerSource,
      isPlaying: (id: string) => state.track?.id === id && state.playing,
    }),
    [state, play, toggle, pause, resume, stop, registerSource]
  );

  const track = state.track;
  const showBanner = !!track && !(track.sourceId && sources.includes(track.sourceId));
  const progress = state.durationMs > 0 ? Math.min(1, state.positionMs / state.durationMs) : 0;

  return (
    <VoicePlayerContext.Provider value={value}>
      {children}
      {showBanner && (
        <View pointerEvents="box-none" style={[styles.wrap, { top: insets.top + 6 }]}>
          <View style={styles.bar}>
            <View style={styles.icon}>
              <Mic size={16} color={colors.primaryText} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={styles.title} numberOfLines={1}>
                {track!.title || "Voice note"}
              </AppText>
              <AppText style={styles.sub} numberOfLines={1}>
                {state.loading
                  ? "Loading…"
                  : `${track!.subtitle ? `${track!.subtitle} · ` : ""}${fmt(state.positionMs)} / ${fmt(state.durationMs)}`}
              </AppText>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${progress * 100}%` }]} />
              </View>
            </View>
            <TouchableOpacity
              hitSlop={8}
              style={styles.btn}
              disabled={state.loading}
              onPress={() => (state.playing ? pause() : resume())}
            >
              {state.playing ? <Pause size={18} color={colors.text} /> : <Play size={18} color={colors.text} />}
            </TouchableOpacity>
            <TouchableOpacity hitSlop={8} style={styles.btn} onPress={stop}>
              <X size={18} color={colors.textMuted} />
            </TouchableOpacity>
          </View>
        </View>
      )}
    </VoicePlayerContext.Provider>
  );
}

const useStyles = makeThemedStyles((c) => ({
  wrap: { position: "absolute", left: 10, right: 10, zIndex: 9000, elevation: 25 },
  bar: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 16,
    backgroundColor: c.modalBackground,
    borderWidth: 1,
    borderColor: c.border,
    shadowColor: c.shadow,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 10,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 13.5, color: c.text },
  sub: { fontSize: 11.5, color: c.textMuted, marginTop: 1 },
  track: { height: 3, borderRadius: 2, backgroundColor: c.border, marginTop: 5, overflow: "hidden" },
  fill: { height: 3, backgroundColor: c.primary },
  btn: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: c.surfaceAlt },
}));
