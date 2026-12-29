import React from "react";
import { TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { Phone, PhoneOff, Mic, MicOff, Users } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { useCall } from "@/src/contexts/CallProvider";
import { useGroupCall } from "@/src/contexts/GroupCallProvider";

const fmt = (s: number) => {
  const t = Math.max(0, Math.floor(s || 0));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/**
 * Compact (< 100px) ongoing-call bar for the top of Home. Shows the active
 * 1-1 or group call with tap-to-return, mute and hang up. Renders nothing
 * when there's no call.
 */
export function HomeCallWidget() {
  const { colors } = useTheme();
  const router = useRouter();
  const call = useCall();
  const group = useGroupCall();

  const oneToOneActive = ["ringing", "connecting", "connected"].includes(call.callStatus) && !!call.callInfo;
  const groupActive = group.status === "active" || group.status === "outgoing";

  if (!oneToOneActive && !groupActive) return null;

  if (oneToOneActive) {
    const info = call.callInfo!;
    const name = info.isCaller ? info.receiverName : info.callerName || info.receiverName;
    const statusText =
      call.callStatus === "connected"
        ? fmt(call.callDuration)
        : call.callStatus === "ringing"
        ? info.isCaller
          ? "Ringing…"
          : "Incoming call"
        : "Connecting…";
    const open = () =>
      router.push({
        pathname: "/call/audio-call" as any,
        params: {
          roomId: info.roomId,
          callerId: info.callerId,
          receiverId: info.receiverId,
          receiverName: info.receiverName,
          receiverProfilePicture: info.receiverProfilePicture ?? "",
          isCaller: String(info.isCaller),
          callType: info.callType ?? "audio",
        },
      });
    return (
      <Bar
        colors={colors}
        icon={<Phone size={16} color={colors.onColor} />}
        title={name || "Call"}
        subtitle={`${info.callType === "video" ? "Video" : "Voice"} call · ${statusText}`}
        muted={call.isMuted}
        onOpen={open}
        onMute={call.callStatus === "connected" ? call.toggleMute : undefined}
        onEnd={call.endCall}
      />
    );
  }

  const others = Math.max(0, group.participants.length - 1);
  return (
    <Bar
      colors={colors}
      icon={<Users size={16} color={colors.onColor} />}
      title="Group call"
      subtitle={group.status === "outgoing" || others === 0 ? "Ringing…" : `${others} other${others === 1 ? "" : "s"} on the call`}
      muted={group.isMuted}
      onOpen={() => router.push("/family/group-call")}
      onMute={group.toggleMute}
      onEnd={group.leaveCall}
    />
  );
}

function Bar({ colors, icon, title, subtitle, muted, onOpen, onMute, onEnd }: any) {
  return (
    <TouchableOpacity activeOpacity={0.85} onPress={onOpen} className="flex-row items-center gap-2.5 mx-3 mt-2 mb-1 px-3 py-2.5 max-h-24 rounded-[16px] bg-success/12 border border-success/35">
      <View className="w-8.5 h-8.5 rounded-[17px] bg-success items-center justify-center">{icon}</View>
      <View className="flex-1">
        <AppText type="bold" className="text-[14.5px] text-text" numberOfLines={1}>
          {title}
        </AppText>
        <AppText className="text-[12px] text-text-muted mt-px" numberOfLines={1}>
          {subtitle} · tap to return
        </AppText>
      </View>
      {onMute && (
        <TouchableOpacity hitSlop={8} onPress={onMute} className="w-9 h-9 rounded-[18px] items-center justify-center bg-card border border-border">
          {muted ? <MicOff size={17} color={colors.danger} /> : <Mic size={17} color={colors.text} />}
        </TouchableOpacity>
      )}
      <TouchableOpacity hitSlop={8} onPress={onEnd} className="w-9 h-9 rounded-[18px] items-center justify-center bg-danger border border-danger">
        <PhoneOff size={17} color={colors.onColor} />
      </TouchableOpacity>
    </TouchableOpacity>
  );
}
