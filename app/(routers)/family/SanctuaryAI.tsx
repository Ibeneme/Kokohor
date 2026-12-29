import React, { useState, useRef, useEffect } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Animated,
  Keyboard,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDispatch, useSelector } from "react-redux";
import { ChevronLeft, Sparkles, Send, Trash2, Zap } from "lucide-react-native";

import { AppText } from "@/src/ui/AppText";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  askAi,
  addUserMessage,
  clearAiChat,
  clearAiError,
  setCredits,
  setLimitReached,
} from "@/src/redux/slices/aiSlice";

import { makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";
const buildPalette = (c: ThemeColors) => ({
  COLORS: {
    primary: c.primary,
    black: c.text,
    background: c.background,
    surface: c.card,
    muted: c.placeholder,
  },
});
const usePalette = makeThemedPalette(buildPalette);

const SanctuaryAI = () => {
  const tc = useTheme().colors;

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { familyId, familyData } = useLocalSearchParams();

  const { messages, asking, credits, limitReached } = useSelector(
    (state: RootState) => state.ai
  );

  const [input, setInput] = useState("");
  const scrollRef = useRef<ScrollView>(null);
  const pulse = useRef(new Animated.Value(0.5)).current;

  // ANIMATION
  useEffect(() => {
    if (asking) {
      Animated.loop(
        Animated.sequence([
          Animated.timing(pulse, {
            toValue: 1,
            duration: 600,
            useNativeDriver: true,
          }),
          Animated.timing(pulse, {
            toValue: 0.5,
            duration: 600,
            useNativeDriver: true,
          }),
        ])
      ).start();
    }
  }, [asking]);

  // AUTO SCROLL
  useEffect(() => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated: true });
    }, 80);
  }, [messages, asking]);

  const familyName = (() => {
    try {
      if (familyData) {
        const parsed = JSON.parse(familyData as string);
        return parsed?.family?.familyName || "this circle";
      }
    } catch {}
    return "this circle";
  })();

  // SEND
  const handleSend = async () => {
    const question = input.trim();

    console.log("📤 Sending:", question);

    if (!question || asking || limitReached) {
      console.log("🚫 Blocked send");
      return;
    }

    Keyboard.dismiss();
    setInput("");

    dispatch(clearAiError());
    dispatch(addUserMessage(question));

    try {
      const res = await dispatch(
        askAi({ familyId: familyId as string, question })
      ).unwrap();

      console.log("📥 API RESPONSE:", res);

      if (res?.remaining !== undefined && res?.limit !== undefined) {
        console.log("🔥 Updating credits:", res.remaining, res.limit);

        dispatch(
          setCredits({
            remaining: res.remaining,
            limit: res.limit,
          })
        );

        if (res.remaining <= 0) {
          console.log("🚫 LIMIT HIT");
          dispatch(setLimitReached(true));
        }
      }
    } catch (err: any) {
      console.log("❌ SEND ERROR:", err);

      if (err?.limitReached) {
        console.log("🚫 LIMIT FROM SERVER");
        dispatch(setLimitReached(true));
      }
    }
  };

  const remaining = credits?.remaining ?? 0;
  const limit = credits?.limit ?? 0;

  return (
    <SafeAreaView className="flex-1 bg-background">
      {/* HEADER */}
      <View className="flex-row items-center p-3">
        <TouchableOpacity onPress={() => router.back()} className="w-10 h-10 justify-center items-center">
          <ChevronLeft size={22} />
        </TouchableOpacity>

        <View className="flex-1 items-center">
          <AppText type="bold">AI Chat</AppText>
          {/* <AppText style={{ fontSize: 12 }}>{familyName}</AppText> */}
        </View>

        <TouchableOpacity
          onPress={() => dispatch(clearAiChat())}
          className="w-10 h-10 justify-center items-center"
        >
          <Trash2 size={20} />
        </TouchableOpacity>
      </View>

      {/* CREDITS */}
      <View className="flex-row gap-1.5 px-3 pb-1.5">
        <Zap size={14} color={tc.primaryDark} />
        <AppText className="text-[13px]">
          {remaining} / {limit} chats left today
        </AppText>
      </View>

      {/* CHAT */}
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View className="flex-1">
          <ScrollView
            ref={scrollRef}
            contentContainerClassName="p-4 pb-30"
            keyboardShouldPersistTaps="handled"
          >
            {messages.length === 0 && (
              <View className="items-center mt-20 gap-2">
                <Sparkles size={30} />
                <AppText type="bold">Ask anything</AppText>
                <AppText style={{ color: tc.textMuted }}>
                  I know everything about {familyName}
                </AppText>
              </View>
            )}

            {messages.map((msg) => {
              const isUser = msg.role === "user";

              return (
                <View
                  key={msg.id}
                  className={`flex-row mb-3.5 max-w-[85%] ${isUser ? "self-end" : "self-start"}`}
                >
                  {!isUser && (
                    <View className="w-6.5 h-6.5 rounded-[8px] bg-primary-soft justify-center items-center mr-1.5">
                      <Sparkles size={12} />
                    </View>
                  )}

                  <View
                    className={`p-3 rounded-[16px] ${isUser ? "bg-chat-bubble-mine" : "bg-card"} ${isUser ? "" : "border border-border"}`}
                  >
                    <AppText
                      style={{
                        color: isUser ? tc.chatBubbleMineText : tc.text,
                      }}
                    >
                      {msg.content}
                    </AppText>
                  </View>
                </View>
              );
            })}

            {asking && (
              <View className="flex-row mb-3.5 max-w-[85%]">
                <View className="w-6.5 h-6.5 rounded-[8px] bg-primary-soft justify-center items-center mr-1.5">
                  <Sparkles size={12} />
                </View>
                <Animated.View className="p-3 rounded-[16px] bg-card" style={{ opacity: pulse }}>
                  <AppText>Thinking...</AppText>
                </Animated.View>
              </View>
            )}
          </ScrollView>

          {/* LIMIT */}
          {limitReached && (
            <View className="m-3 p-3 rounded-[12px] bg-primary-soft items-center">
              <AppText type="bold">Limit reached</AppText>
              <AppText className="text-[12px]">Come back tomorrow</AppText>
            </View>
          )}

          {/* INPUT */}
          <View className="flex-row items-center p-2.5 bg-card">
            <TextInput
              className="flex-1 bg-surface-alt rounded-[20px] px-3.5 py-2.5 max-h-25"
              value={input}
              onChangeText={setInput}
              placeholder={
                limitReached ? "Daily limit reached..." : "Ask something..."
              }
              editable={!asking && !limitReached}
              multiline
            />

            <TouchableOpacity
              className={`ml-2.5 bg-primary p-3 rounded-[14px] ${(!input.trim() || asking || limitReached) ? "opacity-40" : ""}`}
              onPress={handleSend}
              disabled={!input.trim() || asking || limitReached}
            >
              {asking ? <ActivityIndicator /> : <Send size={18} />}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

export default SanctuaryAI;
