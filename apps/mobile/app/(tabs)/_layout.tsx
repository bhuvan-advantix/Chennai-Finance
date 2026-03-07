import { Tabs } from "expo-router";
import { Home, Users, Banknote } from "lucide-react-native";

export default function TabsLayout() {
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
