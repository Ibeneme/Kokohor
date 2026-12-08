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
      <View style={[styles.card, isGoalReached && styles.cardDisabled]}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderLeft}>
            <View
              style={[
                styles.heartCircle,
                isGoalReached && { backgroundColor: tc.surfaceAlt },
              ]}
            >
              <Heart
                size={15}
                color={isGoalReached ? tc.placeholder : tc.danger}
                fill={isGoalReached ? tc.skeleton : tc.danger}
              />
            </View>
            <View style={{ flex: 1 }}>
              <AppText type="bold" style={styles.cardTitle}>
                {item.title}
              </AppText>
              <View style={styles.metaRow}>
                <UserIcon size={11} color={tc.placeholder} />
                <AppText style={styles.metaText}>
                  {item.createdBy?._id === user?._id
                    ? "You"
                    : fullName(item.createdBy, "Member")}
                </AppText>
                {createdAtDisplay && (
                  <>
                    <AppText style={styles.metaDot}>•</AppText>
                    <Calendar size={11} color={tc.placeholder} />
                    <AppText style={styles.metaText}>
                      {createdAtDisplay}
                    </AppText>
                  </>
                )}
              </View>
            </View>
          </View>

          <View style={styles.cardHeaderActions}>
            {isOwner && (
              <TouchableOpacity
                style={styles.iconButton}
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
                style={styles.iconButton}
                onPress={() => openCampaignModal(item)}
              >
                <Edit size={18} color={tc.textSecondary} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        <AppText style={styles.cardDesc} numberOfLines={2}>
          {item.purpose}
        </AppText>

        {/* ========== PROGRESS SECTION ========== */}
        <View style={styles.progressSection}>
          <View style={styles.progressLabelRow}>
            <AppText style={styles.progressLabel}>Goal Progress</AppText>
            <AppText
              type="bold"
              style={[
                styles.progressPercentage,
                { color: isGoalReached ? tc.success : tc.text },
              ]}
            >
              {getProgressLabel()}
            </AppText>
          </View>

          <View style={styles.progressContainer}>
            <View
              style={[
                styles.progressBar,
                {
                  width: `${progress * 100}%`,
                  backgroundColor: isGoalReached ? tc.success : tc.primary,
                },
              ]}
            />
          </View>
        </View>

        {/* ========== AMOUNTS TABLE GRID ========== */}
        <View style={styles.amountsGrid}>
          <View style={styles.amountBox}>
            <AppText style={styles.amountLabel}>Target</AppText>
            <AppText type="bold" style={styles.amountValue}>
              {formatDisplay(target)}
            </AppText>
          </View>

          <View style={styles.amountDivider} />

          <View style={styles.amountBox}>
            <AppText style={styles.amountLabel}>Raised</AppText>
            <AppText
              type="bold"
              style={[styles.amountValue, { color: tc.success }]}
            >
              {formatDisplay(totalRaised)}
            </AppText>
          </View>

          <View style={styles.amountDivider} />

          <View style={styles.amountBox}>
            <AppText style={styles.amountLabel}>Remaining</AppText>
            <AppText
              type="bold"
              style={[
                styles.amountValue,
                { color: isGoalReached ? tc.success : tc.danger },
              ]}
            >
              {isGoalReached ? "0" : formatDisplay(remaining)}
            </AppText>
          </View>
        </View>

        {/* ========== FOOTER / ACTION BUTTON ========== */}
        <View style={styles.cardFooter}>
          {isGoalReached ? (
            <View style={styles.completedBadge}>
              <CheckCircle2 size={14} color={tc.success} />
              <AppText type="bold" style={styles.completedText}>
                Goal Met
              </AppText>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.donateCTA}
              onPress={() => {
                setSelectedCampaign(item);
                setDonateModalVisible(true);
              }}
            >
              <AppText type="bold" style={styles.donateCTAText}>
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
    <View style={{ flex: 1, backgroundColor: tc.surfaceAlt }}>
      {isLoading && (
        <View style={styles.loadingOverlay}>
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color={tc.primary} />
            <AppText type="bold" style={{ marginTop: 12, color: tc.text }}>
              Loading...
            </AppText>
          </View>
        </View>
      )}

      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
          >
            <ArrowLeft size={22} color={tc.text} />
          </TouchableOpacity>
          <View style={{ alignItems: "center", flex: 1, marginHorizontal: 10 }}>
            <AppText type="bold" style={styles.headerTitle}>
              Donations
            </AppText>
            <AppText style={styles.headerSub} numberOfLines={1}>
              {familyName}
            </AppText>
          </View>
          <TouchableOpacity
            style={styles.currencyToggle}
            onPress={() => setCurrencyModalVisible(true)}
          >
            <AppText style={{ fontSize: 16 }}>{currency.flag}</AppText>
            <ChevronDown size={12} color={tc.textSecondary} />
          </TouchableOpacity>
        </View>

        <View style={styles.tabContainer}>
          {["all", "created"].map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => setActiveTab(t as any)}
              style={[styles.tab, activeTab === t && styles.activeTab]}
            >
              <AppText
                type="bold"
                style={[
                  styles.tabText,
                  activeTab === t && styles.activeTabText,
                ]}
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
          contentContainerStyle={{ padding: 16, paddingBottom: 100 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={tc.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <AppText style={{ color: tc.placeholder }}>No campaigns yet.</AppText>
            </View>
          }
        />

        {isOwner && (
          <TouchableOpacity
            style={styles.fab}
            onPress={() => openCampaignModal()}
          >
            <Plus size={24} color="#FFF" />
          </TouchableOpacity>
        )}

        <Modal visible={currencyModalVisible} transparent animationType="fade">
          <TouchableOpacity
            style={styles.modalOverlay}
            activeOpacity={1}
            onPress={() => setCurrencyModalVisible(false)}
          >
            <View style={styles.currencyDropdown}>
              {CURRENCIES.map((item) => (
                <TouchableOpacity
                  key={item.code}
                  style={styles.currencyOption}
                  onPress={() => {
                    setCurrency(item);
                    setCurrencyModalVisible(false);
                  }}
                >
                  <AppText style={{ fontSize: 20 }}>{item.flag}</AppText>
                  <AppText type="bold" style={{ marginLeft: 10 }}>
                    {item.code}
                  </AppText>
                </TouchableOpacity>
              ))}
            </View>
          </TouchableOpacity>
        </Modal>

        {/* CREATE MODAL */}
        <Modal
          visible={campaignModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: tc.card }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={{ flex: 1 }}
            >
              <View style={styles.modalHeader}>
                <AppText type="bold" style={styles.modalTitle}>
                  {editingItem ? "Edit Campaign" : "New Campaign"} (
                  {currency.code})
                </AppText>
                <TouchableOpacity
                  onPress={() => setCampaignModalVisible(false)}
                  style={styles.closeBtn}
                >
                  <X size={20} color={tc.text} />
                </TouchableOpacity>
              </View>
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ paddingHorizontal: 20 }}
              >
                <AppText style={styles.label}>Contribution Name *</AppText>
                <TextInput
                  placeholderTextColor={tc.placeholder}
                  style={styles.input}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Medical Bill Support"
                />
                <AppText style={styles.label}>Purpose *</AppText>
                <TextInput
                  placeholderTextColor={tc.placeholder}
                  style={[
                    styles.input,
                    { height: 90, textAlignVertical: "top", paddingTop: 12 },
                  ]}
                  value={purpose}
                  onChangeText={setPurpose}
                  multiline
                  placeholder="Enter a detailed purpose..."
                />
                <View style={{ flexDirection: "row", gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.label}>
                      Target ({currency.symbol})
                    </AppText>
                    <TextInput
                      placeholderTextColor={tc.placeholder}
                      style={styles.input}
                      value={targetAmount}
                      onChangeText={setTargetAmount}
                   
                      keyboardType="numeric"
                      placeholder="0.00"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.label}>
                      Min ({currency.symbol})
                    </AppText>
                    <TextInput
                      placeholderTextColor={tc.placeholder}
                      style={styles.input}
                      value={minimumDonation}
                      onChangeText={setMinimumDonation}
                      keyboardType="numeric"
                      placeholder="0.00"
                    />
                  </View>
                </View>
                <View style={styles.accountSection}>
                  <AppText type="bold" style={styles.sectionTitle}>
                    Receiving Account Details
                  </AppText>
                  <TextInput
                    placeholderTextColor={tc.placeholder}
                    style={[styles.input, { marginTop: 8 }]}
                    value={bankName}
                    onChangeText={setBankName}
                    placeholder="Bank Name"
                  />
                  <TextInput
                    placeholderTextColor={tc.placeholder}
                    style={[styles.input, { marginTop: 10 }]}
                    value={accountNumber}
                    onChangeText={setAccountNumber}
                    placeholder="Account Number"
                    keyboardType="numeric"
                  />
                  <TextInput
                    placeholderTextColor={tc.placeholder}
                    style={[styles.input, { marginTop: 10 }]}
                    value={accountName}
                    onChangeText={setAccountName}
                    placeholder="Account Name"
                  />
                </View>
                <TouchableOpacity
                  style={styles.submitBtn}
                  onPress={handleSaveCampaign}
                >
                  <AppText type="bold" style={{ color: tc.background }}>
                    Save Campaign
                  </AppText>
                </TouchableOpacity>
                <View style={{ height: 40 }} />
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
          <SafeAreaView style={{ flex: 1, backgroundColor: tc.card }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              style={{ flex: 1 }}
            >
              <View style={styles.modalHeader}>
                <AppText type="bold" style={styles.modalTitle}>
                  Make Contribution
                </AppText>
                <TouchableOpacity
                  onPress={() => setDonateModalVisible(false)}
                  style={styles.closeBtn}
                >
                  <X size={20} color={tc.text} />
                </TouchableOpacity>
              </View>
              <ScrollView
                showsVerticalScrollIndicator={false}
                style={{ paddingHorizontal: 20 }}
              >
                <View style={styles.paymentInfoCard}>
                  <AppText type="bold" style={styles.paymentTitle}>
                    Transfer to Account:
                  </AppText>
                  <AppText style={styles.paymentBank}>
                    {selectedCampaign?.accountDetails?.bankName}
                  </AppText>
                  <AppText type="bold" style={styles.mainAccountNumber}>
                    {selectedCampaign?.accountDetails?.accountNumber}
                  </AppText>
                  <AppText style={styles.paymentAccountName}>
                    {selectedCampaign?.accountDetails?.accountName}
                  </AppText>
                </View>

                <View style={styles.instructionContainer}>
                  <ShieldCheck size={16} color={tc.success} />
                  <AppText style={styles.instructionText}>
                    Make transfer to the account above and upload receipt.
                  </AppText>
                </View>

                <AppText style={styles.label}>
                  Amount Sent ({currency.symbol}) *
                </AppText>
                <TextInput
                  placeholderTextColor={tc.placeholder}
                  style={styles.input}
                  value={donationAmount}
                  onChangeText={setDonationAmount}
                  keyboardType="numeric"
                  placeholder="0.00"
                />
                <AppText style={styles.minNote}>
                  Minimum contribution:{" "}
                  {formatDisplay(selectedCampaign?.minimumDonation)}
                </AppText>

                <AppText style={styles.label}>Proof of Payment *</AppText>
                <TouchableOpacity style={styles.uploadBox} onPress={pickImage}>
                  {paymentProof ? (
                    <Image
                      source={{ uri: paymentProof.uri }}
                      style={styles.proofImage}
                    />
                  ) : (
                    <View style={{ alignItems: "center", gap: 6 }}>
                      <Upload size={22} color={tc.textMuted} />
                      <AppText style={styles.uploadText}>
                        Tap to select receipt image
                      </AppText>
                    </View>
                  )}
                </TouchableOpacity>

                <View style={{ flexDirection: "row", gap: 10, marginTop: 16 }}>
                  {["NAMED", "ANONYMOUS"].map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setDisplayPreference(p as any)}
                      style={[
                        styles.prefBtn,
                        displayPreference === p && styles.prefBtnActive,
                      ]}
                    >
                      <AppText
                        type={displayPreference === p ? "bold" : "regular"}
                        style={{
                          color: displayPreference === p ? tc.background : tc.textSecondary,
                          fontSize: 13,
                        }}
                      >
                        {p === "NAMED" ? "Show Name" : "Anonymous"}
                      </AppText>
                    </TouchableOpacity>
                  ))}
                </View>

                <TouchableOpacity
                  style={[
                    styles.submitBtn,
                    { backgroundColor: tc.danger, marginTop: 24 },
                  ]}
                  onPress={handleManualContribute}
                >
                  <AppText type="bold" style={{ color: "#FFF" }}>
                    Submit Payment Proof
                  </AppText>
                </TouchableOpacity>
                <View style={{ height: 40 }} />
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
  container: { flex: 1, backgroundColor: c.surface },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.5)",
    zIndex: 99999,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingCard: {
    backgroundColor: c.card,
    padding: 24,
    borderRadius: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.border,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: c.background,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  backBtn: {
    padding: 4,
  },
  headerTitle: { fontSize: 16, color: c.text },
  headerSub: { fontSize: 11, color: c.textMuted, marginTop: 1 },
  currencyToggle: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.border,
    gap: 4,
  },
  tabContainer: {
    flexDirection: "row",
    backgroundColor: c.card,
    padding: 4,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: c.border,
  },
  tab: { flex: 1, paddingVertical: 8, alignItems: "center", borderRadius: 8 },
  activeTab: { backgroundColor: c.text },
  tabText: { color: c.textMuted, fontSize: 12 },
  activeTabText: { color: c.background },
  fab: {
    position: "absolute",
    bottom: 96,
    right: 20,
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: c.primary,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.primary,
  },
  card: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: c.border,
  },
  cardDisabled: {
    backgroundColor: c.card,
    borderColor: c.border,
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
  },
  cardHeaderLeft: {
    flexDirection: "row",
    alignItems: "center",
    flex: 1,
    gap: 10,
  },
  cardHeaderActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  iconButton: {
    padding: 4,
  },
  heartCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: c.dangerSoft,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: c.dangerSoft,
  },
  cardTitle: { fontSize: 15, color: c.text, marginBottom: 2 },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  metaText: { fontSize: 10, color: c.placeholder },
  metaDot: { fontSize: 10, color: c.placeholder, marginHorizontal: 2 },
  cardDesc: {
    fontSize: 13,
    color: c.textSecondary,
    lineHeight: 18,
    marginBottom: 14,
  },
  progressSection: { marginBottom: 14 },
  progressLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 6,
  },
  progressLabel: { fontSize: 11, color: c.textMuted },
  progressPercentage: { fontSize: 11 },
  progressContainer: {
    height: 6,
    backgroundColor: c.surfaceAlt,
    borderRadius: 3,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: c.border,
  },
  progressBar: { height: "100%" },

  amountsGrid: {
    flexDirection: "row",
    backgroundColor: c.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.border,
    paddingVertical: 10,
    marginBottom: 12,
  },
  amountBox: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 4,
  },
  amountDivider: {
    width: 1,
    backgroundColor: c.surfaceAlt,
  },
  amountLabel: {
    fontSize: 10,
    color: c.textMuted,
    marginBottom: 2,
    textTransform: "uppercase",
  },
  amountValue: {
    fontSize: 12,
    color: c.text,
    textAlign: "center",
  },

  cardFooter: {
    flexDirection: "row",
    justifyContent: "flex-end",
    alignItems: "center",
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: c.border,
  },
  donateCTA: {
    backgroundColor: c.danger,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  donateCTAText: { color: "#FFF", fontSize: 12 },
  completedBadge: {
    backgroundColor: c.successSoft,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: c.successSoft,
  },
  completedText: { color: c.success, fontSize: 12 },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 40,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "center",
    alignItems: "center",
  },
  currencyDropdown: {
    backgroundColor: c.card,
    borderRadius: 12,
    padding: 8,
    width: 160,
    borderWidth: 1,
    borderColor: c.border,
  },
  currencyOption: {
    flexDirection: "row",
    alignItems: "center",
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    marginBottom: 12,
  },
  modalTitle: { fontSize: 16, color: c.text },
  closeBtn: { padding: 4 },
  label: { fontSize: 12, color: c.textSecondary, marginBottom: 6, marginTop: 12 },
  input: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: c.text,
  },
  accountSection: {
    marginTop: 12,
    padding: 12,
    backgroundColor: c.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.border,
  },
  sectionTitle: { fontSize: 13, color: c.text },
  submitBtn: {
    backgroundColor: c.text,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 20,
  },
  paymentInfoCard: {
    backgroundColor: c.card,
    borderRadius: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 12,
  },
  paymentTitle: { fontSize: 12, color: c.textSecondary, marginBottom: 4 },
  paymentBank: { fontSize: 12, color: c.textMuted },
  mainAccountNumber: { fontSize: 18, color: c.text, marginVertical: 4 },
  paymentAccountName: { fontSize: 12, color: c.textMuted },
  instructionContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.successSoft,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.successSoft,
    gap: 8,
    marginBottom: 12,
  },
  instructionText: { fontSize: 12, color: c.success, flex: 1 },
  minNote: { fontSize: 11, color: c.textMuted, marginTop: 4 },
  uploadBox: {
    height: 120,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    borderStyle: "dashed",
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 4,
    overflow: "hidden",
  },
  proofImage: { width: "100%", height: "100%", resizeMode: "cover" },
  uploadText: { fontSize: 12, color: c.textMuted },
  prefBtn: {
    flex: 1,
    paddingVertical: 10,
    alignItems: "center",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  prefBtnActive: {
    backgroundColor: c.text,
    borderColor: c.text,
  },
};
});

export default DonationCampaignPage;
