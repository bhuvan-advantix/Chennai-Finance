import { View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Alert, Platform } from "react-native";
import { useEffect, useState, useCallback } from "react";
import { getDB } from "../../lib/db";
import { useFocusEffect, router } from "expo-router";
import { SyncService } from "../../services/sync";
import { LogOut, RefreshCw, CheckCircle2, ChevronRight, Sun, Moon, ArrowUpDown } from "lucide-react-native";

export default function CollectionSheetScreen() {
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [loans, setLoans] = useState<any[]>([]);
    const [inputs, setInputs] = useState<{ [key: string]: string }>({});
    const [saving, setSaving] = useState<string | null>(null);
    const [agentName, setAgentName] = useState("Agent");
    const [cycle, setCycle] = useState<'MORNING' | 'EVENING'>('MORNING');
    const [sortBy, setSortBy] = useState<'name' | 'balance' | 'agent'>('name');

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
            // Get Agent Name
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

            const db = await getDB();

            // Fetch all loans - including ACTIVE and OVERDUE
            const allLoans = await db.getAllAsync('SELECT * FROM loans WHERE status IN (?, ?)', ['ACTIVE', 'OVERDUE']);
            const allCustomers = await db.getAllAsync('SELECT * FROM customers');
            const allCollections = await db.getAllAsync('SELECT * FROM collections');

            console.log(`[LOAD DATA] Found ${allLoans.length} loans, ${allCustomers.length} customers, ${allCollections.length} collections in local DB`);
            if (allCollections.length > 0) {
                console.log(`[LOAD DATA] First collection: ${JSON.stringify(allCollections[0])}`);
            }

            const todayStart = new Date().setHours(0, 0, 0, 0);

            const joinedData = allLoans.map(loan => {
                const customer = allCustomers.find(c => c.id === loan.customerId);
                if (!customer) return null;

                // Today's collections for this loan
                const todayCollections = allCollections.filter(c =>
                    c.loanId === loan.id &&
                    new Date(c.collectedAt).getTime() >= todayStart
                );

                const morningReceived = todayCollections
                    .filter(c => (c.cycle || 'MORNING') === 'MORNING')
                    .reduce((sum, c) => sum + Number(c.amount), 0);

                const eveningReceived = todayCollections
                    .filter(c => c.cycle === 'EVENING')
                    .reduce((sum, c) => sum + Number(c.amount), 0);

                const dailyTotal = morningReceived + eveningReceived;
                const cycleTotal = cycle === 'MORNING' ? morningReceived : eveningReceived;
                // Explicitly calculate DAILY balance (EMI - Collected)
                const dailyBalance = Number(loan.emiAmount || loan.dailyCollection || 0) - dailyTotal;

                return {
                    ...loan,
                    customer,
                    morningReceived,
                    eveningReceived,
                    dailyTotal: dailyTotal.toFixed(2),
                    cycleTotal: cycleTotal.toFixed(2),
                    dailyBalance: dailyBalance.toFixed(2), // Use explicit key
                    expectedAmt: Number(loan.emiAmount || loan.dailyCollection || 0).toFixed(2)
                };
            }).filter(Boolean);

            setLoans(joinedData);
        } catch (e) {
            console.error("LoadData Failed:", e);
        } finally {
            setLoading(false);
        }
    };

    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            // Push pending local collections to backend first
            console.log("[REFRESH] Starting push...");
            const pushResult = await SyncService.pushData();
            console.log("[REFRESH] Push complete:", pushResult);

            // Then pull fresh data (customers, loans, collections) from backend
            console.log("[REFRESH] Starting pull...");
            const pullResult = await SyncService.pullData();
            console.log("[REFRESH] Pull complete:", pullResult);

            await loadData();
            console.log("[REFRESH] Load complete");
        } catch (e) {
            console.error("[REFRESH] Failed:", e);
            Alert.alert("Sync Failed", "Could not connect to server");
        } finally {
            setRefreshing(false);
        }
    };

    const handleSave = async (loanId: string) => {
        const amtStr = inputs[loanId];
        const newAmt = Number(amtStr);
        if (!amtStr || isNaN(newAmt)) {
            Alert.alert("Invalid", "Enter a valid amount");
            return;
        }

        setSaving(loanId);
        try {
            // 1. Optimistic UI Update: Directly modify the 'loans' state for instant feedback
            setLoans(prevLoans => prevLoans.map(l => {
                if (l.id !== loanId) return l;

                // OVERWRITE: Replace the current cycle's value with the new input (not additive)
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

            // 2. Clear input
            setInputs(prev => ({ ...prev, [loanId]: "" }));

            // 3. Persist to local SQLite
            await SyncService.recordCollection(loanId, newAmt, cycle);

            // 4. Background push to server (don't await - let it run in background)
            SyncService.pushData()
                .then(() => console.log("[SAVE] Push to server succeeded"))
                .catch((err: any) => console.warn("[SAVE] Push failed, will retry on next refresh:", err.message || err));

            // NOTE: We don't reload data here - the optimistic UI update above is sufficient
            // Data will be reconciled on next refresh/sync

        } catch (e) {
            Alert.alert("Error", "Could not save");
            console.error(e);
            loadData(); // Revert to DB state on failure
        } finally {
            setSaving(null);
        }
    };

    const handleLogout = async () => {
        if (Platform.OS === 'web') {
            localStorage.removeItem("token");
            localStorage.removeItem("user");
        } else {
            const SecureStore = require("expo-secure-store");
            await SecureStore.deleteItemAsync("token");
            await SecureStore.deleteItemAsync("user");
        }
        router.replace("/");
    };

    if (loading) return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#7c3aed" /></View>;

    const totalCollected = loans.reduce((sum, l) => sum + Number(l.cycleTotal || 0), 0);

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

                {/* Toggle & Total Row */}
                <View className="flex-row gap-3">
                    {/* Cycle Toggle */}
                    <View className="flex-1 bg-gray-100 p-1 rounded-xl flex-row h-[60px]">
                        <TouchableOpacity
                            onPress={() => setCycle('MORNING')}
                            className={`flex-1 rounded-lg items-center justify-center flex-row gap-2 ${cycle === 'MORNING' ? 'bg-white shadow-sm' : ''}`}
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
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => setCycle('EVENING')}
                            className={`flex-1 rounded-lg items-center justify-center flex-row gap-2 ${cycle === 'EVENING' ? 'bg-white shadow-sm' : ''}`}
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
                        </TouchableOpacity>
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
            </View>



            <ScrollView className="flex-1 px-4" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 20 }}>
                {loans.length === 0 ? (
                    <View className="flex-1 py-20 items-center justify-center">
                        <Text className="text-gray-300 font-bold text-lg">No collection items found</Text>
                        <TouchableOpacity onPress={handleRefresh} className="mt-4 bg-primary/10 px-6 py-2 rounded-full">
                            <Text className="text-primary font-bold">Try Sync Again</Text>
                        </TouchableOpacity>
                    </View>
                ) : (
                    [...loans].sort((a, b) => {
                        if (sortBy === 'name') return (a.customer?.name || '').localeCompare(b.customer?.name || '');
                        if (sortBy === 'balance') return Number(b.balance || 0) - Number(a.balance || 0);
                        if (sortBy === 'agent') return (a.customer?.agentName || '').localeCompare(b.customer?.agentName || '');
                        return 0;
                    }).map((loan, idx) => {
                        let productLabel = 'Loan';
                        if (loan.type === 'DAILY') productLabel = 'Daily';
                        else if (loan.type === 'MONTHLY') productLabel = 'Monthly EMI';
                        else if (loan.type === 'INTEREST_ONLY') productLabel = 'Int. Only';
                        else if (loan.type === 'RENTAL') productLabel = 'Rental';
                        else if (loan.type === 'CHITFUND') productLabel = 'Chit Fund';

                        const expectedAmt = Number(loan.expectedAmt);

                        return (
                            <View key={loan.id} className="bg-white mb-3 rounded-2xl border border-gray-100 shadow-sm p-4">
                                {/* Header: Name and Indicators */}
                                <View className="flex-row justify-between items-start mb-3">
                                    <View className="flex-1 mr-2">
                                        <View className="flex-row items-center gap-2 mb-1 flex-wrap">
                                            <Text className="font-black text-gray-900 text-lg">{loan.customer.name}</Text>
                                            <View className="bg-gray-100 px-1.5 py-0.5 rounded">
                                                <Text className="text-[10px] text-gray-600 font-bold uppercase">{loan.accountCode || String(loan.id).slice(-6).toUpperCase()}</Text>
                                            </View>
                                        </View>
                                        <Text className="text-sm text-gray-600 font-medium">
                                            {productLabel}{expectedAmt > 0 ? `: ₹${expectedAmt.toFixed(0)}` : ''} • {loan.loanCategory || 'I'}
                                        </Text>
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
                                                placeholder="0"
                                                placeholderTextColor="#9ca3af"
                                                keyboardType="numeric"
                                                style={Platform.OS === 'web' ? ({ outline: 'none' } as any) : undefined}
                                                value={inputs[loan.id] || ""}
                                                onChangeText={(val) => setInputs(prev => ({ ...prev, [loan.id]: val }))}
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
                                                style={{ width: `${Math.min((Number(loan.dailyTotal) / Number(loan.emi)) * 100, 100)}%` }}
                                            />
                                        </View>
                                        <Text className="text-[10px] font-bold text-gray-400">
                                            {Math.round((Number(loan.dailyTotal) / Number(loan.emi)) * 100)}%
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
