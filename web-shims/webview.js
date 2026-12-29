// Browser stand-in for react-native-webview (used for YouTube embeds).
import React from "react";
import { StyleSheet } from "react-native";

export const WebView = ({ source, style }) => (
  <iframe
    src={source?.uri}
    title="Embedded page"
    allow="autoplay; fullscreen; picture-in-picture"
    allowFullScreen
    style={{ border: 0, flex: 1, width: "100%", ...StyleSheet.flatten(style) }}
  />
);
export default WebView;
