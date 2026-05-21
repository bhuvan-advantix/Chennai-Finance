import { View, Text, TouchableOpacity, TextInput, Alert, ActivityIndicator, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useState } from "react";
import * as SecureStore from "expo-secure-store";
import { router } from "expo-router";
import axios from "axios";

import { API_URL } from "../lib/config";

export default function LoginScreen() {
    const [username, setUsername] = useState("");
    const [pin, setPin] = useState("");
    const [loading, setLoading] = useState(false);

    const handleLogin = async () => {
        if (!username) {
            Alert.alert("Error", "Please enter your username");
            return;
        }
        if (pin.length < 4) {
            Alert.alert("Error", "Please enter a valid PIN");
            return;
        }

        setLoading(true);
        try {
            const response = await axios.post(`${API_URL}/auth/login`, {
                username,
                pin
            }, { timeout: 15000 });

            const { token, user } = response.data;

            if (Platform.OS === 'web') {
                localStorage.setItem("token", token);
                localStorage.setItem("user", JSON.stringify(user));
            } else {
                await SecureStore.setItemAsync("token", token);
                await SecureStore.setItemAsync("user", JSON.stringify(user));
            }

            // Navigate immediately — sync runs in background, never blocking login
            router.replace("/(tabs)");

            // Background sync — failures are silently logged, never shown to user
            setTimeout(async () => {
                try {
                    const { initDB } = require('../lib/db');
                    const { SyncService } = require('../services/sync');
                    await initDB();
                    await SyncService.pullData();
                } catch (e) {
                    console.error("Background sync failed (non-critical):", e);
                }
            }, 500);
        } catch (error: any) {
            if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
                Alert.alert("Connection Timeout", "Cannot reach the server. Check your internet connection and try again.");
            } else if (error.response?.status === 403) {
                Alert.alert("Account Blocked", error.response?.data?.error || "Contact admin to restore access.");
            } else if (error.response?.status === 401) {
                Alert.alert("Login Failed", "Invalid Username or PIN. Please check and try again.");
            } else {
                Alert.alert("Login Failed", "Server error. Please try again in a moment.");
            }
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    return (
        <SafeAreaView className="flex-1 items-center justify-center bg-white p-4">

            <View className="items-center mb-8">
                <Text className="text-3xl font-bold text-primary mb-2">Chennai Finance</Text>
                <Text className="text-gray-500 text-base">Agent Portal</Text>
            </View>

            <View className="w-full max-w-sm bg-gray-50 p-6 rounded-2xl border border-gray-200">
                <Text className="text-center text-gray-400 mb-4">Login to your account</Text>

                <View className="mb-4">
                    <Text className="text-gray-500 mb-1 ml-1">Username</Text>
                    <TextInput
                        className="h-12 bg-white rounded-lg border border-gray-300 px-4 text-lg"
                        placeholder="e.g. Mohan"
                        autoCapitalize="none"
                        value={username}
                        onChangeText={setUsername}
                    />
                </View>

                <View className="mb-6">
                    <Text className="text-gray-500 mb-1 ml-1">Secret PIN</Text>
                    <TextInput
                        className="h-12 bg-white rounded-lg border border-gray-300 px-4 text-center text-lg tracking-widest"
                        placeholder="••••"
                        secureTextEntry
                        keyboardType="numeric"
                        maxLength={6}
                        value={pin}
                        onChangeText={setPin}
                    />
                </View>

                <TouchableOpacity
                    className="bg-primary py-3 rounded-xl items-center"
                    onPress={handleLogin}
                    disabled={loading}
                >
                    {loading ? (
                        <ActivityIndicator color="white" />
                    ) : (
                        <Text className="text-white font-bold text-lg">Login</Text>
                    )}
                </TouchableOpacity>
            </View>

            <Text className="absolute bottom-10 text-xs text-gray-300">v1.1.0</Text>
        </SafeAreaView>
    );
}
