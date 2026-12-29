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
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-3 py-2.5">
        <TouchableOpacity onPress={() => router.back()} className="p-2 w-10">
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[17px] text-text">
          Accounts
        </AppText>
        <View className="w-10" />
      </View>

      {loading ? (
        <ActivityIndicator color={tc.primary} style={{ marginTop: 40 }} />
      ) : (
        <ScrollView contentContainerClassName="p-4 pb-10">
          {accounts.length === 0 && (
            <AppText className="text-[13.5px] text-text-muted leading-[19px] mb-4">
              No saved accounts yet. Accounts you sign into on this device show
              up here.
            </AppText>
          )}

          {accounts.map((a) => {
            const isActive = a.userId === currentId;
            return (
              <View key={a.userId} className="flex-row items-center bg-card rounded-[16px] border border-border pl-3 pr-1.5 mb-2.5">
                <TouchableOpacity
                  className="flex-1 flex-row items-center gap-3 py-3"
                  activeOpacity={isActive ? 1 : 0.7}
                  onPress={() => guardedSwitch(a)}
                  disabled={isActive || !!switching}
                >
                  <Avatar
                    profilePicture={a.profilePicture}
                    avatarConfig={a.avatarConfig}
                    size={44}
                  />
                  <View className="flex-1 min-w-0">
                    <View className="flex-row items-center gap-1">
                      <AppText type="bold" className="text-[15px] text-text shrink" numberOfLines={1}>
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
                    <AppText className="text-[12.5px] text-text-muted mt-px" numberOfLines={1}>
                      {a.email}
                    </AppText>
                  </View>

                  {switching === a.userId ? (
                    <ActivityIndicator color={tc.primary} />
                  ) : isActive ? (
                    <View className="flex-row items-center gap-1 bg-primary px-[9px] py-1 rounded-[10px]">
                      <Check size={12} color="#1A1A1A" />
                      <AppText type="bold" className="text-[11px] text-[#1A1A1A]">
                        Active
                      </AppText>
                    </View>
                  ) : null}
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => guardedRemove(a)}
                  hitSlop={8}
                  className="p-2.5"
                  disabled={!!switching}
                  accessibilityLabel={`Remove ${accountDisplayName(a)}`}
                >
                  <Trash2 size={17} color={tc.danger} />
                </TouchableOpacity>
              </View>
            );
          })}

          <TouchableOpacity
            className={`flex-row items-center gap-2.5 py-[15px] px-3.5 rounded-[16px] border border-dashed border-border mt-1 ${atLimit ? "opacity-50" : ""}`}
            onPress={guardedAdd}
            disabled={!!switching}
          >
            <UserPlus size={18} color={tc.primary} />
            <AppText type="bold" className="flex-1 text-[14.5px] text-text">
              Add another account
            </AppText>
            <Plus size={16} color={tc.primary} />
          </TouchableOpacity>

          <AppText className="text-[12px] text-text-muted mt-4 leading-[17px]">
            {accounts.length} of {MAX_ACCOUNTS} accounts saved on this device.
            Each one keeps its own chats, families and notifications.
          </AppText>
        </ScrollView>
      )}

      {/* Blocking overlay — a half-finished switch must not be interactable. */}
      <Modal visible={!!switching} transparent animationType="fade">
        <View className="flex-1 bg-[rgba(0,0,0,0.45)] items-center justify-center">
          <View className="bg-card rounded-[16px] px-7 py-5.5 items-center gap-3">
            <ActivityIndicator color={tc.primary} />
            <AppText className="text-[14px] text-text">Switching account…</AppText>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
