import { View, Text, FlatList, ActivityIndicator, Alert, TouchableOpacity, Platform, TextInput } from "react-native";
import { useState, useCallback } from "react";
import { useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { SyncService } from "../../services/sync";
import { ChevronLeft, ChevronRight, RefreshCw, Search, CheckSquare, Square, CheckCircle2, Save, XCircle } from "lucide-react-native";
import axios from "axios";
import { API_URL } from "../../lib/config";

const toISO = (d: Date) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
};

const formatDisplay = (iso: string) => {
    const d = new Date(`${iso}T00:00:00`);
    const day = d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" }).replace(/\//g, "-");
    const weekday = d.toLocaleDateString("en-US", { weekday: "long" }).toUpperCase();
    return `${day} (${weekday})`;
};

const parseAmountInput = (value: string) => {
    const amount = Number(value.replace(/\u20B9|rs\.?|inr|,/gi, "").trim());
    return Number.isFinite(amount) ? amount : null;
};

const formatAmountInput = (value: unknown) => {
    if (value == null) return "";
    const amount = Number(value);
    return Number.isFinite(amount) ? String(amount) : "";
};

type SessionUser = {
    id?: string;
    username?: string;
    role?: string;
};

export default function SummaryScreen() {
    const todayISO = toISO(new Date());
    const [selectedDate, setSelectedDate] = useState(todayISO);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [summaryData, setSummaryData] = useState<any[]>([]);
    const [totals, setTotals] = useState({ morning: 0, evening: 0, total: 0 });
    const [searchQuery, setSearchQuery] = useState("");
    const [cycleFilter, setCycleFilter] = useState<"ALL" | "MORNING" | "EVENING">("ALL");
    const [showNotCollected, setShowNotCollected] = useState(false);
    const [verifiedIds, setVerifiedIds] = useState<string[]>([]);
    const [stats, setStats] = useState({ expected: 0, collected: 0, pending: 0 });
    const [draftManualTotal, setDraftManualTotal] = useState("");
    const [draftDirty, setDraftDirty] = useState(false);
    const [reconciliation, setReconciliation] = useState<any>(null);
    const [savingReconciliation, setSavingReconciliation] = useState(false);
    const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);

    useFocusEffect(
        useCallback(() => {
            let active = true;

            const run = async () => {
                const user = await loadCurrentUser();
                if (!active) return;
                setVerifiedIds([]);
                setDraftDirty(false);
                await loadSummary(selectedDate, user, { resetDraft: true });
            };

            run();

            return () => {
                active = false;
            };
        }, [selectedDate])
    );

    const loadCurrentUser = async () => {
        try {
            let userStr: string | null = null;
            if (Platform.OS === "web") {
                userStr = localStorage.getItem("user");
            } else {
                const SecureStore = require("expo-secure-store");
                userStr = await SecureStore.getItemAsync("user");
            }

            if (userStr) {
                const parsed = JSON.parse(userStr);
                if (parsed?.id && parsed?.role) {
                    setCurrentUser(parsed);
                    return parsed;
                }
            }

            const headers = await SyncService.getHeaders();
            const res = await axios.get(`${API_URL}/auth/me`, { headers, timeout: 15000 });
            const user = res.data || null;
            setCurrentUser(user);

            if (user) {
                const serialized = JSON.stringify(user);
                if (Platform.OS === "web") {
                    localStorage.setItem("user", serialized);
                } else {
                    const SecureStore = require("expo-secure-store");
                    await SecureStore.setItemAsync("user", serialized);
                }
            }

            return user;
        } catch (e) {
            console.error("Failed to load user session", e);
            setCurrentUser(null);
            return null;
        }
    };

    const changeDate = (direction: -1 | 1) => {
        const parts = selectedDate.split("-").map(Number);
        const d = new Date(parts[0], parts[1] - 1, parts[2]);
        d.setDate(d.getDate() + direction);
        const newISO = toISO(d);
        if (newISO > todayISO) return;
        setSelectedDate(newISO);
    };

    const loadSummary = async (
        dateISO: string,
        userOverride?: SessionUser | null,
        options?: { resetDraft?: boolean }
    ) => {
        try {
            setLoading(true);
            const headers = await SyncService.getHeaders();

            const [loansRes, collectionsRes] = await Promise.all([
                axios.get(`${API_URL}/loans?limit=1000&effectiveDate=${dateISO}`, { headers, timeout: 15000 }),
                axios.get(`${API_URL}/collections?date=${dateISO}&limit=1000`, { headers, timeout: 15000 })
            ]);

            const allLoans = loansRes.data?.data || loansRes.data || [];
            const allCollections = collectionsRes.data?.data || collectionsRes.data || [];
            const dayStart = new Date(`${dateISO}T00:00:00`).getTime();
            const dayEnd = new Date(`${dateISO}T23:59:59`).getTime();

            const dayCollections = allCollections.filter((c: any) => {
                const time = new Date(c.collectedAt).getTime();
                return time >= dayStart && time <= dayEnd;
            });

            let morningTotal = 0;
            let eveningTotal = 0;
            let grandTotal = 0;
            const rows: any[] = [];
            const customersMap = new Map<string, { collected: boolean }>();

            allLoans.forEach((loan: any) => {
                const loanCollections = dayCollections.filter((c: any) => c.loanId === loan.id);

                const morningAmount = loanCollections
                    .filter((c: any) => (c.cycle || "MORNING") === "MORNING")
                    .reduce((sum: number, c: any) => sum + Number(c.amount), 0);

                const eveningAmount = loanCollections
                    .filter((c: any) => c.cycle === "EVENING")
                    .reduce((sum: number, c: any) => sum + Number(c.amount), 0);

                const rowTotal = morningAmount + eveningAmount;

                if (loan.status === "ACTIVE" || loan.status === "OVERDUE") {
                    const customerId = loan.customerId;
                    if (customerId) {
                        if (!customersMap.has(customerId)) {
                            customersMap.set(customerId, { collected: false });
                        }
                        if (rowTotal > 0) {
                            customersMap.get(customerId)!.collected = true;
                        }
                    }
                }

                if (rowTotal > 0) {
                    morningTotal += morningAmount;
                    eveningTotal += eveningAmount;
                    grandTotal += rowTotal;
                }

                rows.push({
                    id: loan.id,
                    customerId: loan.customerId,
                    customerName: loan.customer?.name || loan.customerId,
                    accountCode: loan.accountCode || String(loan.id).slice(-6).toUpperCase(),
                    loanCategory: loan.loanCategory || "",
                    morningAmount,
                    eveningAmount,
                    rowTotal,
                });
            });

            rows.sort((a, b) => a.customerName.localeCompare(b.customerName));

            let expectedCount = 0;
            let collectedCount = 0;
            let pendingCount = 0;

            customersMap.forEach((item) => {
                expectedCount++;
                if (item.collected) {
                    collectedCount++;
                } else {
                    pendingCount++;
                }
            });

            setSummaryData(rows);
            setTotals({ morning: morningTotal, evening: eveningTotal, total: grandTotal });
            setStats({ expected: expectedCount, collected: collectedCount, pending: pendingCount });
            await loadReconciliation(dateISO, headers, userOverride ?? currentUser, options);
        } catch (e: any) {
            console.error("Failed to load summary", e);
            Alert.alert("Error", "Could not load summary from server.");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const loadReconciliation = async (
        dateISO: string,
        headers?: any,
        user?: SessionUser | null,
        options?: { resetDraft?: boolean }
    ) => {
        const shouldResetDraft = Boolean(options?.resetDraft);

        if (user?.role !== "AGENT" || !user.id) {
            setReconciliation(null);
            if (shouldResetDraft || !draftDirty) {
                setDraftManualTotal("");
            }
            setDraftDirty(false);
            return;
        }

        try {
            const authHeaders = headers || await SyncService.getHeaders();
            const res = await axios.get(
                `${API_URL}/collections/reconciliation?date=${dateISO}&agentId=${user.id}`,
                { headers: authHeaders, timeout: 15000 }
            );
            setReconciliation(res.data);

            if (shouldResetDraft || !draftDirty) {
                setDraftManualTotal(formatAmountInput(res.data?.actualTotal));
                setDraftDirty(false);
            }
        } catch (e) {
            console.error("Failed to load tally check", e);
            setReconciliation(null);
            if (shouldResetDraft || !draftDirty) {
                setDraftManualTotal("");
                setDraftDirty(false);
            }
        }
    };

    const saveReconciliation = async () => {
        if (currentUser?.role !== "AGENT" || !currentUser.id) {
            Alert.alert("Agent Login Required", "Daily total check is available only in the agent login.");
            return;
        }

        if (selectedDate !== todayISO) {
            Alert.alert("Admin Required", "Agents can update only today's total. Please inform admin for missed dates.");
            return;
        }

        const amount = parseAmountInput(draftManualTotal);
        if (amount === null || amount < 0) {
            Alert.alert("Invalid Amount", "Enter a valid paper total amount.");
            return;
        }

        try {
            setSavingReconciliation(true);
            const headers = await SyncService.getHeaders();
            const res = await axios.post(
                `${API_URL}/collections/reconciliation`,
                {
                    date: selectedDate,
                    agentId: currentUser.id,
                    actualTotal: amount,
                },
                { headers, timeout: 15000 }
            );
            setReconciliation(res.data);
            setDraftManualTotal(formatAmountInput(res.data?.actualTotal ?? amount));
            setDraftDirty(false);
        } catch (e) {
            console.error("Failed to save tally check", e);
            Alert.alert("Save Failed", "Could not save daily total.");
        } finally {
            setSavingReconciliation(false);
        }
    };

    const toggleVerify = (id: string) => {
        setVerifiedIds((prev) => (
            prev.includes(id) ? prev.filter((value) => value !== id) : [...prev, id]
        ));
    };

    const filteredData = summaryData.filter((item) => {
        const matchesSearch = item.customerName.toLowerCase().includes(searchQuery.toLowerCase()) ||
            item.accountCode.toLowerCase().includes(searchQuery.toLowerCase());

        if (!matchesSearch) return false;

        if (showNotCollected) {
            const customerLoans = summaryData.filter((row) => row.customerId === item.customerId);
            const customerTotalPaid = customerLoans.reduce((sum, row) => sum + row.rowTotal, 0);
            if (customerTotalPaid > 0) return false;
            return item.rowTotal === 0;
        }

        if (item.rowTotal <= 0) return false;

        if (cycleFilter === "MORNING") return item.morningAmount > 0;
        if (cycleFilter === "EVENING") return item.eveningAmount > 0;
        return true;
    });

    const renderItem = ({ item, index }: { item: any; index: number }) => {
        const isVerified = verifiedIds.includes(item.id);

        return (
            <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => toggleVerify(item.id)}
                className={`mb-2 rounded-xl border p-3 shadow-sm ${isVerified ? "border-green-200 bg-green-50" : "border-gray-100 bg-white"}`}
            >
                <View className="flex-row items-start">
                    <View className="mr-3 mt-0.5">
                        {isVerified ? (
                            <CheckSquare size={20} color="#16a34a" />
                        ) : (
                            <Square size={20} color="#cbd5e1" />
                        )}
                    </View>

                    <View className="flex-1">
                        <View className="flex-row items-start justify-between gap-2">
                            <View className="flex-1 pr-2">
                                <Text className={`text-sm font-bold ${isVerified ? "text-green-900" : "text-gray-900"}`}>
                                    {index + 1}. {item.customerName}
                                </Text>
                                <Text className="mt-1 text-xs font-medium text-gray-500" numberOfLines={2}>
                                    {item.accountCode}{item.loanCategory ? ` | ${item.loanCategory}` : ""}
                                </Text>
                            </View>
                            {isVerified ? (
                                <View className="rounded-full bg-green-100 px-2 py-1">
                                    <Text className="text-[10px] font-black text-green-700">CHECKED</Text>
                                </View>
                            ) : null}
                        </View>

                        <View className="mt-3 flex-row gap-2">
                            <View className="flex-1 rounded-lg bg-gray-50 px-2.5 py-2">
                                <Text className="text-[10px] font-black uppercase text-gray-500">Morning</Text>
                                <Text className="mt-1 text-sm font-bold text-gray-800">
                                    {item.morningAmount > 0 ? `\u20B9${item.morningAmount.toLocaleString("en-IN")}` : "-"}
                                </Text>
                            </View>
                            <View className="flex-1 rounded-lg bg-gray-50 px-2.5 py-2">
                                <Text className="text-[10px] font-black uppercase text-gray-500">Evening</Text>
                                <Text className="mt-1 text-sm font-bold text-gray-800">
                                    {item.eveningAmount > 0 ? `\u20B9${item.eveningAmount.toLocaleString("en-IN")}` : "-"}
                                </Text>
                            </View>
                            <View className="flex-1 rounded-lg bg-violet-50 px-2.5 py-2">
                                <Text className="text-[10px] font-black uppercase text-violet-500">Total</Text>
                                <Text className={`mt-1 text-sm font-black ${isVerified ? "text-green-700" : "text-violet-700"}`}>
                                    {`\u20B9${item.rowTotal.toLocaleString("en-IN")}`}
                                </Text>
                            </View>
                        </View>
                    </View>
                </View>
            </TouchableOpacity>
        );
    };

    const isToday = selectedDate === todayISO;
    const isAgentUser = currentUser?.role === "AGENT" && !!currentUser?.id;
    const dailyTotalInputClass = isToday && isAgentUser
        ? "h-11 rounded-lg border border-gray-200 bg-white px-3 text-right text-base font-black text-gray-900"
        : "h-11 rounded-lg border border-gray-100 bg-gray-100 px-3 text-right text-base font-black text-gray-400";
    const saveTotalButtonClass = savingReconciliation
        ? "mt-2 h-10 flex-row items-center justify-center rounded-lg bg-violet-300"
        : isToday && isAgentUser
            ? "mt-2 h-10 flex-row items-center justify-center rounded-lg bg-violet-600"
            : "mt-2 h-10 flex-row items-center justify-center rounded-lg bg-gray-300";

    const savedActualTotal = reconciliation?.actualTotal != null ? Number(reconciliation.actualTotal) : null;
    const savedDifference = savedActualTotal != null ? savedActualTotal - totals.total : null;
    const draftHasValue = draftManualTotal.trim().length > 0;
    const draftAmount = parseAmountInput(draftManualTotal);
    const draftDifference = draftAmount != null ? draftAmount - totals.total : null;
    const hasUnsavedDraft = draftDirty && draftHasValue;

    const renderStatusChip = () => {
        if (savingReconciliation) {
            return (
                <View className="flex-row items-center rounded-full border border-violet-200 bg-violet-50 px-2.5 py-1">
                    <ActivityIndicator size="small" color="#7c3aed" />
                    <Text className="ml-1 text-[10px] font-black text-violet-700">SAVING</Text>
                </View>
            );
        }

        if (hasUnsavedDraft) {
            if (draftAmount == null || draftAmount < 0) {
                return (
                    <View className="flex-row items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1">
                        <XCircle size={15} color="#d97706" />
                        <Text className="ml-1 text-[10px] font-black text-amber-700">INVALID AMOUNT</Text>
                    </View>
                );
            }

            return (
                <View className="flex-row items-center rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1">
                    <Save size={15} color="#d97706" />
                    <Text className="ml-1 text-[10px] font-black text-amber-700">
                        {draftDifference === 0 ? "NOT SAVED" : `UNSAVED DIFF \u20B9${Math.abs(Number(draftDifference || 0)).toLocaleString("en-IN")}`}
                    </Text>
                </View>
            );
        }

        if (savedActualTotal != null && savedDifference === 0) {
            return (
                <View className="flex-row items-center rounded-full border border-green-200 bg-green-50 px-2.5 py-1">
                    <CheckCircle2 size={15} color="#16a34a" />
                    <Text className="ml-1 text-[10px] font-black text-green-700">UPDATED</Text>
                </View>
            );
        }

        if (savedActualTotal != null) {
            return (
                <View className="flex-row items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-1">
                    <XCircle size={15} color="#dc2626" />
                    <Text className="ml-1 text-[10px] font-black text-red-700">
                        {`SAVED DIFF \u20B9${Math.abs(Number(savedDifference || 0)).toLocaleString("en-IN")}`}
                    </Text>
                </View>
            );
        }

        return (
            <View className="flex-row items-center rounded-full border border-red-200 bg-red-50 px-2.5 py-1">
                <XCircle size={15} color="#dc2626" />
                <Text className="ml-1 text-[10px] font-black text-red-700">NOT UPDATED</Text>
            </View>
        );
    };

    const renderHeader = () => (
        <View className="pb-2">
            <View className="mb-1 flex-row items-center justify-between">
                <Text className="text-2xl font-black text-gray-900">Daily Summary</Text>
                <TouchableOpacity
                    onPress={() => {
                        setRefreshing(true);
                        loadSummary(selectedDate, currentUser, { resetDraft: false });
                    }}
                    className="h-9 w-9 items-center justify-center rounded-full bg-gray-100"
                >
                    {refreshing ? (
                        <ActivityIndicator size="small" color="#7c3aed" />
                    ) : (
                        <RefreshCw size={16} color="#666" />
                    )}
                </TouchableOpacity>
            </View>

            <View className="mb-3 flex-row items-center gap-2 rounded-xl border border-gray-200 bg-white px-2 py-1">
                <TouchableOpacity onPress={() => changeDate(-1)} className="h-9 w-9 items-center justify-center">
                    <ChevronLeft size={20} color="#7c3aed" />
                </TouchableOpacity>

                <View className="flex-1 items-center">
                    {Platform.OS === "web" ? (
                        <input
                            type="date"
                            value={selectedDate}
                            max={todayISO}
                            onChange={(e) => {
                                if (e.target.value <= todayISO) setSelectedDate(e.target.value);
                            }}
                            style={{
                                border: "none",
                                outline: "none",
                                fontWeight: 700,
                                color: "#7c3aed",
                                textAlign: "center",
                                background: "transparent",
                                fontSize: 14
                            }}
                        />
                    ) : (
                        <Text className="text-center text-sm font-bold text-violet-700">
                            {formatDisplay(selectedDate)}
                        </Text>
                    )}
                    {isToday ? (
                        <Text className="text-[10px] font-bold uppercase tracking-widest text-violet-400">Today</Text>
                    ) : null}
                </View>

                <TouchableOpacity
                    onPress={() => changeDate(1)}
                    disabled={isToday}
                    className={`h-9 w-9 items-center justify-center ${isToday ? "opacity-30" : ""}`}
                >
                    <ChevronRight size={20} color="#7c3aed" />
                </TouchableOpacity>
            </View>

            <View className="mb-3 flex-row gap-2">
                <View className="flex-1 items-center rounded-xl border border-gray-200 bg-white p-2 shadow-sm">
                    <Text className="text-[10px] font-bold uppercase tracking-widest text-gray-500">Total Due</Text>
                    <Text className="text-lg font-black text-gray-800">{stats.expected}</Text>
                </View>
                <View className="flex-1 items-center rounded-xl border border-green-200 bg-green-50 p-2 shadow-sm">
                    <Text className="text-[10px] font-bold uppercase tracking-widest text-green-600">Collected</Text>
                    <Text className="text-lg font-black text-green-700">{stats.collected}</Text>
                </View>
                <View className="flex-1 items-center rounded-xl border border-red-200 bg-red-50 p-2 shadow-sm">
                    <Text className="text-[10px] font-bold uppercase tracking-widest text-red-600">Pending</Text>
                    <Text className="text-lg font-black text-red-700">{stats.pending}</Text>
                </View>
            </View>

            <View className="mb-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm">
                <View className="mb-2 flex-row items-center justify-between">
                    <Text className="text-[10px] font-black uppercase tracking-widest text-gray-500">Daily Total Check</Text>
                    {renderStatusChip()}
                </View>

                <View className="gap-2">
                    <View className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
                        <Text className="text-[10px] font-black uppercase tracking-widest text-gray-500">System Total</Text>
                        <Text className="mt-1 text-lg font-black text-green-700">{`\u20B9${totals.total.toLocaleString("en-IN")}`}</Text>
                    </View>
                    <TextInput
                        className={dailyTotalInputClass}
                        placeholder={isAgentUser ? (isToday ? "Daily total" : "Admin only") : "Agent login required"}
                        placeholderTextColor="#94a3b8"
                        keyboardType="numeric"
                        editable={isToday && isAgentUser}
                        value={draftManualTotal}
                        onChangeText={(value) => {
                            setDraftManualTotal(value);
                            setDraftDirty(true);
                        }}
                        style={Platform.OS === "web" ? ({ outline: "none" } as any) : undefined}
                    />
                    <TouchableOpacity
                        onPress={saveReconciliation}
                        disabled={savingReconciliation || !isToday || !isAgentUser}
                        className={saveTotalButtonClass}
                    >
                        {savingReconciliation ? (
                            <ActivityIndicator size="small" color="#fff" />
                        ) : (
                            <>
                                <Save size={15} color="#fff" />
                                <Text className="ml-1.5 text-[10px] font-black text-white">SAVE DAILY TOTAL</Text>
                            </>
                        )}
                    </TouchableOpacity>
                </View>

                {!isAgentUser ? (
                    <Text className="mt-2 text-[10px] font-semibold text-gray-400">Daily total check is available in the agent login.</Text>
                ) : !isToday ? (
                    <Text className="mt-2 text-[10px] font-semibold text-gray-400">Past totals are locked for agents. Inform admin to update.</Text>
                ) : hasUnsavedDraft ? (
                    <Text className="mt-2 text-[10px] font-semibold text-amber-600">Type the amount and tap save. It stays unsaved until you press the button.</Text>
                ) : null}
            </View>

            <View className="mb-3">
                <View className="mb-2 h-10 flex-row items-center rounded-xl border border-gray-200 bg-white px-3 shadow-sm">
                    <Search size={18} color="#94a3b8" />
                    <TextInput
                        className="ml-2 flex-1 text-sm font-medium text-gray-800"
                        placeholder="Search customer..."
                        placeholderTextColor="#94a3b8"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        style={Platform.OS === "web" ? ({ outline: "none" } as any) : undefined}
                    />
                </View>

                <View className="flex-row flex-wrap gap-2">
                    <TouchableOpacity
                        onPress={() => { setCycleFilter("ALL"); setShowNotCollected(false); }}
                        className={`min-w-[72px] flex-1 rounded-lg border py-2 ${!showNotCollected && cycleFilter === "ALL" ? "border-violet-600 bg-violet-600" : "border-gray-200 bg-white"}`}
                    >
                        <Text className={`text-center text-[11px] font-bold ${!showNotCollected && cycleFilter === "ALL" ? "text-white" : "text-gray-600"}`}>ALL</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => { setCycleFilter("MORNING"); setShowNotCollected(false); }}
                        className={`min-w-[72px] flex-1 rounded-lg border py-2 ${!showNotCollected && cycleFilter === "MORNING" ? "border-violet-600 bg-violet-600" : "border-gray-200 bg-white"}`}
                    >
                        <Text className={`text-center text-[11px] font-bold ${!showNotCollected && cycleFilter === "MORNING" ? "text-white" : "text-gray-600"}`}>MORNING</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => { setCycleFilter("EVENING"); setShowNotCollected(false); }}
                        className={`min-w-[72px] flex-1 rounded-lg border py-2 ${!showNotCollected && cycleFilter === "EVENING" ? "border-violet-600 bg-violet-600" : "border-gray-200 bg-white"}`}
                    >
                        <Text className={`text-center text-[11px] font-bold ${!showNotCollected && cycleFilter === "EVENING" ? "text-white" : "text-gray-600"}`}>EVENING</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                        onPress={() => setShowNotCollected(true)}
                        className={`min-w-[120px] flex-1 rounded-lg border py-2 ${showNotCollected ? "border-red-500 bg-red-500" : "border-gray-200 bg-white"}`}
                    >
                        <Text className={`text-center text-[11px] font-bold ${showNotCollected ? "text-white" : "text-gray-600"}`}>NOT COLLECTED</Text>
                    </TouchableOpacity>
                </View>
            </View>

            <Text className="mb-2 text-[11px] font-black uppercase tracking-widest text-gray-500">Collections</Text>
        </View>
    );

    const renderFooter = () => (
        <View className="mt-2 rounded-xl bg-violet-600 p-4 shadow-md">
            <View className="flex-row justify-between gap-3">
                <View className="flex-1">
                    <Text className="mb-1 text-xs font-bold uppercase text-violet-100">Morning</Text>
                    <Text className="text-lg font-bold text-white">{`\u20B9${totals.morning.toLocaleString("en-IN")}`}</Text>
                </View>
                <View className="flex-1">
                    <Text className="mb-1 text-xs font-bold uppercase text-violet-100">Evening</Text>
                    <Text className="text-lg font-bold text-white">{`\u20B9${totals.evening.toLocaleString("en-IN")}`}</Text>
                </View>
                <View className="flex-1 items-end">
                    <Text className="mb-1 text-xs font-bold uppercase text-violet-200">Day Total</Text>
                    <Text className="text-xl font-black text-white">{`\u20B9${totals.total.toLocaleString("en-IN")}`}</Text>
                </View>
            </View>
        </View>
    );

    return (
        <SafeAreaView className="flex-1 bg-gray-50" edges={["top"]}>
            {loading ? (
                <View className="flex-1 items-center justify-center">
                    <ActivityIndicator size="large" color="#7c3aed" />
                </View>
            ) : (
                <View className="flex-1 px-4 pt-4">
                    <FlatList
                        data={filteredData}
                        keyExtractor={(item) => item.id}
                        renderItem={renderItem}
                        showsVerticalScrollIndicator={false}
                        keyboardShouldPersistTaps="handled"
                        contentContainerStyle={{ paddingBottom: 16 }}
                        ListHeaderComponent={renderHeader()}
                        ListEmptyComponent={
                            <View className="items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white py-10">
                                <Text className="font-medium text-gray-400">No collections found matching criteria.</Text>
                            </View>
                        }
                    />
                    <View className="pb-4 pt-2">
                        {renderFooter()}
                    </View>
                </View>
            )}
        </SafeAreaView>
    );
}
