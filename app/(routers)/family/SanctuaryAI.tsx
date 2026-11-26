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

import { makeThemedStyles, makeThemedPalette } from "@/src/theme/themed";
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
  const styles = useStyles();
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
    <SafeAreaView style={styles.container}>
      {/* HEADER */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
          <ChevronLeft size={22} />
        </TouchableOpacity>

        <View style={{ flex: 1, alignItems: "center" }}>
          <AppText type="bold">AI Chat</AppText>
          {/* <AppText style={{ fontSize: 12 }}>{familyName}</AppText> */}
        </View>

        <TouchableOpacity
          onPress={() => dispatch(clearAiChat())}
          style={styles.iconBtn}
        >
          <Trash2 size={20} />
        </TouchableOpacity>
      </View>

      {/* CREDITS */}
      <View style={styles.credits}>
        <Zap size={14} color={tc.primaryDark} />
        <AppText style={{ fontSize: 13 }}>
          {remaining} / {limit} chats left today
        </AppText>
      </View>

      {/* CHAT */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <View style={{ flex: 1 }}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={{ padding: 16, paddingBottom: 120 }}
            keyboardShouldPersistTaps="handled"
          >
            {messages.length === 0 && (
              <View style={styles.empty}>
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
                  style={[styles.row, isUser ? styles.userRow : styles.aiRow]}
                >
                  {!isUser && (
                    <View style={styles.avatar}>
                      <Sparkles size={12} />
                    </View>
                  )}

                  <View
                    style={[
                      styles.bubble,
                      isUser ? styles.userBubble : styles.aiBubble,
                    ]}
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
              <View style={styles.row}>
                <View style={styles.avatar}>
                  <Sparkles size={12} />
                </View>
                <Animated.View style={[styles.bubble, { opacity: pulse }]}>
                  <AppText>Thinking...</AppText>
                </Animated.View>
              </View>
            )}
          </ScrollView>

          {/* LIMIT */}
          {limitReached && (
            <View style={styles.limit}>
              <AppText type="bold">Limit reached</AppText>
              <AppText style={{ fontSize: 12 }}>Come back tomorrow</AppText>
            </View>
          )}

          {/* INPUT */}
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              placeholder={
                limitReached ? "Daily limit reached..." : "Ask something..."
              }
              editable={!asking && !limitReached}
              multiline
            />

            <TouchableOpacity
              style={[
                styles.send,
                (!input.trim() || asking || limitReached) && { opacity: 0.4 },
              ]}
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

const useStyles = makeThemedStyles((c) => {
  const { COLORS } = buildPalette(c);
  return {
  container: { flex: 1, backgroundColor: c.background },

  header: {
    flexDirection: "row",
    alignItems: "center",
    padding: 12,
  },

  iconBtn: {
    width: 40,
    height: 40,
    justifyContent: "center",
    alignItems: "center",
  },

  credits: {
    flexDirection: "row",
    gap: 6,
    paddingHorizontal: 12,
    paddingBottom: 6,
  },

  empty: {
    alignItems: "center",
    marginTop: 80,
    gap: 8,
  },

  row: {
    flexDirection: "row",
    marginBottom: 14,
    maxWidth: "85%",
  },

  userRow: {
    alignSelf: "flex-end",
  },

  aiRow: {
    alignSelf: "flex-start",
  },

  avatar: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: c.primarySoft,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 6,
  },

  bubble: {
    padding: 12,
    borderRadius: 16,
    backgroundColor: c.card,
  },

  userBubble: {
    backgroundColor: c.chatBubbleMine,
  },

  aiBubble: {
    borderWidth: 1,
    borderColor: c.border,
  },

  limit: {
    margin: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: c.primarySoft,
    alignItems: "center",
  },

  inputWrap: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    backgroundColor: c.card,
  },

  input: {
    flex: 1,
    backgroundColor: c.surfaceAlt,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxHeight: 100,
  },

  send: {
    marginLeft: 10,
    backgroundColor: c.primary,
    padding: 12,
    borderRadius: 14,
  },
};
});
