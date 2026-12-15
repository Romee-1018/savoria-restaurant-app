// The payment page redirects here after JazzCash / Easypaisa.
// On web this also closes the payment popup.
import { router, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { ActivityIndicator, Platform, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/context/ThemeContext";

if (Platform.OS === "web") {
  WebBrowser.maybeCompleteAuthSession();
}

export default function PaymentResultScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ orderId?: string; status?: string }>();

  useEffect(() => {
    const timer = setTimeout(() => {
      router.replace(
        params.orderId
          ? { pathname: "/order-tracking", params: { orderId: params.orderId } }
          : "/order-tracking"
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [params.orderId]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[styles.text, { color: colors.secondaryText }]}>
        Checking your payment...
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30 },
  text: { fontSize: 14, marginTop: 14 },
});
