import { Tabs } from "expo-router";
import { Users, Banknote, ArrowRightLeft } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import axios from "axios";
import { API_URL } from "../../lib/config";

export default function TabsLayout() {
    const [canReassign, setCanReassign] = useState(false);

    useEffect(() => {
        let mounted = true;
        const loadAccess = async () => {
            try {
                const token = Platform.OS === "web"
                    ? localStorage.getItem("token")
                    : await SecureStore.getItemAsync("token");
                if (!token) return;
                const res = await axios.get(`${API_URL}/auth/me`, {
                    headers: { Authorization: `Bearer ${token}` },
                    timeout: 10000,
                });
                const user = res.data;
                if (mounted) setCanReassign(Boolean(user?.canMobileReassign || user?.role === "ADMIN" || user?.role === "OWNER"));
            } catch {
                if (mounted) setCanReassign(false);
            }
        };
        loadAccess();
        const timer = setInterval(loadAccess, 15000);
        return () => {
            mounted = false;
            clearInterval(timer);
        };
    }, []);

    return (
        <Tabs
            screenOptions={{
                headerShown: true,
                headerStyle: { backgroundColor: '#7c3aed' },
                headerTintColor: '#fff',
                tabBarActiveTintColor: '#7c3aed',
            }}
        >
            <Tabs.Screen
                name="index"
                options={{
                    title: "Collections",
                    headerShown: false, // Custom header in Home
                    tabBarIcon: ({ color }) => <Banknote size={24} color={color} />,
                }}
            />
            <Tabs.Screen
                name="reassign"
                options={{
                    title: "Reassign",
                    tabBarIcon: ({ color }) => <ArrowRightLeft size={24} color={color} />,
                    href: canReassign ? undefined : null,
                }}
            />
            <Tabs.Screen
                name="summary"
                options={{
                    title: "Summary",
                    tabBarIcon: ({ color }) => <Users size={24} color={color} />,
                }}
            />
            <Tabs.Screen
                name="loans"
                options={{
                    title: "Loans",
                    tabBarIcon: ({ color }) => <Banknote size={24} color={color} />,
                    href: null, // Hidden tab, accessed via Customers? Or keep visible?
                    // Actually let's keep it hidden if it's Detail view, but this is a stack inside tab?
                    // checking simple tabs first.
                }}
            />
        </Tabs>
    );
}
