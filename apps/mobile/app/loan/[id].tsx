import { View, Text, ScrollView, TextInput, TouchableOpacity, Alert, ActivityIndicator, KeyboardAvoidingView, Platform } from "react-native";
import { useLocalSearchParams, router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { getDB } from "../../lib/db";
import { SyncService } from "../../services/sync";
import { ChevronLeft, Save } from "lucide-react-native";
import axios from "axios";
import { API_URL } from "../../lib/config";

const localDateISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export default function LoanDetailScreen() {
    const { id } = useLocalSearchParams(); // This is Customer ID
    const [customer, setCustomer] = useState<any>(null);
    const [loans, setLoans] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [collecting, setCollecting] = useState<string | null>(null); // Loan ID being collected
    const [amounts, setAmounts] = useState<Record<string, string>>({});
    const currentHour = new Date().getHours();
    const cycle = currentHour >= 5 && currentHour < 15 ? 'MORNING' : 'EVENING';

    useEffect(() => {
        loadData();
    }, [id]);

    const loadData = async () => {
        try {
            const db = await getDB();

            // Get Customer
            const custRes = await db.getAllAsync('SELECT * FROM customers WHERE id = ?', [id]);
            if (custRes.length > 0) {
                setCustomer(custRes[0]);
            }

            // Get Active Loans
            const loanRes = await db.getAllAsync('SELECT * FROM loans WHERE customerId = ? AND status = ?', [id, 'ACTIVE']);
            setLoans(loanRes as any[]);
        } catch (e) {
            console.error(e);
            Alert.alert("Error", "Failed to load data");
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (loanId: string) => {
        const amountValue = amounts[loanId]?.trim() || "";

        if (amountValue === "" || isNaN(Number(amountValue))) {
            Alert.alert("Invalid Amount", "Please enter a valid number");
            return;
        }

        setCollecting(loanId);
        try {
            const headers = await SyncService.getHeaders();
            await axios.post(`${API_URL}/collections`, {
                loanId,
                amount: Number(amountValue),
                cycle,
                date: localDateISO()
            }, { headers, timeout: 15000 });

            setAmounts(prev => ({ ...prev, [loanId]: "" }));
            await SyncService.pullData();
            await loadData();
            Alert.alert("Saved", "Collection recorded");
        } catch (e) {
            try {
                await SyncService.recordCollection(loanId, Number(amountValue), cycle);
                setAmounts(prev => ({ ...prev, [loanId]: "" }));
                await loadData();
                Alert.alert("Saved Locally", "Server unavailable. Collection will sync automatically.");
            } catch {
                Alert.alert("Error", "Could not save collection");
            }
        } finally {
            setCollecting(null);
        }
    };

    if (loading) return <View className="flex-1 items-center justify-center"><ActivityIndicator /></View>;
    if (!customer) return <View className="flex-1 items-center justify-center"><Text>Customer not found</Text></View>;

    return (
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} className="flex-1 bg-gray-50">
            <Stack.Screen options={{
                headerShown: true,
                title: "Collection",
                headerLeft: () => (
                    <TouchableOpacity onPress={() => router.back()} className="mr-4">
                        <ChevronLeft color="black" size={24} />
                    </TouchableOpacity>
                )
            }} />

            <ScrollView
                className="p-4"
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={{ paddingBottom: 24 }}
            >
                {/* Customer Header */}
                <View className="bg-white p-6 rounded-xl border border-gray-200 shadow-sm mb-6">
                    <Text className="text-2xl font-bold text-gray-800">{customer.name}</Text>
                    <Text className="text-gray-500 mt-1">{customer.phone}</Text>
                    <View className="mt-4 flex-row gap-2">
                        <View className="bg-violet-100 px-3 py-1 rounded-full">
                            <Text className="text-violet-700 font-bold text-xs">{customer.category || 'NO CAT'}</Text>
                        </View>
                        <View className="bg-green-100 px-3 py-1 rounded-full">
                            <Text className="text-green-700 font-bold text-xs">{customer.status}</Text>
                        </View>
                    </View>
                </View>

                {/* Loans List */}
                <Text className="text-lg font-bold text-gray-700 mb-3">Active Loans ({loans.length})</Text>

                {loans.map(loan => (
                    <View key={loan.id} className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm mb-4">
                        <View className="flex-row justify-between mb-2">
                            <Text className="font-bold text-gray-600">#{loan.id.slice(-4)}</Text>
                            <Text className="font-bold text-gray-800">{loan.type}</Text>
                        </View>

                        <View className="flex-row justify-between items-end mb-4">
                            <View>
                                <Text className="text-gray-400 text-xs uppercase">Balance</Text>
                                <Text className="text-3xl font-bold text-primary">₹{Number(loan.balance || 0).toFixed(2)}</Text>
                            </View>
                            <View className="items-end">
                                <Text className="text-gray-400 text-xs uppercase">Due</Text>
                                <Text className="text-xl font-bold text-gray-700">₹{Number(loan.emiAmount || 0).toFixed(2)}</Text>
                            </View>
                        </View>

                        {/* Collection Input */}
                        <View className="flex-row gap-2">
                            <TextInput
                                className="flex-1 bg-gray-50 border border-gray-300 rounded-lg px-4 h-12 text-lg font-bold"
                                placeholder="Amount"
                                keyboardType="numeric"
                                value={amounts[loan.id] || ""}
                                onChangeText={(value) => setAmounts(prev => ({ ...prev, [loan.id]: value }))}
                            />
                            <TouchableOpacity
                                className="bg-primary w-12 h-12 rounded-lg items-center justify-center"
                                onPress={() => handleSave(loan.id)}
                                disabled={!!collecting}
                            >
                                {collecting === loan.id ? (
                                    <ActivityIndicator color="white" />
                                ) : (
                                    <Save color="white" size={24} />
                                )}
                            </TouchableOpacity>
                        </View>
                    </View>
                ))}
            </ScrollView>
        </KeyboardAvoidingView>
    );
}
