// Browser stand-in for @livekit/react-native-webrtc (see metro.config.js).
import React, { useEffect, useRef } from "react";
import { StyleSheet } from "react-native";

export const mediaDevices = globalThis.navigator?.mediaDevices;
export const MediaStream = globalThis.MediaStream;
export const MediaStreamTrack = globalThis.MediaStreamTrack;
export const RTCIceCandidate = globalThis.RTCIceCandidate;
export const RTCSessionDescription = globalThis.RTCSessionDescription;
export const audioDeviceModuleEvents = { setupListeners() {} };

// RTCView is given a URL string, so keep the stream each URL stands for.
const streams = new Map();
if (MediaStream && !MediaStream.prototype.toURL) {
  MediaStream.prototype.toURL = function () {
    streams.set(this.id, new WeakRef(this));
    return this.id;
  };
}
// Phones flip cameras in place; browsers have no equivalent.
if (MediaStreamTrack && !MediaStreamTrack.prototype._switchCamera) {
  MediaStreamTrack.prototype._switchCamera = () => {};
}

// Native WebRTC plays remote audio by itself; a browser needs an <audio>.
class PeerConnection extends (globalThis.RTCPeerConnection || Object) {
  constructor(config) {
    super(config);
    const players = new Set();
    this.addEventListener("track", ({ track }) => {
      if (track.kind !== "audio") return;
      const el = new Audio();
      el.srcObject = new MediaStream([track]);
      // Sound can be refused until the page is touched: retry on the next tap.
      el.play().catch(() =>
        addEventListener("pointerdown", () => el.srcObject && el.play().catch(() => {}), { once: true })
      );
      players.add(el);
    });
    this.stopPlayers = () => {
      players.forEach((el) => {
        el.pause();
        el.srcObject = null;
      });
      players.clear();
    };
  }
  close() {
    this.stopPlayers();
    super.close();
  }
}
export const RTCPeerConnection = PeerConnection;

export function RTCView({ streamURL, style, objectFit = "cover", mirror }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return;
    ref.current.srcObject = streams.get(streamURL)?.deref() ?? null;
    ref.current.play().catch(() => {});
  }, [streamURL]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted // sound comes from the peer connection's own player
      style={{
        ...StyleSheet.flatten(style),
        objectFit,
        transform: mirror ? "scaleX(-1)" : undefined,
      }}
    />
  );
}
