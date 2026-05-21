import { View, Text, ScrollView, TextInput, TouchableOpacity, ActivityIndicator, Alert, Platform } from "react-native";
import { useCallback, useMemo, useState } from "react";
import { useFocusEffect } from "expo-router";
import axios from "axios";
import { ArrowRightLeft, CheckSquare, ChevronDown, ChevronRight, Search, Square, XCircle } from "lucide-react-native";
import { API_URL } from "../../lib/config";
import { SyncService } from "../../services/sync";

const localDateISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const formatMoney = (value: number) => `Rs ${Number(value || 0).toLocaleString("en-IN")}`;

const formatIssueDate = (value?: string | null) => {
    if (!value) return "-";
    return new Date(value).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit" }).replace(/ /g, "-");
};

export default function ReassignScreen() {
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [allowed, setAllowed] = useState(false);
    const [agents, setAgents] = useState<any[]>([]);
    const [customers, setCustomers] = useState<any[]>([]);
    const [expanded, setExpanded] = useState<Record<string, boolean>>({});
    const [selected, setSelected] = useState<string[]>([]);
    const [targetAgentId, setTargetAgentId] = useState("");
    const [search, setSearch] = useState("");
    const [startDate, setStartDate] = useState(localDateISO());
    const [endDate, setEndDate] = useState(localDateISO());
    const [reason, setReason] = useState("");

    useFocusEffect(
        useCallback(() => {
            loadData();
        }, [])
    );

    const loadData = async () => {
        setLoading(true);
        try {
            const headers = await SyncService.getHeaders();
            const [meRes, agentsRes, customersRes] = await Promise.all([
                axios.get(`${API_URL}/auth/me`, { headers, timeout: 15000 }),
                axios.get(`${API_URL}/auth/users`, { headers, timeout: 15000 }),
                axios.get(`${API_URL}/customers/mobile-reassign-list`, { headers, timeout: 20000 }),
            ]);

            const me = meRes.data;
            const canAccess = Boolean(me?.canMobileReassign || me?.role === "ADMIN" || me?.role === "OWNER");
            const agentList = (agentsRes.data || []).filter((agent: any) => agent.role === "AGENT" && !agent.isBlocked);
            const customerList = customersRes.data?.data || customersRes.data || [];

            setAllowed(canAccess);
            setAgents(agentList);
            setCustomers(customerList);

            const nextExpanded: Record<string, boolean> = {};
            agentList.forEach((agent: any, index: number) => { nextExpanded[agent.id] = index < 2; });
            nextExpanded.__UNASSIGNED__ = false;
            setExpanded(nextExpanded);
        } catch (error: any) {
            if (error.response?.status === 403) {
                setAllowed(false);
            } else {
                console.error("Reassign load failed", error.response?.data || error.message);
                Alert.alert("Connection Error", error.message || "Failed to load reassignment data.");
            }
        } finally {
            setLoading(false);
        }
    };

    const getLoanSummary = (customer: any) => {
        const loans = Array.isArray(customer.loans) ? customer.loans : [];
        const totalPrincipal = loans.reduce((sum: number, loan: any) => sum + Number(loan.principal || 0), 0);
        const sorted = [...loans].sort((a: any, b: any) => new Date(a.startDate || 0).getTime() - new Date(b.startDate || 0).getTime());
        return { totalPrincipal, issueDate: sorted[0]?.startDate || null, loanCount: loans.length };
    };

    const groups = useMemo(() => {
        const q = search.trim().toLowerCase();
        const matches = (customer: any) => !q ||
            (customer.name || "").toLowerCase().includes(q) ||
            (customer.customerCode || "").toLowerCase().includes(q) ||
            (customer.phone || "").includes(q) ||
            (customer.agent?.username || "").toLowerCase().includes(q) ||
            (customer.effectiveAgent?.username || "").toLowerCase().includes(q);

        const rows = customers.filter(matches);
        const result = agents.map((agent: any) => ({
            id: agent.id,
            name: agent.username,
            customers: rows.filter((customer: any) => customer.agentId === agent.id),
        })).filter((group: any) => group.customers.length > 0);

        const unassigned = rows.filter((customer: any) => !customer.agentId);
        if (unassigned.length > 0) result.push({ id: "__UNASSIGNED__", name: "Unassigned", customers: unassigned });
        return result;
    }, [agents, customers, search]);

    const visibleCustomerIds = groups.flatMap((group: any) => group.customers.map((customer: any) => customer.id));
    const closeAllGroups = () => {
        const next: Record<string, boolean> = {};
        groups.forEach((group: any) => { next[group.id] = false; });
        setExpanded(next);
    };

    const toggleCustomer = (id: string) => {
        setSelected(prev => prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]);
    };

    const toggleGroup = (group: any) => {
        const ids = group.customers.map((customer: any) => customer.id);
        const allSelected = ids.length > 0 && ids.every((id: string) => selected.includes(id));
        setSelected(allSelected ? selected.filter(id => !ids.includes(id)) : Array.from(new Set([...selected, ...ids])));
    };

    const toggleAllVisible = () => {
        const allSelected = visibleCustomerIds.length > 0 && visibleCustomerIds.every(id => selected.includes(id));
        setSelected(allSelected ? selected.filter(id => !visibleCustomerIds.includes(id)) : Array.from(new Set([...selected, ...visibleCustomerIds])));
    };

    const submit = async (customerIds = selected) => {
        if (!allowed || submitting) return;
        if (!targetAgentId) {
            Alert.alert("Select Agent", "Choose who should receive the selected customers temporarily.");
            return;
        }
        if (customerIds.length === 0) {
            Alert.alert("Select Customers", "Tick at least one customer.");
            return;
        }
        if (!startDate || !endDate || startDate < localDateISO() || endDate < startDate) {
            Alert.alert("Invalid Date", "Start date must be today or later, and end date must be on or after start date.");
            return;
        }

        closeAllGroups();
        setSubmitting(true);
        try {
            const headers = await SyncService.getHeaders();
            await Promise.all(customerIds.map(customerId =>
                axios.post(`${API_URL}/customers/${customerId}/temp-reassign`, {
                    temporaryAgentId: targetAgentId,
                    startDate,
                    endDate,
                    reason: reason || undefined,
                }, { headers, timeout: 15000 })
            ));
            Alert.alert("Done", `${customerIds.length} customer${customerIds.length === 1 ? "" : "s"} temporarily reassigned.`);
            setSelected(prev => prev.filter(id => !customerIds.includes(id)));
            setReason("");
            await loadData();
        } catch (error: any) {
            console.error("Mobile reassignment failed", error.response?.data || error.message);
            Alert.alert("Failed", error.response?.data?.error || "Could not complete reassignment.");
        } finally {
            setSubmitting(false);
        }
    };

    const cancelTemp = async (assignmentId: string) => {
        setSubmitting(true);
        try {
            const headers = await SyncService.getHeaders();
            await axios.put(`${API_URL}/customers/temp-reassign/${assignmentId}`, { status: "CANCELLED" }, { headers, timeout: 15000 });
            await loadData();
        } catch (error: any) {
            Alert.alert("Failed", error.response?.data?.error || "Could not cancel temporary assignment.");
        } finally {
            setSubmitting(false);
        }
    };

    if (loading) {
        return <View className="flex-1 items-center justify-center bg-white"><ActivityIndicator color="#7c3aed" /></View>;
    }

    if (!allowed) {
        return (
            <View className="flex-1 items-center justify-center bg-white px-6">
                <ArrowRightLeft size={34} color="#94a3b8" />
                <Text className="mt-3 text-lg font-black text-slate-800">Reassign Access Off</Text>
                <Text className="mt-1 text-center text-sm font-semibold text-slate-500">Ask admin to enable mobile reassignment for this login.</Text>
                <TouchableOpacity onPress={loadData} className="mt-5 rounded-xl bg-violet-600 px-5 py-3">
                    <Text className="font-bold text-white">Refresh Access</Text>
                </TouchableOpacity>
            </View>
        );
    }

    return (
        <View className="flex-1 bg-white">
            <View className="border-b border-slate-100 bg-white px-2 pb-1.5 pt-2">
                <View className="flex-row items-center justify-between">
                    <View>
                        <Text className="text-[9px] font-bold uppercase tracking-widest text-slate-500">Temporary</Text>
                        <Text className="text-lg font-black text-violet-600">Reassign</Text>
                    </View>
                    <TouchableOpacity onPress={toggleAllVisible} className="rounded-full bg-slate-100 px-2.5 py-1.5">
                        <Text className="text-xs font-black text-slate-700">{selected.length} selected</Text>
                    </TouchableOpacity>
                </View>

                <View className="mt-1.5 flex-row items-center rounded-lg border border-slate-200 bg-slate-50 px-2.5 h-9">
                    <Search size={15} color="#7c3aed" />
                    <TextInput
                        className="ml-2 flex-1 text-xs font-bold text-slate-900"
                        placeholder="Search customer, CID, agent"
                        placeholderTextColor="#94a3b8"
                        value={search}
                        onChangeText={setSearch}
                        style={Platform.OS === "web" ? ({ outline: "none" } as any) : undefined}
                    />
                </View>

                <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-1.5">
                    <View className="flex-row gap-1.5">
                        {agents.map(agent => (
                            <TouchableOpacity
                                key={agent.id}
                                onPress={() => {
                                    setTargetAgentId(agent.id);
                                    closeAllGroups();
                                }}
                                className={`rounded-full border px-2.5 py-1.5 ${targetAgentId === agent.id ? "border-violet-600 bg-violet-600" : "border-slate-200 bg-white"}`}
                            >
                                <Text className={`text-[11px] font-black capitalize ${targetAgentId === agent.id ? "text-white" : "text-slate-700"}`}>To {agent.username}</Text>
                            </TouchableOpacity>
                        ))}
                    </View>
                </ScrollView>

                <View className="mt-1.5 flex-row gap-1.5">
                    <View className="flex-1">
                        <Text className="mb-0.5 text-[8px] font-black uppercase text-slate-400">Start</Text>
                        <TextInput
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-900"
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor="#94a3b8"
                            value={startDate}
                            onChangeText={setStartDate}
                            style={Platform.OS === "web" ? ({ outline: "none" } as any) : undefined}
                        />
                    </View>
                    <View className="flex-1">
                        <Text className="mb-0.5 text-[8px] font-black uppercase text-slate-400">End</Text>
                        <TextInput
                            className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-900"
                            placeholder="YYYY-MM-DD"
                            placeholderTextColor="#94a3b8"
                            value={endDate}
                            onChangeText={setEndDate}
                            style={Platform.OS === "web" ? ({ outline: "none" } as any) : undefined}
                        />
                    </View>
                    <TouchableOpacity
                        onPress={() => submit()}
                        disabled={submitting}
                        className={`mt-3 h-9 rounded-lg px-3 items-center justify-center ${submitting ? "bg-slate-300" : "bg-violet-600"}`}
                    >
                        {submitting ? <ActivityIndicator color="white" /> : <Text className="text-xs font-black text-white">Apply</Text>}
                    </TouchableOpacity>
                </View>

                <View className="mt-1.5 flex-row gap-1.5">
                    <TextInput
                        className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-bold text-slate-900"
                        placeholder="Reason optional"
                        placeholderTextColor="#94a3b8"
                        value={reason}
                        onChangeText={setReason}
                        style={Platform.OS === "web" ? ({ outline: "none" } as any) : undefined}
                    />
                    <TouchableOpacity onPress={closeAllGroups} className="h-8 rounded-lg border border-slate-200 px-2.5 items-center justify-center">
                        <Text className="text-[11px] font-black text-slate-600">Close All</Text>
                    </TouchableOpacity>
                </View>
            </View>

            <ScrollView className="flex-1 px-1.5" contentContainerStyle={{ paddingVertical: 5, paddingBottom: 18 }}>
                {groups.length === 0 ? (
                    <View className="items-center py-16">
                        <Text className="font-bold text-slate-400">No customers found</Text>
                    </View>
                ) : groups.map((group: any) => {
                    const isOpen = expanded[group.id] ?? false;
                    const groupSelected = group.customers.filter((customer: any) => selected.includes(customer.id)).length;
                    return (
                        <View key={group.id} className="mb-1.5 overflow-hidden rounded-lg border border-slate-300 bg-white">
                            <TouchableOpacity
                                onPress={() => setExpanded(prev => ({ ...prev, [group.id]: !isOpen }))}
                                className="flex-row items-center justify-between bg-slate-50 px-2 py-2"
                            >
                                <View className="flex-row items-center gap-1.5">
                                    {isOpen ? <ChevronDown size={16} color="#475569" /> : <ChevronRight size={16} color="#475569" />}
                                    <Text className="text-sm font-black capitalize text-slate-900">{group.name}</Text>
                                    <Text className="text-[11px] font-bold text-slate-500">{group.customers.length}</Text>
                                </View>
                                <TouchableOpacity onPress={() => toggleGroup(group)} className="rounded-full bg-white px-2 py-1">
                                    <Text className="text-[10px] font-black text-violet-700">{groupSelected} selected</Text>
                                </TouchableOpacity>
                            </TouchableOpacity>

                            {isOpen && (
                                <View>
                                    <View className="flex-row border-b border-slate-300 bg-white px-1.5 py-1.5">
                                        <Text className="w-6 border-r border-slate-200 text-[8px] font-black uppercase text-slate-400"></Text>
                                        <Text className="flex-[2.1] border-r border-slate-200 pl-1.5 text-[8px] font-black uppercase text-slate-400">Customer</Text>
                                        <Text className="w-16 border-r border-slate-200 pl-1.5 text-[8px] font-black uppercase text-slate-400">Principal</Text>
                                        <Text className="w-14 border-r border-slate-200 pl-1.5 text-[8px] font-black uppercase text-slate-400">Date</Text>
                                        <Text className="w-16 text-right text-[8px] font-black uppercase text-slate-400">Action</Text>
                                    </View>
                                    {group.customers.map((customer: any) => {
                                        const checked = selected.includes(customer.id);
                                        const { totalPrincipal, issueDate, loanCount } = getLoanSummary(customer);
                                        const temp = customer.temporaryAssignment;
                                        const permanentName = customer.agent?.username || "Unassigned";
                                        const currentName = customer.effectiveAgent?.username || permanentName;
                                        return (
                                            <View key={customer.id} className={`border-b border-slate-200 px-1.5 py-1.5 ${checked ? "bg-violet-50" : "bg-white"}`}>
                                                <View className="flex-row items-stretch">
                                                    <TouchableOpacity onPress={() => toggleCustomer(customer.id)} className="w-6 justify-center border-r border-slate-200 pr-1">
                                                        {checked ? <CheckSquare size={16} color="#7c3aed" /> : <Square size={16} color="#94a3b8" />}
                                                    </TouchableOpacity>
                                                    <TouchableOpacity onPress={() => toggleCustomer(customer.id)} className="flex-[2.1] justify-center border-r border-slate-200 px-1.5">
                                                        <Text className="text-[12px] leading-4 font-black text-slate-900">{customer.name}</Text>
                                                        <Text className="text-[8px] leading-3 font-bold text-slate-500">{customer.customerCode || "-"}</Text>
                                                        <Text className="text-[8px] leading-3 font-bold text-blue-700">Perm: {permanentName} / Now: {currentName}</Text>
                                                        {temp && <Text className="text-[8px] leading-3 font-bold text-orange-600">Temp until {formatIssueDate(temp.endDate)}</Text>}
                                                    </TouchableOpacity>
                                                    <View className="w-16 justify-center border-r border-slate-200 px-1.5">
                                                        <Text className="text-[10px] leading-3 font-black text-slate-900">{formatMoney(totalPrincipal)}</Text>
                                                        <Text className="text-[8px] leading-3 font-bold text-slate-400">{loanCount} loan</Text>
                                                    </View>
                                                    <View className="w-14 justify-center border-r border-slate-200 px-1.5">
                                                        <Text className="text-[10px] leading-3 font-black text-slate-900">{formatIssueDate(issueDate)}</Text>
                                                    </View>
                                                    <View className="w-16 justify-center items-end gap-1">
                                                        <TouchableOpacity onPress={() => submit([customer.id])} className="rounded-md bg-violet-600 px-1.5 py-1">
                                                            <Text className="text-[8px] font-black text-white">Reassign</Text>
                                                        </TouchableOpacity>
                                                        {temp && (
                                                            <TouchableOpacity onPress={() => cancelTemp(temp.id)} className="flex-row items-center rounded-md bg-red-50 px-1.5 py-0.5">
                                                                <XCircle size={9} color="#dc2626" />
                                                                <Text className="ml-0.5 text-[8px] font-black text-red-600">Cancel</Text>
                                                            </TouchableOpacity>
                                                        )}
                                                    </View>
                                                </View>
                                            </View>
                                        );
                                    })}
                                </View>
                            )}
                        </View>
                    );
                })}
            </ScrollView>
        </View>
    );
}
