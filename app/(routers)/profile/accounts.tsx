import React, { useCallback, useEffect, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Modal,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useSelector } from "react-redux";
import { ChevronLeft, Plus, Trash2, Check, UserPlus } from "lucide-react-native";
import { RootState } from "@/src/redux/store";
import { AppText } from "@/src/ui/AppText";
import { Avatar } from "@/src/components/Avatar";
import { VerifiedBadge } from "@/src/components/VerifiedBadge";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { makeThemedStyles } from "@/src/theme/themed";
import { appAlert } from "@/src/ui/Dialog";
import {
  MAX_ACCOUNTS,
  SavedAccount,
  accountDisplayName,
  listAccounts,
  removeAccount,
} from "@/src/services/accountStore";
import { disableWebPush } from "@/src/services/webPush";
import { switchToAccount } from "@/src/services/accountSwitch";
import { useTapGuard } from "@/src/utils/useSingleFlight";

export default function AccountsScreen() {
  const styles = useStyles();
  const tc = useTheme().colors;
  const router = useRouter();
  const currentUser = useSelector((s: RootState) => s.user.user);
  const currentId = String(currentUser?._id || "");

  const [accounts, setAccounts] = useState<SavedAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [switching, setSwitching] = useState<string | null>(null);

  const load = useCallback(() => {
    listAccounts()
      .then(setAccounts)
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const atLimit = accounts.length >= MAX_ACCOUNTS;

  // `switching` guards the slow part, but it isn't set until the user
  // confirms — these stop a double tap stacking two confirm dialogs.
  const guardedSwitch = useTapGuard((a: SavedAccount) => doSwitch(a));
  const guardedRemove = useTapGuard((a: SavedAccount) => doRemove(a));
  const guardedAdd = useTapGuard(() => addAccount());

  const doSwitch = (account: SavedAccount) => {
    if (account.userId === currentId) return;
    appAlert(
      `Switch to ${accountDisplayName(account)}?`,
      "Your current account stays signed in on this device.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Switch",
          onPress: async () => {
            setSwitching(account.userId);
            const result = await switchToAccount(account);
            setSwitching(null);
            if (!result.ok) {
              appAlert("Couldn't switch", result.message || "Please try again.");
              // An expired session is dropped from the list so the switcher
              // never offers an account it can't actually open.
              load();
              return;
            }
            router.replace("/(tabs)/home");
          },
        },
      ]
    );
  };

  const doRemove = (account: SavedAccount) => {
    const isActive = account.userId === currentId;
    appAlert(
      `Remove ${accountDisplayName(account)}?`,
      isActive
        ? "This signs you out of the account you're using right now."
        : "You'll need to sign in again to add it back.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Remove",
          style: "destructive",
          onPress: async () => {
            const next = await removeAccount(account.userId);
            setAccounts(next);
            if (!isActive) return;

            // Removing the account in use: hop to another saved account if
            // there is one, otherwise sign out to the login screen.
            const fallback = next[0];
            if (fallback) {
              setSwitching(fallback.userId);
              const result = await switchToAccount(fallback);
              setSwitching(null);
              if (result.ok) {
                router.replace("/(tabs)/home");
                return;
              }
            }
            const { removeAuthToken } = await import(
              "@/src/redux/services/secureStore"
            );
            await disableWebPush().catch(() => {});
            await removeAuthToken();
            router.replace("/(auth)/sign-in");
          },
        },
      ]
    );
  };

  const addAccount = () => {
    if (atLimit) {
      appAlert(
        "Account limit reached",
        `You can keep up to ${MAX_ACCOUNTS} accounts on this device. Remove one to add another.`
      );
      return;
    }
    // Signing in from here makes the new account active; the current one
    // stays saved, so you can switch straight back.
    router.push({
      pathname: "/(auth)/sign-in",
      params: { addAccount: "1" },
    } as any);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" style={styles.headerTitle}>
          Accounts
        </AppText>
        <View style={{ width: 40 }} />
      </View>

      {loading ? (
        <ActivityIndicator color={tc.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {accounts.length === 0 && (
            <AppText style={styles.emptyText}>
              No saved accounts yet. Accounts you sign into on this device show
              up here.
            </AppText>
          )}

          {accounts.map((a) => {
            const isActive = a.userId === currentId;
            return (
              <View key={a.userId} style={styles.row}>
                <TouchableOpacity
                  style={styles.rowMain}
                  activeOpacity={isActive ? 1 : 0.7}
                  onPress={() => guardedSwitch(a)}
                  disabled={isActive || !!switching}
                >
                  <Avatar
                    profilePicture={a.profilePicture}
                    avatarConfig={a.avatarConfig}
                    size={44}
                  />
                  <View style={styles.rowText}>
                    <View style={styles.nameLine}>
                      <AppText type="bold" style={styles.name} numberOfLines={1}>
                        {accountDisplayName(a)}
                      </AppText>
                      <VerifiedBadge
                        user={{
                          verificationStatus: a.verificationStatus,
                          verificationBadgeVisible: a.verificationBadgeVisible,
                        } as any}
                        size={13}
                      />
                    </View>
                    <AppText style={styles.email} numberOfLines={1}>
                      {a.email}
                    </AppText>
                  </View>

                  {switching === a.userId ? (
                    <ActivityIndicator color={tc.primary} />
                  ) : isActive ? (
                    <View style={styles.activePill}>
                      <Check size={12} color="#1A1A1A" />
                      <AppText type="bold" style={styles.activeText}>
                        Active
                      </AppText>
                    </View>
                  ) : null}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => guardedRemove(a)}
                  hitSlop={8}
                  style={styles.removeBtn}
                  disabled={!!switching}
                  accessibilityLabel={`Remove ${accountDisplayName(a)}`}
                >
                  <Trash2 size={17} color={tc.danger} />
                </TouchableOpacity>
              </View>
            );
          })}

          <TouchableOpacity
            style={[styles.addBtn, atLimit && { opacity: 0.5 }]}
            onPress={guardedAdd}
            disabled={!!switching}
          >
            <UserPlus size={18} color={tc.primary} />
            <AppText type="bold" style={styles.addText}>
              Add another account
            </AppText>
            <Plus size={16} color={tc.primary} />
          </TouchableOpacity>

          <AppText style={styles.footnote}>
            {accounts.length} of {MAX_ACCOUNTS} accounts saved on this device.
            Each one keeps its own chats, families and notifications.
          </AppText>
        </ScrollView>
      )}

      {/* Blocking overlay — a half-finished switch must not be interactable. */}
      <Modal visible={!!switching} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={styles.overlayCard}>
            <ActivityIndicator color={tc.primary} />
            <AppText style={styles.overlayText}>Switching account…</AppText>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  backBtn: { padding: 8, width: 40 },
  headerTitle: { fontSize: 17, color: c.text },
  emptyText: {
    fontSize: 13.5,
    color: c.textMuted,
    lineHeight: 19,
    marginBottom: 16,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: c.border,
    paddingLeft: 12,
    paddingRight: 6,
    marginBottom: 10,
  },
  rowMain: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
  },
  rowText: { flex: 1, minWidth: 0 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  name: { fontSize: 15, color: c.text, flexShrink: 1 },
  email: { fontSize: 12.5, color: c.textMuted, marginTop: 1 },
  activePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: c.primary,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 10,
  },
  activeText: { fontSize: 11, color: "#1A1A1A" },
  removeBtn: { padding: 10 },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 15,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: c.border,
    marginTop: 4,
  },
  addText: { flex: 1, fontSize: 14.5, color: c.text },
  footnote: {
    fontSize: 12,
    color: c.textMuted,
    marginTop: 16,
    lineHeight: 17,
  },
  overlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    alignItems: "center",
    justifyContent: "center",
  },
  overlayCard: {
    backgroundColor: c.card,
    borderRadius: 16,
    paddingHorizontal: 28,
    paddingVertical: 22,
    alignItems: "center",
    gap: 12,
  },
  overlayText: { fontSize: 14, color: c.text },
}));
