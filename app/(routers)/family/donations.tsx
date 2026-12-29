import { fullName } from "@/src/utils/personName";
import React, { useEffect, useState, useCallback } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  RefreshControl,
  ScrollView,
  Image,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { SelectModal } from "@/src/ui/Select";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import {
  Plus,
  Edit,
  X,
  ArrowLeft,
  Heart,
  ChevronRight,
  ShieldCheck,
  Upload,
  User as UserIcon,
  ChevronDown,
  ClipboardList,
  CheckCircle2,
  Calendar,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  getFamilyCampaigns,
  createCampaign,
  updateCampaign,
  contributeToCampaign,
} from "@/src/redux/slices/donationSlice";
import { fetchUserProfile } from "@/src/redux/slices/userSlice";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
const CURRENCIES = [
  { code: "NGN", symbol: "₦", flag: "🇳🇬", rate: 1 },
  { code: "USD", symbol: "$", flag: "🇺🇸", rate: 1400 },
  { code: "GBP", symbol: "£", flag: "🇬🇧", rate: 1800 },
  { code: "EUR", symbol: "€", flag: "🇪🇺", rate: 1550 },
];

const formatCreatedDate = (dateString?: string) => {
  if (!dateString) return null;
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return null;

    const day = date.getDate();
    const month = date.toLocaleString("en-US", { month: "short" });
    const year = date.getFullYear();

    let hours = date.getHours();
    const minutes = date.getMinutes().toString().padStart(2, "0");
    const ampm = hours >= 12 ? "pm" : "am";
    hours = hours % 12 || 12;

    return `${day} ${month} ${year} • ${hours}:${minutes}${ampm}`;
  } catch {
    return null;
  }
};

const DonationCampaignPage = () => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const { familyId, familyName, isOwner } = useLocalSearchParams<{
    familyId: string;
    familyName: string;
    isOwner: any;
  }>();
  const dispatch = useDispatch<AppDispatch>();

  const { campaigns = [] } = useSelector(
    (state: RootState) => state.donations || {}
  );
  const { user } = useSelector((state: RootState) => state.user);

  const [isLoading, setIsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [activeTab, setActiveTab] = useState<"all" | "created">("all");
  const [campaignModalVisible, setCampaignModalVisible] = useState(false);
  const [donateModalVisible, setDonateModalVisible] = useState(false);
  const [currencyModalVisible, setCurrencyModalVisible] = useState(false);
  const [currency, setCurrency] = useState(CURRENCIES[0]);

  const [editingItem, setEditingItem] = useState<any>(null);
  const [selectedCampaign, setSelectedCampaign] = useState<any>(null);
  const [title, setTitle] = useState("");
  const [purpose, setPurpose] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [minimumDonation, setMinimumDonation] = useState("1000");
  const [bankName, setBankName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [accountName, setAccountName] = useState("");
  const [donationAmount, setDonationAmount] = useState("");
  const [paymentProof, setPaymentProof] = useState<any>(null);
  const [displayPreference, setDisplayPreference] = useState<
    "NAMED" | "ANONYMOUS"
  >("NAMED");

  useEffect(() => {
    if (isLoading) {
      setCampaignModalVisible(false);
      setDonateModalVisible(false);
      setCurrencyModalVisible(false);
    }
  }, [isLoading]);

  useEffect(() => {
    dispatch(fetchUserProfile());
    if (familyId) {
      setIsLoading(true);
      dispatch(getFamilyCampaigns(familyId)).finally(() => setIsLoading(false));
    }
  }, [dispatch, familyId]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    dispatch(getFamilyCampaigns(familyId as string)).finally(() =>
      setRefreshing(false)
    );
  }, [familyId, dispatch]);

  const convertToNaira = (value: string) => {
    const num = parseFloat(value) || 0;
    return num * currency.rate;
  };

  const convertFromNaira = (nairaValue: number) => {
    return nairaValue / currency.rate;
  };

  const formatDisplay = (value: number) => {
    const converted = convertFromNaira(value || 0);
    return `${currency.symbol}${converted.toLocaleString(undefined, {
      maximumFractionDigits: currency.code === "NGN" ? 0 : 2,
      minimumFractionDigits: currency.code === "NGN" ? 0 : 2,
    })}`;
  };

  const filteredCampaigns = campaigns.filter((c: any) =>
    activeTab === "all" ? true : c.createdBy?._id === user?._id
  );

  const pickImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      quality: 0.6,
    });
    if (!result.canceled) {
      setPaymentProof(result.assets[0]);
    }
  };

  const handleSaveCampaign = async () => {
    if (!title || !targetAmount || !bankName || !accountNumber) {
      appAlert("Error", "Required fields missing.");
      return;
    }

    const targetInNaira = convertToNaira(targetAmount);
    const minInNaira = convertToNaira(minimumDonation);
    const alreadyRaised = Number(editingItem?.totalRaised) || 0;

    if (targetInNaira <= alreadyRaised) {
      appAlert(
        "Invalid Target",
        `Target amount must be greater than the amount already raised (${formatDisplay(
          alreadyRaised
        )}).`
      );
      return;
    }

    if (minInNaira <= 0) {
      appAlert("Error", "Minimum donation must be greater than 0.");
      return;
    }

    setIsLoading(true);

    const campaignData = {
      title,
      purpose,
      targetAmount: targetInNaira,
      minimumDonation: minInNaira,
      accountDetails: { bankName, accountNumber, accountName },
      deadline: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    };

    try {
      if (editingItem) {
        await dispatch(
          updateCampaign({ campaignId: editingItem._id, data: campaignData })
        ).unwrap();
      } else {
        await dispatch(
          createCampaign({ familyId: familyId!, data: campaignData })
        ).unwrap();
      }
      onRefresh();
    } catch (err: any) {
      appAlert(
        "Error",
        typeof err === "string" ? err : err?.message || "Error"
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleManualContribute = async () => {
    if (
      (selectedCampaign?.totalRaised || 0) >=
      (selectedCampaign?.targetAmount || 0)
    ) {
      appAlert("Closed", "This campaign has already reached its goal.");
      setDonateModalVisible(false);
      return;
    }

    if (!donationAmount || !paymentProof) {
      appAlert("Error", "Missing amount or proof.");
      return;
    }

    const amountInNaira = convertToNaira(donationAmount);
    const minRequired = selectedCampaign?.minimumDonation || 0;

    if (amountInNaira < minRequired) {
      appAlert(
        "Below Minimum",
        `Minimum contribution is ${formatDisplay(minRequired)}`
      );
      return;
    }

    setIsLoading(true);

    const formData = new FormData();
    formData.append("amountSent", amountInNaira.toString());
    formData.append("displayPreference", displayPreference);
    // @ts-ignore
    formData.append("paymentProof", {
      uri: paymentProof.uri,
      type: "image/jpeg",
      name: "proof.jpg",
    });

    try {
      await dispatch(
        contributeToCampaign({ campaignId: selectedCampaign._id, formData })
      ).unwrap();
      setPaymentProof(null);
      setDonationAmount("");
      appAlert("Success", "Contribution submitted!");
      onRefresh();
    } catch (err: any) {
      appAlert(
        "Error",
        typeof err === "string" ? err : err?.message || "Something went wrong"
      );
    } finally {
      setIsLoading(false);
    }
  };

  const openCampaignModal = (item?: any) => {
    if (item) {
      setEditingItem(item);
      setTitle(item.title);
      setPurpose(item.purpose);
      setTargetAmount(convertFromNaira(item.targetAmount).toString());
      setMinimumDonation(convertFromNaira(item.minimumDonation).toString());
      setBankName(item.accountDetails?.bankName);
      setAccountNumber(item.accountDetails?.accountNumber);
      setAccountName(item.accountDetails?.accountName);
    } else {
      setEditingItem(null);
      setTitle("");
      setPurpose("");
      setTargetAmount("");
      setMinimumDonation(convertFromNaira(1000).toString());
      setBankName("");
      setAccountNumber("");
      setAccountName("");
    }
    setCampaignModalVisible(true);
  };

  const renderItem = ({ item }: { item: any }) => {
    const totalRaised = Number(item.totalRaised) || 0;
    const target = Number(item.targetAmount) || 1;

    const rawProgress = target > 0 ? totalRaised / target : 0;
    const progress = Math.min(Math.max(rawProgress, 0), 1);
    const isGoalReached = totalRaised >= target;
    const remaining = Math.max(target - totalRaised, 0);

    const getProgressLabel = () => {
      if (isGoalReached) return "100% (Completed)";
      const pct = progress * 100;
      if (pct === 0) return "0%";
      if (pct < 0.0001) return `${pct.toFixed(8)}%`;
      if (pct < 0.01) return `${pct.toFixed(4)}%`;
      if (pct < 1) return `${pct.toFixed(2)}%`;
      return `${Math.round(pct)}%`;
    };

    const createdAtDisplay = formatCreatedDate(
      item.createdAt || item.created_at || item.dateCreated
    );

    return (
      <View className="rounded-[12px] p-4 mb-3 border bg-card border-border">
        <View className="flex-row justify-between items-start mb-2.5">
          <View className="flex-row items-center flex-1 gap-2.5">
            <View
              className="w-8 h-8 rounded-[16px] bg-danger-soft justify-center items-center border border-danger-soft"
              style={[isGoalReached && { backgroundColor: tc.surfaceAlt }]}
            >
              <Heart
                size={15}
                color={isGoalReached ? tc.placeholder : tc.danger}
                fill={isGoalReached ? tc.skeleton : tc.danger}
              />
            </View>
            <View className="flex-1">
              <AppText type="bold" className="text-[15px] text-text mb-0.5">
                {item.title}
              </AppText>
              <View className="flex-row items-center gap-1">
                <UserIcon size={11} color={tc.placeholder} />
                <AppText className="text-[10px] text-placeholder">
                  {item.createdBy?._id === user?._id
                    ? "You"
                    : fullName(item.createdBy, "Member")}
                </AppText>
                {createdAtDisplay && (
                  <>
                    <AppText className="text-[10px] text-placeholder mx-0.5">•</AppText>
                    <Calendar size={11} color={tc.placeholder} />
                    <AppText className="text-[10px] text-placeholder">
                      {createdAtDisplay}
                    </AppText>
                  </>
                )}
              </View>
            </View>
          </View>

          <View className="flex-row items-center gap-2">
            {isOwner && (
              <TouchableOpacity
                className="p-1"
                onPress={() =>
                  router.push({
                    pathname: "/family/verification-list",
                    params: {
                      familyId,
                      campaignId: item._id,
                      title: item.title,
                      isOwner: isOwner,
                    },
                  })
                }
              >
                <ClipboardList size={18} color={tc.warning} />
              </TouchableOpacity>
            )}
            {isOwner === true && (
              <TouchableOpacity
                className="p-1"
                onPress={() => openCampaignModal(item)}
              >
                <Edit size={18} color={tc.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <AppText className="text-[13px] text-text-secondary leading-[18px] mb-3.5" numberOfLines={2}>
          {item.purpose}
        </AppText>

        {/* ========== PROGRESS SECTION ========== */}
        <View className="mb-3.5">
          <View className="flex-row justify-between mb-1.5">
            <AppText className="text-[11px] text-text-muted">Goal Progress</AppText>
            <AppText
              type="bold"
              className="text-[11px]"
              style={{ color: isGoalReached ? tc.success : tc.text }}
            >
              {getProgressLabel()}
            </AppText>
          </View>

          <View className="h-1.5 bg-surface-alt rounded-[3px] overflow-hidden border border-border">
            <View
              className="h-full"
              style={{
                  width: `${progress * 100}%`,
                  backgroundColor: isGoalReached ? tc.success : tc.primary,
                }}
            />
          </View>
        </View>

        {/* ========== AMOUNTS TABLE GRID ========== */}
        <View className="flex-row bg-card rounded-[8px] border border-border py-2.5 mb-3">
          <View className="flex-1 items-center px-1">
            <AppText className="text-[10px] text-text-muted mb-0.5 uppercase">Target</AppText>
            <AppText type="bold" className="text-[12px] text-text text-center">
              {formatDisplay(target)}
            </AppText>
          </View>

          <View className="w-px bg-surface-alt" />

          <View className="flex-1 items-center px-1">
            <AppText className="text-[10px] text-text-muted mb-0.5 uppercase">Raised</AppText>
            <AppText
              type="bold"
              className="text-[12px] text-text text-center"
              style={{ color: tc.success }}
            >
              {formatDisplay(totalRaised)}
            </AppText>
          </View>

          <View className="w-px bg-surface-alt" />

          <View className="flex-1 items-center px-1">
            <AppText className="text-[10px] text-text-muted mb-0.5 uppercase">Remaining</AppText>
            <AppText
              type="bold"
              className="text-[12px] text-text text-center"
              style={{ color: isGoalReached ? tc.success : tc.danger }}
            >
              {isGoalReached ? "0" : formatDisplay(remaining)}
            </AppText>
          </View>
        </View>

        {/* ========== FOOTER / ACTION BUTTON ========== */}
        <View className="flex-row justify-end items-center pt-2.5 border-t border-t-border">
          {isGoalReached ? (
            <View className="bg-success-soft py-1.5 px-2.5 rounded-[8px] flex-row items-center gap-1 border border-success-soft">
              <CheckCircle2 size={14} color={tc.success} />
              <AppText type="bold" className="text-success text-[12px]">
                Goal Met
              </AppText>
            </View>
          ) : (
            <TouchableOpacity
              className="bg-danger py-2 px-3 rounded-[8px] flex-row items-center gap-1.5"
              onPress={() => {
                setSelectedCampaign(item);
                setDonateModalVisible(true);
              }}
            >
              <AppText type="bold" className="text-white text-[12px]">
                Contribute Now
              </AppText>
              <ChevronRight size={14} color="#FFF" />
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  return (
    <View className="flex-1" style={{ backgroundColor: tc.surfaceAlt }}>
      {isLoading && (
        <View style={styles.loadingOverlay}>
          <View className="bg-card p-6 rounded-[12px] items-center border border-border">
            <ActivityIndicator size="large" color={tc.primary} />
            <AppText type="bold" className="mt-3" style={{ color: tc.text }}>
              Loading...
            </AppText>
          </View>
        </View>
      )}

      <SafeAreaView className="flex-1 bg-surface">
        <View className="flex-row items-center justify-between px-4 py-3 bg-background border-b border-b-border">
          <TouchableOpacity
            onPress={() => router.back()}
            className="p-1"
          >
            <ArrowLeft size={22} color={tc.text} />
          </TouchableOpacity>
          <View className="items-center flex-1 mx-2.5">
            <AppText type="bold" className="text-[16px] text-text">
              Donations
            </AppText>
            <AppText className="text-[11px] text-text-muted mt-px" numberOfLines={1}>
              {familyName}
            </AppText>
          </View>
          <TouchableOpacity
            className="flex-row items-center bg-card px-2.5 py-1.5 rounded-[8px] border border-border gap-1"
            onPress={() => setCurrencyModalVisible(true)}
          >
            <AppText className="text-[16px]">{currency.flag}</AppText>
            <ChevronDown size={12} color={tc.textSecondary} />
          </TouchableOpacity>
        </View>

        <View className="flex-row bg-card p-1 mx-4 mt-3 rounded-[10px] border border-border">
          {["all", "created"].map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setActiveTab(t as any)}
              className={`flex-1 py-2 items-center rounded-[8px] ${activeTab === t ? "bg-text" : ""}`}
            >
              <AppText
                type="bold"
                className={`text-[12px] ${activeTab === t ? "text-background" : "text-text-muted"}`}
              >
                {t === "all" ? "All Campaigns" : "Created By You"}
              </AppText>
            </TouchableOpacity>
          ))}
        </View>

        <FlatList
          data={filteredCampaigns}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerClassName="p-4 pb-25"
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tc.primary}
            />
          }
          ListEmptyComponent={
            <View className="items-center justify-center py-10">
              <AppText style={{ color: tc.placeholder }}>No campaigns yet.</AppText>
            </View>
          }
        />

        {isOwner && (
          <TouchableOpacity
            className="absolute bottom-24 right-5 w-13 h-13 rounded-[26px] bg-primary justify-center items-center border border-primary"
            onPress={() => openCampaignModal()}
          >
            <Plus size={24} color="#FFF" />
          </TouchableOpacity>
        )}

        <SelectModal
          visible={currencyModalVisible}
          onClose={() => setCurrencyModalVisible(false)}
          title="Currency"
          options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.flag}  ${c.code}` }))}
          value={currency.code}
          onSelect={(code) => setCurrency(CURRENCIES.find((c) => c.code === code)!)}
        />

        {/* CREATE MODAL */}
        <Modal
          visible={campaignModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
        >
          <SafeAreaView className="flex-1" style={{ backgroundColor: tc.card }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              className="flex-1"
            >
              <View className="flex-row justify-between items-center p-4 border-b border-b-border mb-3">
                <AppText type="bold" className="text-[16px] text-text">
                  {editingItem ? "Edit Campaign" : "New Campaign"} (
                  {currency.code})
                </AppText>
                <TouchableOpacity
                  onPress={() => setCampaignModalVisible(false)}
                  className="p-1"
                >
                  <X size={20} color={tc.text} />
                </TouchableOpacity>
              </View>
              <ScrollView
                showsVerticalScrollIndicator={false}
                className="px-5"
              >
                <AppText className="text-[12px] text-text-secondary mb-1.5 mt-3">Contribution Name *</AppText>
                <TextInput
                  placeholderTextColor={tc.placeholder}
                  className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text"
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Medical Bill Support"
                />
                <AppText className="text-[12px] text-text-secondary mb-1.5 mt-3">Purpose *</AppText>
                <TextInput
                  placeholderTextColor={tc.placeholder}
                  className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text h-22.5 pt-3"
                  style={{ textAlignVertical: "top" }}
                  value={purpose}
                  onChangeText={setPurpose}
                  multiline
                  placeholder="Enter a detailed purpose..."
                />
                <View className="flex-row gap-3">
                  <View className="flex-1">
                    <AppText className="text-[12px] text-text-secondary mb-1.5 mt-3">
                      Target ({currency.symbol})
                    </AppText>
                    <TextInput
                      placeholderTextColor={tc.placeholder}
                      className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text"
                      value={targetAmount}
                      onChangeText={setTargetAmount}
                   
                      keyboardType="numeric"
                      placeholder="0.00"
                    />
                  </View>
                  <View className="flex-1">
                    <AppText className="text-[12px] text-text-secondary mb-1.5 mt-3">
                      Min ({currency.symbol})
                    </AppText>
                    <TextInput
                      placeholderTextColor={tc.placeholder}
                      className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text"
                      value={minimumDonation}
                      onChangeText={setMinimumDonation}
                      keyboardType="numeric"
                      placeholder="0.00"
                    />
                  </View>
                </View>
                <View className="mt-3 p-3 bg-card rounded-[8px] border border-border">
                  <AppText type="bold" className="text-[13px] text-text">
                    Receiving Account Details
                  </AppText>
                  <TextInput
                    placeholderTextColor={tc.placeholder}
                    className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text mt-2"
                    value={bankName}
                    onChangeText={setBankName}
                    placeholder="Bank Name"
                  />
                  <TextInput
                    placeholderTextColor={tc.placeholder}
                    className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text mt-2.5"
                    value={accountNumber}
                    onChangeText={setAccountNumber}
                    placeholder="Account Number"
                    keyboardType="numeric"
                  />
                  <TextInput
                    placeholderTextColor={tc.placeholder}
                    className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text mt-2.5"
                    value={accountName}
                    onChangeText={setAccountName}
                    placeholder="Account Name"
                  />
                </View>
                <TouchableOpacity
                  className="bg-text py-3 rounded-[8px] items-center mt-5"
                  onPress={handleSaveCampaign}
                >
                  <AppText type="bold" style={{ color: tc.background }}>
                    Save Campaign
                  </AppText>
                </TouchableOpacity>
                <View className="h-10" />
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>

        {/* CONTRIBUTION MODAL */}
        <Modal
          visible={donateModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
        >
          <SafeAreaView className="flex-1" style={{ backgroundColor: tc.card }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              className="flex-1"
            >
              <View className="flex-row justify-between items-center p-4 border-b border-b-border mb-3">
                <AppText type="bold" className="text-[16px] text-text">
                  Make Contribution
                </AppText>
                <TouchableOpacity
                  onPress={() => setDonateModalVisible(false)}
                  className="p-1"
                >
                  <X size={20} color={tc.text} />
                </TouchableOpacity>
              </View>
              <ScrollView
                showsVerticalScrollIndicator={false}
                className="px-5"
              >
                <View className="bg-card rounded-[8px] p-3.5 border border-border mb-3">
                  <AppText type="bold" className="text-[12px] text-text-secondary mb-1">
                    Transfer to Account:
                  </AppText>
                  <AppText className="text-[12px] text-text-muted">
                    {selectedCampaign?.accountDetails?.bankName}
                  </AppText>
                  <AppText type="bold" className="text-[18px] text-text my-1">
                    {selectedCampaign?.accountDetails?.accountNumber}
                  </AppText>
                  <AppText className="text-[12px] text-text-muted">
                    {selectedCampaign?.accountDetails?.accountName}
                  </AppText>
                </View>

                <View className="flex-row items-center bg-success-soft p-2.5 rounded-[8px] border border-success-soft gap-2 mb-3">
                  <ShieldCheck size={16} color={tc.success} />
                  <AppText className="text-[12px] text-success flex-1">
                    Make transfer to the account above and upload receipt.
                  </AppText>
                </View>

                <AppText className="text-[12px] text-text-secondary mb-1.5 mt-3">
                  Amount Sent ({currency.symbol}) *
                </AppText>
                <TextInput
                  placeholderTextColor={tc.placeholder}
                  className="bg-card border border-border rounded-[8px] px-3 py-2.5 text-[14px] text-text"
                  value={donationAmount}
                  onChangeText={setDonationAmount}
                  keyboardType="numeric"
                  placeholder="0.00"
                />
                <AppText className="text-[11px] text-text-muted mt-1">
                  Minimum contribution:{" "}
                  {formatDisplay(selectedCampaign?.minimumDonation)}
                </AppText>

                <AppText className="text-[12px] text-text-secondary mb-1.5 mt-3">Proof of Payment *</AppText>
                <TouchableOpacity className="h-30 bg-card border border-border border-dashed rounded-[8px] justify-center items-center mt-1 overflow-hidden" onPress={pickImage}>
                  {paymentProof ? (
                    <Image
                      source={{ uri: paymentProof.uri }}
                      className="w-full h-full"
                      style={styles.proofImage}
                    />
                  ) : (
                    <View className="items-center gap-1.5">
                      <Upload size={22} color={tc.textMuted} />
                      <AppText className="text-[12px] text-text-muted">
                        Tap to select receipt image
                      </AppText>
                    </View>
                  )}
                </TouchableOpacity>

                <View className="flex-row gap-2.5 mt-4">
                  {["NAMED", "ANONYMOUS"].map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setDisplayPreference(p as any)}
                      className={`flex-1 py-2.5 items-center rounded-[8px] border ${displayPreference === p ? "border-text bg-text" : "border-border bg-card"}`}
                    >
                      <AppText
                        type={displayPreference === p ? "bold" : "regular"}
                        className="text-[13px]"
                        style={{ color: displayPreference === p ? tc.background : tc.textSecondary }}
                      >
                        {p === "NAMED" ? "Show Name" : "Anonymous"}
                      </AppText>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  className="bg-text py-3 rounded-[8px] items-center mt-6"
                  style={{ backgroundColor: tc.danger }}
                  onPress={handleManualContribute}
                >
                  <AppText type="bold" className="text-white">
                    Submit Payment Proof
                  </AppText>
                </TouchableOpacity>
                <View className="h-10" />
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </View>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
    zIndex: 99999,
    justifyContent: "center",
    alignItems: "center",
  },

  proofImage: { resizeMode: "cover" },
};
});

export default DonationCampaignPage;
