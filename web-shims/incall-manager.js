// Browser stand-in for react-native-incall-manager: rings, and leaves audio
// routing (speaker / earpiece / screen) to the browser.
import { Asset } from "expo-asset";

let ringer = null;
const stop = () => {
  ringer?.pause();
  ringer = null;
};
const ring = (volume) => {
  stop();
  ringer = new Audio(Asset.fromModule(require("../assets/sounds/ringtone.mp3")).uri);
  ringer.loop = true;
  ringer.volume = volume;
  // Browsers block sound until the page has been clicked once.
  ringer.play().catch(() => {});
};
const noop = () => {};

export default {
  start: noop,
  stop,
  startRingtone: () => ring(1),
  stopRingtone: stop,
  startRingback: () => ring(0.3),
  stopRingback: stop,
  setKeepScreenOn: noop,
  setSpeakerphoneOn: noop,
  setForceSpeakerphoneOn: noop,
};
