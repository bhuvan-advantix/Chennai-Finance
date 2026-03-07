import { View, Text, FlatList, ActivityIndicator } from "react-native";
import { useEffect, useState, useCallback } from "react";
import { getDB } from "../../lib/db";
import { useFocusEffect } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

export default function SummaryScreen() {
    const [loading, setLoading] = useState(true);
    const [summaryData, setSummaryData] = useState<any[]>([]);

    const [totals, setTotals] = useState({
        morning: 0,
        evening: 0,
        total: 0
    });

    // Custom hook to run when tab is focused
    useEffect(() => {
        loadSummary();
    }, []);

    const loadSummary = async () => {
        try {
            setLoading(true);
            const db = await getDB();

            const allLoans = await db.getAllAsync('SELECT * FROM loans WHERE status IN (?, ?)', ['ACTIVE', 'OVERDUE']);
            const allCustomers = await db.getAllAsync('SELECT * FROM customers');
            const allCollections = await db.getAllAsync('SELECT * FROM collections');

            const todayStart = new Date().setHours(0, 0, 0, 0);

            let mornTotal = 0;
            let eveTotal = 0;
            let grandTotal = 0;

            const rows = allLoans.map((loan: any) => {
                const customer = allCustomers.find((c: any) => c.id === loan.customerId);
                if (!customer) return null;

                const todayCollections = allCollections.filter((c: any) =>
                    c.loanId === loan.id &&
                    new Date(c.collectedAt).getTime() >= todayStart
                );

                const morningAmt = todayCollections
                    .filter((c: any) => (c.cycle || 'MORNING') === 'MORNING')
                    .reduce((sum: number, c: any) => sum + Number(c.amount), 0);

                const eveningAmt = todayCollections
                    .filter((c: any) => c.cycle === 'EVENING')
                    .reduce((sum: number, c: any) => sum + Number(c.amount), 0);

                const rowTotal = morningAmt + eveningAmt;

                if (rowTotal > 0) {
                    mornTotal += morningAmt;
                    eveTotal += eveningAmt;
                    grandTotal += rowTotal;

                    return {
                        id: loan.id,
                        customerName: customer.name,
                        accountCode: loan.accountCode || String(loan.id).slice(-6).toUpperCase(),
                        morningAmount: morningAmt,
                        eveningAmount: eveningAmt,
                        rowTotal: rowTotal
                    };
                }
                return null;
            }).filter(Boolean);

            setSummaryData(rows);
            setTotals({
                morning: mornTotal,
                evening: eveTotal,
                total: grandTotal
            });

        } catch (e) {
            console.error("Failed to load summary", e);
        } finally {
            setLoading(false);
        }
    };

    const renderItem = ({ item }: { item: any }) => (
        <View className="flex-row items-center bg-white p-3 mb-2 rounded-xl border border-gray-100 shadow-sm">
            <View className="flex-1 pr-2">
                <Text className="font-bold text-gray-900" numberOfLines={1}>{item.customerName}</Text>
                <Text className="text-xs text-gray-500 font-medium">{item.accountCode}</Text>
            </View>
            <View className="w-16 items-end">
                <Text className="text-sm text-gray-700">{item.morningAmount > 0 ? `₹${item.morningAmount}` : '-'}</Text>
            </View>
            <View className="w-16 items-end">
                <Text className="text-sm text-gray-700">{item.eveningAmount > 0 ? `₹${item.eveningAmount}` : '-'}</Text>
            </View>
            <View className="w-16 items-end">
                <Text className="text-sm font-bold text-green-700">₹{item.rowTotal}</Text>
            </View>
        </View>
    );

    return (
        <SafeAreaView className="flex-1 bg-gray-50" edges={['top']}>
            <View className="p-4 flex-1">
                <Text className="text-2xl font-black text-gray-900 mb-4">Daily Summary</Text>

                {/* Table Header */}
                <View className="flex-row items-center px-3 py-2 mb-2 bg-gray-200 rounded-lg">
                    <Text className="flex-1 text-xs font-bold text-gray-600 uppercase">Customer</Text>
                    <Text className="w-16 text-right text-xs font-bold text-gray-600 uppercase">Morn</Text>
                    <Text className="w-16 text-right text-xs font-bold text-gray-600 uppercase">Eve</Text>
                    <Text className="w-16 text-right text-xs font-bold text-gray-600 uppercase">Total</Text>
                </View>

                {loading ? (
                    <View className="flex-1 justify-center items-center">
                        <ActivityIndicator size="large" color="#7c3aed" />
                    </View>
                ) : (
                    <FlatList
                        data={summaryData}
                        keyExtractor={item => item.id}
                        renderItem={renderItem}
                        ListEmptyComponent={
                            <View className="items-center justify-center py-10">
                                <Text className="text-gray-400 font-medium">No collections recorded today.</Text>
                            </View>
                        }
                    />
                )}

                {/* Footer Totals */}
                <View className="mt-2 bg-violet-600 p-4 rounded-xl shadow-md flex-row justify-between items-center">
                    <View>
                        <Text className="text-violet-100 text-xs font-bold uppercase mb-1">Morning</Text>
                        <Text className="text-white font-bold text-lg">₹{totals.morning}</Text>
                    </View>
                    <View>
                        <Text className="text-violet-100 text-xs font-bold uppercase mb-1">Evening</Text>
                        <Text className="text-white font-bold text-lg">₹{totals.evening}</Text>
                    </View>
                    <View className="items-end">
                        <Text className="text-violet-200 text-xs font-bold uppercase mb-1">Today's Total</Text>
                        <Text className="text-white font-black text-2xl">₹{totals.total}</Text>
                    </View>
                </View>

            </View>
        </SafeAreaView>
    );
}
