import { View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Alert, Platform } from "react-native";
import { useEffect, useState, useCallback } from "react";
import { useFocusEffect, router } from "expo-router";
import { SyncService } from "../../services/sync";
import { LogOut, RefreshCw, CheckCircle2, ChevronRight, Sun, Moon, ArrowUpDown, Search } from "lucide-react-native";
import axios from "axios";
import { API_URL } from "../../lib/config";

const localDateISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export default function CollectionSheetScreen() {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loans, setLoans] = useState<any[]>([]);
    const [inputs, setInputs] = useState<{ [key: string]: string }>({});
    const [saving, setSaving] = useState<string | null>(null);
    const [agentName, setAgentName] = useState("Agent");
    const currentHour = new Date().getHours();
    const cycle = (currentHour >= 5 && currentHour < 15) ? 'MORNING' : 'EVENING';
    const [sortBy, setSortBy] = useState<'name' | 'balance' | 'agent'>('name');
    const [searchQuery, setSearchQuery] = useState("");

    const today = new Date();
    const dateStr = today.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '-');
    const dayName = today.toLocaleDateString('en-US', { weekday: 'long' }).toUpperCase();

    useFocusEffect(
        useCallback(() => {
            loadData();
        }, [cycle]) // Reload when cycle changes to re-calc totals
    );

    const loadData = async () => {
        try {
            setLoading(true);
            let userStr;
            if (Platform.OS === 'web') {
                userStr = localStorage.getItem("user");
            } else {
                const SecureStore = require("expo-secure-store");
                userStr = await SecureStore.getItemAsync("user");
            }
            if (userStr) {
                const user = JSON.parse(userStr);
                setAgentName(user.username || "Agent");
            }

            const headers = await SyncService.getHeaders();
            const todayISO = localDateISO();

            console.log("[LOAD DATA] Fetching directly from server...");
            const [customersRes, loansRes, collectionsRes] = await Promise.all([
                axios.get(`${API_URL}/customers?limit=500&effectiveDate=${todayISO}`, { headers, timeout: 15000 }),
                axios.get(`${API_URL}/loans?status=ACTIVE,OVERDUE&limit=500&effectiveDate=${todayISO}`, { headers, timeout: 15000 }),
                axios.get(`${API_URL}/collections?date=${todayISO}&limit=500`, { headers, timeout: 15000 })
            ]);

            const allCustomers = customersRes.data?.data || customersRes.data || [];
            const allLoans = loansRes.data?.data || loansRes.data || [];
            const allCollections = collectionsRes.data?.data || collectionsRes.data || [];

            const todayStart = new Date().setHours(0, 0, 0, 0);

            const joinedData = allLoans.map((loan: any) => {
                const customer = loan.customer || allCustomers.find((c: any) => c.id === loan.customerId);
                if (!customer) return null;

                const todayCollections = allCollections.filter((c: any) =>
                    c.loanId === loan.id &&
                    new Date(c.collectedAt).getTime() >= todayStart
                );

                const morningReceived = todayCollections
                    .filter((c: any) => (c.cycle || 'MORNING') === 'MORNING')
                    .reduce((sum: number, c: any) => sum + Number(c.amount), 0);

                const eveningReceived = todayCollections
                    .filter((c: any) => c.cycle === 'EVENING')
                    .reduce((sum: number, c: any) => sum + Number(c.amount), 0);

                const dailyTotal = morningReceived + eveningReceived;
                const cycleTotal = cycle === 'MORNING' ? morningReceived : eveningReceived;
                const dailyBalance = Number(loan.emiAmount || loan.dailyCollection || 0) - dailyTotal;

                return {
                    ...loan,
                    customer,
                    morningReceived,
                    eveningReceived,
                    dailyTotal: dailyTotal.toFixed(2),
                    cycleTotal: cycleTotal.toFixed(2),
                    dailyBalance: dailyBalance.toFixed(2),
                    expectedAmt: Number(loan.emiAmount || loan.dailyCollection || 0).toFixed(2)
                };
            }).filter(Boolean);

            setLoans(joinedData);
        } catch (e: any) {
            console.error("LoadData Failed:", e);
            Alert.alert("Connection Error", e.message || "Failed to load live data.");
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    };

    const handleRefresh = async () => {
        setRefreshing(true);
        await loadData();
    };

    const handleSave = async (loanId: string) => {
        // ── Block edits on any date other than today ──────────────────────────
        const todayStr = localDateISO();

        const amtStr = inputs[loanId];
        // Allow 0 as a valid entry (to clear a wrong amount)
        if (amtStr === '' || amtStr === undefined || amtStr === null) {
            Alert.alert("Enter Amount", "Type the amount to save. Enter 0 to remove a wrong entry.");
            return;
        }
        const newAmt = Number(amtStr);
        if (isNaN(newAmt) || newAmt < 0) {
            Alert.alert("Invalid", "Enter a valid amount (0 or more)");
            return;
        }

        setSaving(loanId);
        try {
            // Optimistic UI Update
            setLoans(prevLoans => prevLoans.map(l => {
                if (l.id !== loanId) return l;
                const prevMorning = cycle === 'MORNING' ? 0 : Number(l.morningReceived || 0);
                const prevEvening = cycle === 'EVENING' ? 0 : Number(l.eveningReceived || 0);
                const morningRec = cycle === 'MORNING' ? newAmt : prevMorning;
                const eveningRec = cycle === 'EVENING' ? newAmt : prevEvening;
                const dTotal = morningRec + eveningRec;
                const emiAmt = Number(l.emiAmount || l.dailyCollection || 0);
                const dailyBal = emiAmt - dTotal;
                return {
                    ...l,
                    morningReceived: morningRec,
                    eveningReceived: eveningRec,
                    cycleTotal: (cycle === 'MORNING' ? morningRec : eveningRec).toFixed(2),
                    dailyTotal: dTotal.toFixed(2),
                    dailyBalance: dailyBal.toFixed(2)
                };
            }));

            // Clear input
            setInputs(prev => ({ ...prev, [loanId]: "" }));

            // POST to live API
            const headers = await SyncService.getHeaders();
            await axios.post(`${API_URL}/collections`, {
                loanId: loanId,
                amount: newAmt,
                cycle: cycle,
                date: todayStr
            }, { headers, timeout: 15000 });

            console.log("[SAVE] Collection posted to server");

        } catch (e: any) {
            console.error("[SAVE] API failed, saving locally:", e);
            try {
                await SyncService.recordCollection(loanId, Number(inputs[loanId] ?? 0), cycle);
                Alert.alert("Saved Locally", "Server unavailable. Data saved locally and will sync automatically.");
            } catch (localErr) {
                console.error("[SAVE] Local save also failed:", localErr);
                Alert.alert("Save Failed", "Could not save. Please retry.");
                loadData();
            }
        } finally {
            setSaving(null);
        }
    };

    const handleLogout = async () => {
        if (Platform.OS === 'web') {
            localStorage.removeItem("token");
            localStorage.removeItem("user");
            window.location.replace("/");
        } else {
            const SecureStore = require("expo-secure-store");
            await SecureStore.deleteItemAsync("token");
            await SecureStore.deleteItemAsync("user");
            router.replace("/");
        }
    };

    if (loading) return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#7c3aed" /></View>;

    const morningTotal = loans.reduce((sum, l) => sum + Number(l.morningReceived || 0), 0);
    const eveningTotal = loans.reduce((sum, l) => sum + Number(l.eveningReceived || 0), 0);
    const totalCollected = cycle === 'MORNING' ? morningTotal : eveningTotal;
    const visibleLoans = [...loans].filter(l => {
        if (!searchQuery) return true;
        const q = searchQuery.toLowerCase().trim();
        return (l.customer?.name || '').toLowerCase().includes(q) ||
            (l.customer?.customerCode || '').toLowerCase().includes(q) ||
            (l.accountCode || '').toLowerCase().includes(q) ||
            String(l.id || '').toLowerCase().includes(q);
    }).sort((a, b) => {
        if (sortBy === 'name') return (a.customer?.name || '').localeCompare(b.customer?.name || '');
        if (sortBy === 'balance') return Number(b.balance || 0) - Number(a.balance || 0);
        if (sortBy === 'agent') return (a.customer?.agentName || a.customer?.effectiveAgent?.username || '').localeCompare(b.customer?.agentName || b.customer?.effectiveAgent?.username || '');
        return 0;
    });

    return (
        <View className="flex-1 bg-white">
            {/* Refined Header */}
            <View className="px-5 py-5 border-b border-gray-100 bg-white">
                <View className="flex-row justify-between items-center mb-1">
                    <Text className="text-gray-500 font-bold text-xs tracking-widest uppercase">Agent: {agentName}</Text>
                    <View className="flex-row gap-2">
                        {/* Sort Button */}
                        <TouchableOpacity
                            onPress={() => setSortBy(prev => prev === 'name' ? 'balance' : prev === 'balance' ? 'agent' : 'name')}
                            className="h-9 px-2 bg-gray-50 rounded-full items-center justify-center flex-row gap-1"
                        >
                            <ArrowUpDown size={14} color="#666" />
                            <Text className="text-[10px] text-gray-600 font-bold uppercase">{sortBy}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleRefresh} className="w-9 h-9 bg-gray-50 rounded-full items-center justify-center">
                            {refreshing ? <ActivityIndicator size="small" color="#7c3aed" /> : <RefreshCw size={18} color="#666" />}
                        </TouchableOpacity>
                        <TouchableOpacity onPress={handleLogout} className="w-9 h-9 bg-red-50 rounded-full items-center justify-center">
                            <LogOut size={18} color="#ef4444" />
                        </TouchableOpacity>
                    </View>
                </View>
                <Text className="text-primary font-black text-2xl mb-4">{dateStr} ({dayName})</Text>

                {/* Cycle Totals */}
                <View className="flex-row gap-2">
                    <View className={`flex-1 rounded-xl border px-3 py-2.5 ${cycle === 'MORNING' ? 'bg-orange-50 border-orange-200' : 'bg-gray-50 border-gray-200'}`}>
                        <View className="flex-row items-center justify-between mb-1">
                            <View className="flex-row items-center">
                                <Sun size={14} color={cycle === 'MORNING' ? "#ea580c" : "#94a3b8"} />
                                <Text className={`ml-1.5 text-[10px] font-black uppercase tracking-wider ${cycle === 'MORNING' ? 'text-orange-600' : 'text-gray-500'}`}>Morning</Text>
                            </View>
                            {cycle === 'MORNING' && <CheckCircle2 size={14} color="#ea580c" />}
                        </View>
                        <Text numberOfLines={1} className={`text-lg font-black ${cycle === 'MORNING' ? 'text-orange-700' : 'text-gray-800'}`}>
                            {"\u20B9"}{morningTotal.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                        </Text>
                        <Text className="hidden">
                            â‚¹{morningTotal.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                        </Text>
                    </View>

                    <View className={`flex-1 rounded-xl border px-3 py-2.5 ${cycle === 'EVENING' ? 'bg-violet-600 border-violet-600' : 'bg-gray-50 border-gray-200'}`}>
                        <View className="flex-row items-center justify-between mb-1">
                            <View className="flex-row items-center">
                                <Moon size={14} color={cycle === 'EVENING' ? "#ffffff" : "#94a3b8"} />
                                <Text className={`ml-1.5 text-[10px] font-black uppercase tracking-wider ${cycle === 'EVENING' ? 'text-violet-100' : 'text-gray-500'}`}>Evening</Text>
                            </View>
                            {cycle === 'EVENING' && <CheckCircle2 size={14} color="#ffffff" />}
                        </View>
                        <Text numberOfLines={1} className={`text-lg font-black ${cycle === 'EVENING' ? 'text-white' : 'text-gray-800'}`}>
                            {"\u20B9"}{eveningTotal.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                        </Text>
                        <Text className="hidden">
                            â‚¹{eveningTotal.toLocaleString('en-IN', { minimumFractionDigits: 0 })}
                        </Text>
                    </View>
                </View>

                {/* Toggle & Total Row */}
                <View className="hidden">
                    {/* Cycle Display (Auto-set based on time) */}
                    <View className="flex-1 bg-gray-100 p-1 rounded-xl flex-row h-[60px]">
                        <View
                            className={`flex-1 rounded-lg items-center justify-center flex-row gap-2 ${cycle === 'MORNING' ? 'bg-white shadow-sm' : 'opacity-30'}`}
                        >
                            <Sun size={16} color={cycle === 'MORNING' ? "#ea580c" : "#9ca3af"} />
                            {cycle === 'MORNING' && (
                                <Text
                                    className="text-[10px] font-bold text-orange-600 uppercase mt-0.5"
                                    style={{ includeFontPadding: false, textAlignVertical: 'center' }}
                                >
                                    Morning
                                </Text>
                            )}
                        </View>
                        <View
                            className={`flex-1 rounded-lg items-center justify-center flex-row gap-2 ${cycle === 'EVENING' ? 'bg-white shadow-sm' : 'opacity-30'}`}
                        >
                            <Moon size={16} color={cycle === 'EVENING' ? "#4f46e5" : "#9ca3af"} />
                            {cycle === 'EVENING' && (
                                <Text
                                    className="text-[10px] font-bold text-indigo-600 uppercase mt-0.5"
                                    style={{ includeFontPadding: false, textAlignVertical: 'center' }}
                                >
                                    Evening
                                </Text>
                            )}
                        </View>
                    </View>

                    {/* Cumulative Card */}
                    <View className="flex-[1.5] bg-primary px-4 py-3 rounded-xl flex-row justify-between items-center shadow-lg shadow-primary/10 h-[60px]">
                        <View>
                            <Text className="text-violet-200 text-[9px] font-bold uppercase tracking-widest mb-0.5">{cycle} Total</Text>
                            <Text className="text-white font-black text-lg">₹{totalCollected.toLocaleString('en-IN', { minimumFractionDigits: 0 })}</Text>
                        </View>
                        <View className="bg-white/20 p-1.5 rounded-lg">
                            <CheckCircle2 size={16} color="white" />
                        </View>
                    </View>
                </View>
            {/* Professional Search Bar */}
            <View className="hidden">
                <View className="flex-row items-center bg-gray-100 rounded-2xl px-4 h-12 border border-gray-200 shadow-sm">
                    <Search size={20} color="#7c3aed" />
                    <TextInput
                        className="flex-1 ml-3 text-base font-bold text-gray-900"
                        placeholder="Search customers..."
                        placeholderTextColor="#9ca3af"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        style={Platform.OS === 'web' ? { outline: 'none' } as any : undefined}
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery("")} className="bg-gray-200 rounded-full px-2 py-1 ml-2">
                            <Text className="text-[10px] font-black text-gray-600 uppercase tracking-wider">Clear</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>
            </View>

            <View className="px-5 pb-4 bg-white">
                <View className="flex-row items-center bg-gray-50 rounded-xl px-3 h-11 border border-gray-200 shadow-sm">
                    <Search size={18} color="#7c3aed" />
                    <TextInput
                        className="flex-1 ml-2 text-sm font-bold text-gray-900"
                        placeholder="Search customers..."
                        placeholderTextColor="#9ca3af"
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        style={Platform.OS === 'web' ? { outline: 'none' } as any : undefined}
                    />
                    {searchQuery.length > 0 && (
                        <TouchableOpacity onPress={() => setSearchQuery("")} className="bg-gray-200 rounded-full px-2 py-1 ml-2">
                            <Text className="text-[10px] font-black text-gray-600 uppercase tracking-wider">Clear</Text>
                        </TouchableOpacity>
                    )}
                </View>
            </View>

            <ScrollView className="flex-1 px-4" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
                {loans.length === 0 ? (
                    <View className="flex-1 py-20 items-center justify-center">
                        <Text className="text-gray-300 font-bold text-lg">No collection items found</Text>
                        <TouchableOpacity onPress={handleRefresh} className="mt-4 bg-primary/10 px-6 py-2 rounded-full">
                            <Text className="text-primary font-bold">Try Sync Again</Text>
                        </TouchableOpacity>
                    </View>
                ) : visibleLoans.length === 0 ? (
                    <View className="flex-1 py-20 items-center justify-center">
                        <Text className="text-gray-300 font-bold text-lg">No matching collection items</Text>
                        <TouchableOpacity onPress={() => setSearchQuery("")} className="mt-4 bg-primary/10 px-6 py-2 rounded-full">
                            <Text className="text-primary font-bold">Clear Search</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    visibleLoans.map((loan, idx) => {
                        let productLabel = 'Loan';
                        const loanType = loan.loanType || loan.type;
                        if (loanType === 'DAILY') productLabel = 'Daily';
                        else if (loanType === 'MONTHLY') productLabel = 'Monthly EMI';
                        else if (loanType === 'INTEREST_ONLY') productLabel = 'Int. Only';
                        else if (loanType === 'RENTAL') productLabel = 'Rental';
                        else if (loanType === 'CHITFUND') productLabel = 'Chit Fund';

                        const expectedAmt = Number(loan.expectedAmt);

                        return (
                            <View key={loan.id} className="bg-white mb-3 rounded-2xl border border-gray-100 shadow-sm p-4">
                                {/* Header: Name and Indicators */}
                                <View className="flex-row justify-between items-start mb-3">
                                    <View className="flex-1 mr-2">
                                        <View className="flex-row items-center gap-2 mb-2 flex-wrap">
                                            <Text className="font-black text-gray-900 text-lg">{loan.customer.name}</Text>
                                            <View className="bg-gray-100 px-1.5 py-0.5 rounded">
                                                <Text className="text-[10px] text-gray-600 font-bold uppercase">{loan.accountCode || String(loan.id).slice(-6).toUpperCase()}</Text>
                                            </View>
                                            <View className="bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded">
                                                <Text className="text-[9px] text-indigo-700 font-bold uppercase tracking-wider">
                                                    {productLabel} • CAT {loan.loanCategory || 'I'}
                                                </Text>
                                            </View>
                                        </View>
                                        <View className="flex-row items-center gap-2 flex-wrap">
                                            <View className="bg-orange-50 border border-orange-200 px-2 py-1.5 rounded-lg flex-1 min-w-[90px]">
                                                <Text className="text-[9px] text-orange-600 font-bold uppercase tracking-wider mb-0.5">To Collect</Text>
                                                <Text className="text-orange-700 font-black text-[13px]">{`\u20B9${expectedAmt.toFixed(0)}`}</Text>
                                            </View>
                                            <View className="bg-slate-50 border border-slate-200 px-2 py-1.5 rounded-lg flex-1 min-w-[110px]">
                                                <Text className="text-[9px] text-slate-500 font-bold uppercase tracking-wider mb-0.5">Issue Date</Text>
                                                <Text className="text-slate-800 font-black text-[11px]">{loan.startDate ? new Date(loan.startDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' }).replace(/ /g, '-') : '-'}</Text>
                                            </View>
                                        </View>
                                        </View>

                                    {/* Status Box */}
                                    <View className="items-end gap-1">
                                        <View className={`px-2 py-1 rounded-lg ${Number(loan.dailyBalance) <= 0 ? 'bg-green-100' : 'bg-red-50'}`}>
                                            <Text className={`text-xs font-bold ${Number(loan.dailyBalance) <= 0 ? 'text-green-700' : 'text-red-700'}`}>
                                                Bal: {Number(loan.dailyBalance) <= 0 ? 'PAID' : `₹${Number(loan.dailyBalance).toFixed(0)}`}
                                            </Text>
                                        </View>
                                        {/* Explicit Collected Amount Display requested by User */}
                                        {Number(loan.cycleTotal) > 0 && (
                                            <View className="px-2 py-0.5 bg-blue-50 rounded border border-blue-100">
                                                <Text className="text-[10px] font-bold text-blue-700">
                                                    Coll: ₹{Number(loan.cycleTotal).toFixed(0)}
                                                </Text>
                                            </View>
                                        )}
                                    </View>
                                </View>

                                {/* Data Row */}
                                <View className="flex-row items-center gap-3">
                                    {/* Collection Input */}
                                    <View className="flex-1">
                                        <View className={`flex-row items-center border rounded-xl overflow-hidden h-12 ${Number(loan.cycleTotal) > 0 ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50'}`}>
                                            <View className="pl-3 justify-center">
                                                <Text className="text-gray-400 text-xs font-bold">₹</Text>
                                            </View>
                                            <TextInput
                                                className="flex-1 px-2 font-bold text-lg text-gray-900 h-full"
                                                placeholder={Number(loan.cycleTotal) > 0 ? `${Number(loan.cycleTotal).toFixed(0)} (tap to change)` : "0"}
                                                placeholderTextColor={Number(loan.cycleTotal) > 0 ? "#16a34a" : "#9ca3af"}
                                                keyboardType="numeric"
                                                style={Platform.OS === 'web' ? ({ outline: 'none' } as any) : undefined}
                                                value={inputs[loan.id] ?? ""}
                                                onChangeText={(val) => setInputs(prev => ({ ...prev, [loan.id]: val }))}
                                                onFocus={() => {
                                                    // Pre-fill with existing value so agent can see and edit it
                                                    if (!inputs[loan.id] && Number(loan.cycleTotal) > 0) {
                                                        setInputs(prev => ({ ...prev, [loan.id]: Number(loan.cycleTotal).toFixed(0) }));
                                                    }
                                                }}
                                            />
                                            {Number(loan.cycleTotal) > 0 && !inputs[loan.id] && (
                                                <View className="pr-3">
                                                    <Text className="text-green-600 font-bold text-sm">Paid</Text>
                                                </View>
                                            )}
                                        </View>
                                    </View>

                                    {/* Action Button */}
                                    <TouchableOpacity
                                        onPress={() => handleSave(loan.id)}
                                        disabled={saving === loan.id}
                                        className={`w-12 h-12 rounded-xl items-center justify-center ${saving === loan.id ? 'bg-gray-200' : 'bg-primary shadow-lg shadow-violet-200'}`}
                                    >
                                        {saving === loan.id ? (
                                            <ActivityIndicator size="small" color="#666" />
                                        ) : (
                                            <ChevronRight size={24} color="white" strokeWidth={3} />
                                        )}
                                    </TouchableOpacity>
                                </View>

                                {/* Daily Progress Bar */}
                                {Number(loan.dailyTotal) > 0 && (
                                    <View className="mt-3 flex-row items-center gap-2">
                                        <View className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                            <View
                                                className="h-full bg-green-500 rounded-full"
                                                style={{ width: `${Math.min((Number(loan.dailyTotal) / (Number(loan.emiAmount) || Number(loan.dailyCollection) || 1)) * 100, 100)}%` }}
                                            />
                                        </View>
                                        <Text className="text-[10px] font-bold text-gray-400">
                                            {Math.round((Number(loan.dailyTotal) / (Number(loan.emiAmount) || Number(loan.dailyCollection) || 1)) * 100)}%
                                        </Text>
                                    </View>
                                )}
                            </View>
                        );
                    })
                )}
            </ScrollView>
        </View>
    );
}
