import React, { useMemo } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { colors } from './theme';

const js = (v) => JSON.stringify(String(v)).replace(/</g, '\\u003c');

/**
 * Monnify checkout in a modal. Calls onPaid(reference, amount) only when Monnify reports PAID
 * for at least `amount`; onClose() if the user backs out or it fails.
 * NOTE: the result comes from the phone. The real proof of payment must be re-checked by the
 * backend with Monnify before money is released (see the audit list).
 */
export const MonnifyCheckout = ({ visible, amount, reference, customerName, customerEmail, description, onPaid, onClose }) => {
  const extra = Constants.expoConfig?.extra || {};
  const html = useMemo(
    () => `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1.0">
<script src="https://sdk.monnify.com/plugin/monnify.js"></script>
<style>body{display:flex;justify-content:center;align-items:center;height:100vh;background:#f8f9fa;font-family:sans-serif;margin:0}</style></head>
<body><div>Loading secure checkout…</div><script>
document.addEventListener("DOMContentLoaded", function(){
  MonnifySDK.initialize({
    amount: ${Number(amount) || 0}, currency: "NGN", reference: ${js(reference)},
    customerName: ${js(customerName || 'Househelp Client')},
    customerEmail: ${js(customerEmail || 'client@househelp.ng')},
    apiKey: ${js(extra.monnifyApiKey || '')}, contractCode: ${js(extra.monnifyContractCode || '')},
    paymentDescription: ${js(description || 'Househelp payment')}, isTestMode: true,
    onComplete: function(r){ window.ReactNativeWebView.postMessage(JSON.stringify({status:'SUCCESS',data:r})); },
    onClose: function(d){ window.ReactNativeWebView.postMessage(JSON.stringify({status:'CANCELLED',data:d})); }
  });
});</script></body></html>`,
    [amount, reference, customerName, customerEmail, description, extra.monnifyApiKey, extra.monnifyContractCode]
  );

  const onMessage = (event) => {
    try {
      const res = JSON.parse(event.nativeEvent.data);
      const paid = res.status === 'SUCCESS' && res.data?.transactionStatus === 'PAID';
      const paidAmount = Number(res.data?.amountPayable);
      if (paid && (isNaN(paidAmount) || paidAmount >= amount)) {
        onPaid(res.data.paymentReference || reference, isNaN(paidAmount) ? amount : paidAmount);
      } else {
        onClose(res.status === 'CANCELLED' ? 'cancelled' : 'failed');
      }
    } catch (e) {
      onClose('failed');
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={() => onClose('cancelled')}>
      <View style={{ flex: 1, paddingTop: Platform.OS === 'ios' ? 50 : 0, backgroundColor: colors.white }}>
        <TouchableOpacity style={styles.close} onPress={() => onClose('cancelled')}>
          <Ionicons name="close" size={20} color={colors.danger} />
          <Text style={{ color: colors.danger, fontWeight: '700' }}>Close checkout</Text>
        </TouchableOpacity>
        {visible ? <WebView source={{ html }} onMessage={onMessage} javaScriptEnabled domStorageEnabled originWhitelist={['*']} /> : null}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  close: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 14, borderBottomWidth: 1, borderBottomColor: '#eee' },
});
