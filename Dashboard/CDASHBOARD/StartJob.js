import React, { useEffect, useState, useMemo } from 'react';
import {
  View,
  Text,
  Image,
  Pressable,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  Modal,
  BackHandler,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WebView } from 'react-native-webview';
import { db } from '../../pages/firebase';
import { authFetch } from '../../services/authFetch';
import { splitJobPay } from '../../services/fees';
import { Cmenu } from '../../component/Menu';
import { Header2 } from '../../component/Header';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useKeepAwake } from 'expo-keep-awake';
import { Card, Field, Button } from '../../component/ui';
import { colors, space, radius, type } from '../../component/theme';

const docExists = (snap) => (typeof snap.exists === 'function' ? snap.exists() : !!snap.exists);

const NOTIFY_URL = 'https://househelp-app-h28t.vercel.app/sendNotificationToUser';
const RATING_WORDS = ['Tap a star', 'Poor', 'Fair', 'Good', 'Very good', 'Excellent'];

// Picture is saved as data.url (hosted) or data.uri (local file).
const getPhoto = (h) => {
  if (!h) return null;
  const c = [h.data?.url, h.data?.uri, h.url, h.uri, h.photo?.url, h.photo?.uri, h.picture?.url, h.picture?.uri];
  const found = c.find((x) => typeof x === 'string' && x.trim().length > 0);
  return found ? found.trim() : null;
};

const initials = (name) =>
  (name || 'H').trim().split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');

const HelperAvatar = ({ helper, name, size = 64 }) => {
  const uri = getPhoto(helper);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [uri]);
  const base = { width: size, height: size, borderRadius: size / 2, borderWidth: 3, borderColor: colors.white };
  if (uri && !failed) {
    return <Image source={{ uri }} style={[base, { backgroundColor: colors.border }]} onError={() => setFailed(true)} />;
  }
  return (
    <View style={[base, { backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ fontSize: size * 0.34, fontWeight: '900', color: colors.primaryDark }}>{initials(name)}</Text>
    </View>
  );
};

const Star = ({ filled, onPress }) => (
  <TouchableOpacity onPress={onPress} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}>
    <Ionicons
      name={filled ? 'star' : 'star-outline'}
      size={46}
      color={filled ? '#F5B700' : colors.border}
      style={styles.star}
    />
  </TouchableOpacity>
);

const CStartJob = ({ navigation, route }) => {
  useKeepAwake();
  const { job } = route.params;
  const [jobData, setJobData] = useState(job);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [documentId, setDocumentId] = useState(null);
  const cancelledRef = React.useRef(false);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [showWebView, setShowWebView] = useState(false);
  const [checkoutHtml, setCheckoutHtml] = useState('');

  const monnifyApiKey = 'MK_TEST_TJDXJAS0YD';
  const monnifyContractCode = '5732437028';

  useEffect(() => {
    (async () => {
      try {
        const storedJobId = await AsyncStorage.getItem('jobId');
        if (storedJobId) setDocumentId(storedJobId);
        else setLoading(false);
      } catch (e) {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!documentId) return;
    const unsubscribe = db
      .collection('partimeRequest')
      .doc(documentId)
      .onSnapshot(
        (docSnap) => {
          if (docExists(docSnap)) {
            const next = docSnap.data();
            setJobData(next);
            if (next.status === 'cancelled' && !cancelledRef.current) {
              cancelledRef.current = true;
              Alert.alert('Job cancelled', 'This job was cancelled.', [
                { text: 'OK', onPress: () => navigation.reset({ index: 0, routes: [{ name: 'cdashboard' }] }) },
              ], { cancelable: false });
            }
          }
          setLoading(false);
        },
        () => setLoading(false)
      );
    return () => unsubscribe();
  }, [documentId]);

  const chores = jobData?.chores || [];
  const doneCount = chores.filter((c) => c.completed).length;
  const total = chores.reduce((sum, c) => sum + Number(c.price || 0), 0);
  const isCompleted = chores.length > 0 && doneCount === chores.length;
  const alreadyPaid = jobData?.status === 'completed' || jobData?.isjobcompleted === true;
  const progress = chores.length ? doneCount / chores.length : 0;
  const paymentEnabled = rating > 0 && comment.trim() !== '';

  const notifyHousehelpOfEndRequest = async () => {
    if (!documentId || !jobData) return;

    await db.collection('partimeRequest').doc(documentId).update({
      endRequestedBy: 'client',
      endRequestedAt: new Date().toISOString(),
    }).catch(() => {});

    const token = jobData.househelpdata?.fcmtoken;
    if (!token) return;

    authFetch(NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token,
        title: 'Client wants to end the job process',
        jobId: documentId,
        body: `${jobData.clientName || 'The client'} wants to end the job process. Please check the app for next steps.`,
      }),
    }).catch(() => {});
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showWebView) {
        setShowWebView(false);
        setProcessingPayment(false);
        return true;
      }

      Alert.alert(
        'Close this page?',
        'Do you want to close this page and end the job process?',
        [
          { text: 'Keep page', style: 'cancel' },
          {
            text: 'Close page',
            style: 'destructive',
            onPress: () => {
              notifyHousehelpOfEndRequest();
              navigation.goBack();
            },
          },
        ],
        { cancelable: false }
      );
      return true;
    });

    return () => subscription.remove();
  }, [navigation, showWebView, documentId, jobData]);

  const toggleChore = (index) => {
    if (!jobData || !documentId || alreadyPaid) return;
    if (chores[index].completed) {
      Alert.alert('Notice', 'This chore has already been completed.');
      return;
    }
    Alert.alert('Mark as done?', `Confirm that "${chores[index].chore}" has been finished.`, [
      { text: 'Not yet', style: 'cancel' },
      {
        text: 'Yes, done',
        onPress: async () => {
          const updated = chores.map((c, i) => (i === index ? { ...c, completed: true } : { ...c }));
          try {
            await db.collection('partimeRequest').doc(documentId).update({ chores: updated });
            setJobData((prev) => ({ ...prev, chores: updated }));
          } catch (error) {
            Alert.alert('Error', 'Failed to update chore status.');
          }
        },
      },
    ]);
  };

  const finalizeJobAndPayment = async (reference, totalAmount) => {
    try {
      await db.collection('partimeRequest').doc(documentId).update({
        isjobcompleted: true,
        status: 'completed',
        rating,
        comment,
        completedAt: new Date().toISOString(),
        paymentRef: reference,
        amountPaid: totalAmount,
        // Company fee on this job; the househelp's earnings are what is left. A backend job
        // should settle this into the househelp's wallet once the payment is verified.
        commissionRate: splitJobPay(totalAmount).rate,
        commission: splitJobPay(totalAmount).commission,
        househelpEarnings: splitJobPay(totalAmount).earnings,
        payoutStatus: 'pending',
      });

      await db.collection('transactions').add({
        userId: jobData.clientId || documentId,
        type: 'Outflow',
        title: 'Job Payment Settled',
        amount: totalAmount,
        date: new Date().toISOString(),
        reference,
        details: `Paid to ${jobData.househelpName}`,
      });

      setProcessingPayment(false);
      Alert.alert(
        'Payment Successful',
        `Your payment of ₦${Number(totalAmount).toLocaleString()} was processed securely. Thank you for your review!`,
        [{ text: 'OK', onPress: () => navigation.navigate('cdashboard') }],
        { cancelable: false }
      );
    } catch (dbError) {
      setProcessingPayment(false);
      Alert.alert(
        'Payment received',
        `Your payment went through (ref: ${reference}) but we could not update the job. Please contact support with this reference.`
      );
    }
  };

  const handlePayment = () => {
    if (!jobData || !documentId || alreadyPaid) return;
    if (jobData.status !== 'in-progress') {
      Alert.alert('Cannot pay yet', 'This job is not in progress, so it cannot be paid.');
      return;
    }
    if (total <= 0) {
      Alert.alert('Error', 'Invalid payment value configuration detected.');
      return;
    }

    setProcessingPayment(true);

    const txRef = `JOB-${documentId}-${Date.now()}`;
    const js = (v) => JSON.stringify(String(v)).replace(/</g, '\\u003c');
    const customerName = jobData.clientName || 'Househelp Client';
    const customerEmail = jobData.clientEmail || 'client@househelp.ng';
    const paymentDesc = `Payment for job by ${jobData.househelpName || 'Provider'}`;

    const htmlContent = `
      <!DOCTYPE html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <script type="text/javascript" src="https://sdk.monnify.com/plugin/monnify.js"></script>
          <style>
            body { display: flex; justify-content: center; align-items: center; height: 100vh; background: #f8f9fa; font-family: sans-serif; margin: 0; }
            .loader { border: 4px solid #f3f3f3; border-radius: 50%; border-top: 4px solid #28a745; width: 40px; height: 40px; animation: spin 1s linear infinite; }
            @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
          </style>
        </head>
        <body>
          <div id="loader-container" class="loader"></div>
          <script type="text/javascript">
            document.addEventListener("DOMContentLoaded", function() {
              MonnifySDK.initialize({
                amount: ${total},
                currency: "NGN",
                reference: ${js(txRef)},
                customerName: ${js(customerName)},
                customerEmail: ${js(customerEmail)},
                apiKey: ${js(monnifyApiKey)},
                contractCode: ${js(monnifyContractCode)},
                paymentDescription: ${js(paymentDesc)},
                isTestMode: true,
                onComplete: function(response){
                  window.ReactNativeWebView.postMessage(JSON.stringify({status: 'SUCCESS', data: response}));
                },
                onClose: function(data){
                  window.ReactNativeWebView.postMessage(JSON.stringify({status: 'CANCELLED', data: data}));
                }
              });
            });
          </script>
        </body>
      </html>
    `;

    setCheckoutHtml(htmlContent);
    setShowWebView(true);
  };

  const onWebViewMessage = (event) => {
    try {
      const response = JSON.parse(event.nativeEvent.data);
      setShowWebView(false);

      const paid = response.status === 'SUCCESS' && response.data?.transactionStatus === 'PAID';
      if (!paid) {
        setProcessingPayment(false);
        // Closing the checkout without paying is not an error worth shouting about.
        if (response.status !== 'CANCELLED') {
          Alert.alert('Payment Declined', 'The transaction was not authorized or cleared successfully.');
        }
        return;
      }

      const paidAmount = Number(response.data.amountPayable);
      // Sanity check: the amount charged must cover the job total.
      if (!isNaN(paidAmount) && paidAmount < total) {
        setProcessingPayment(false);
        Alert.alert('Amount mismatch', 'The amount paid is less than the job total. Please contact support.');
        return;
      }
      finalizeJobAndPayment(response.data.paymentReference, paidAmount || total);
    } catch (err) {
      setProcessingPayment(false);
      setShowWebView(false);
    }
  };

  if (loading || !jobData) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.muted}>Loading job details...</Text>
      </View>
    );
  }

  const heroTitle = alreadyPaid ? 'Job complete' : isCompleted ? 'All chores done!' : 'Job in progress';
  const heroSub = alreadyPaid
    ? 'Payment received. Thank you!'
    : isCompleted
    ? 'Rate the service below to pay.'
    : 'Tap each chore once it is finished.';

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={styles.container}>
          <Header2 />

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {/* HERO */}
            <View style={styles.hero}>
              <View style={styles.heroTop}>
                <HelperAvatar helper={jobData.househelpdata} name={jobData.househelpName} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroLabel}>YOUR HOUSEHELP</Text>
                  <Text style={styles.heroName} numberOfLines={1}>{jobData.househelpName || 'Househelp'}</Text>
                </View>
                <View style={styles.heroBadge}>
                  <Ionicons
                    name={alreadyPaid || isCompleted ? 'checkmark-done' : 'construct'}
                    size={22}
                    color={colors.primaryDark}
                  />
                </View>
              </View>

              <Text style={styles.heroTitle}>{heroTitle}</Text>
              <Text style={styles.heroSub}>{heroSub}</Text>

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${Math.round((alreadyPaid ? 1 : progress) * 100)}%` }]} />
              </View>
              <View style={styles.heroBottom}>
                <Text style={styles.heroStat}>{doneCount} of {chores.length} chores</Text>
                <Text style={styles.heroTotal}>₦{total.toLocaleString()}</Text>
              </View>
            </View>

            {/* CHORES */}
            <Text style={styles.sectionTitle}>Chores</Text>
            {chores.length === 0 ? (
              <View style={styles.empty}>
                <Ionicons name="clipboard-outline" size={36} color={colors.muted} />
                <Text style={styles.muted}>No chores on this job yet.</Text>
              </View>
            ) : null}
            {chores.map((chore, index) => (
              <Pressable
                key={index}
                style={({ pressed }) => [
                  styles.choreItem,
                  chore.completed ? styles.choreCompleted : styles.chorePending,
                  pressed && !chore.completed && { opacity: 0.8 },
                ]}
                onPress={() => toggleChore(index)}
              >
                <View style={[styles.checkCircle, chore.completed && styles.checkCircleOn]}>
                  {chore.completed ? <Ionicons name="checkmark" size={20} color={colors.white} /> : null}
                </View>
                <Text style={[styles.choreText, chore.completed && styles.choreTextDone]}>{chore.chore}</Text>
                <Text style={styles.chorePrice}>₦{Number(chore.price || 0).toLocaleString()}</Text>
              </Pressable>
            ))}

            {/* RATING + PAYMENT */}
            {isCompleted && !alreadyPaid ? (
              <View style={styles.rateCard}>
                <Text style={styles.rateTitle}>How was {jobData.househelpName?.split(' ')[0] || 'the service'}?</Text>
                <View style={styles.starsContainer}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <Star key={star} filled={star <= rating} onPress={() => setRating(star)} />
                  ))}
                </View>
                <Text style={styles.ratingWord}>{RATING_WORDS[rating]}</Text>

                <Field
                  placeholder="Leave a comment..."
                  value={comment}
                  onChangeText={setComment}
                  multiline
                  inputStyle={styles.commentBox}
                />

                <TouchableOpacity
                  style={[styles.payBtn, !paymentEnabled && styles.payBtnOff]}
                  onPress={handlePayment}
                  disabled={!paymentEnabled || processingPayment}
                  activeOpacity={0.85}
                >
                  {processingPayment ? (
                    <ActivityIndicator color={colors.white} />
                  ) : (
                    <>
                      <Ionicons name="lock-closed" size={18} color={paymentEnabled ? colors.white : colors.muted} />
                      <Text style={[styles.payText, !paymentEnabled && { color: colors.muted }]}>
                        Pay ₦{total.toLocaleString()}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
                {!paymentEnabled ? (
                  <Text style={styles.hint}>Add a star rating and a comment to continue.</Text>
                ) : null}
              </View>
            ) : null}

            {/* RECEIPT */}
            {alreadyPaid ? (
              <View style={styles.receipt}>
                <Ionicons name="receipt-outline" size={26} color={colors.primaryDark} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.receiptTitle}>Paid ₦{Number(jobData.amountPaid || total).toLocaleString()}</Text>
                  {jobData.paymentRef ? <Text style={styles.muted} numberOfLines={1}>Ref: {jobData.paymentRef}</Text> : null}
                  {jobData.rating ? <Text style={styles.muted}>Your rating: {jobData.rating} / 5</Text> : null}
                </View>
              </View>
            ) : null}
          </ScrollView>

          {/* Checkout */}
          <Modal visible={showWebView} animationType="slide" transparent={false}>
            <View style={{ flex: 1, paddingTop: Platform.OS === 'ios' ? 50 : 0, backgroundColor: colors.white }}>
              <View style={styles.webviewHeader}>
                <TouchableOpacity
                  style={styles.closeBtn}
                  onPress={() => {
                    setShowWebView(false);
                    setProcessingPayment(false);
                  }}
                >
                  <Ionicons name="close" size={20} color={colors.danger} />
                  <Text style={styles.closeText}>Close Checkout</Text>
                </TouchableOpacity>
                <Text style={styles.webviewTitle}>Secure Monnify Payment</Text>
              </View>
              <WebView
                source={{ html: checkoutHtml }}
                onMessage={onWebViewMessage}
                javaScriptEnabled
                domStorageEnabled
                startInLoadingState
                renderLoading={() => <ActivityIndicator size="large" color={colors.primary} style={StyleSheet.absoluteFill} />}
              />
            </View>
          </Modal>

          <Cmenu navigation={navigation} />
        </View>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 120 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.bg, gap: space.md },

  // Hero
  hero: {
    backgroundColor: colors.primary,
    borderRadius: 24,
    padding: space.lg,
    marginBottom: space.lg,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  heroLabel: { color: 'rgba(255,255,255,0.75)', fontSize: 11, fontWeight: '800', letterSpacing: 1.2 },
  heroName: { color: colors.white, fontSize: 20, fontWeight: '900', marginTop: 2 },
  heroBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' },
  heroTitle: { color: colors.white, fontSize: 28, fontWeight: '900', marginTop: space.lg },
  heroSub: { color: 'rgba(255,255,255,0.85)', fontSize: 14, marginTop: 4 },
  progressTrack: { height: 10, borderRadius: 5, backgroundColor: 'rgba(255,255,255,0.3)', marginTop: space.lg, overflow: 'hidden' },
  progressFill: { height: 10, borderRadius: 5, backgroundColor: colors.white },
  heroBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: space.md },
  heroStat: { color: 'rgba(255,255,255,0.9)', fontSize: 14, fontWeight: '700' },
  heroTotal: { color: colors.white, fontSize: 26, fontWeight: '900' },

  // Chores
  sectionTitle: { fontSize: 20, fontWeight: '900', color: colors.text, marginBottom: space.sm },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  choreItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: 64,
    padding: space.md,
    borderRadius: 18,
    borderWidth: 2,
    marginBottom: space.sm,
  },
  choreCompleted: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chorePending: { backgroundColor: colors.white, borderColor: colors.border },
  checkCircle: { width: 32, height: 32, borderRadius: 16, borderWidth: 2.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  checkCircleOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  choreText: { flex: 1, fontSize: 16, fontWeight: '800', color: colors.text },
  choreTextDone: { color: colors.primaryDark },
  chorePrice: { fontSize: 15, fontWeight: '900', color: colors.text },

  // Rating + pay
  rateCard: { backgroundColor: colors.white, borderRadius: 24, padding: space.lg, marginTop: space.md, borderWidth: 2, borderColor: colors.primary },
  rateTitle: { fontSize: 22, fontWeight: '900', color: colors.text, textAlign: 'center' },
  starsContainer: { flexDirection: 'row', justifyContent: 'center', marginTop: space.md },
  star: { marginHorizontal: 2 },
  ratingWord: { textAlign: 'center', fontSize: 15, fontWeight: '800', color: colors.primaryDark, marginTop: 4, marginBottom: space.md },
  commentBox: { minHeight: 90, textAlignVertical: 'top' },
  payBtn: {
    height: 58,
    borderRadius: 29,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: space.md,
  },
  payBtnOff: { backgroundColor: colors.border },
  payText: { color: colors.white, fontSize: 18, fontWeight: '900' },
  hint: { textAlign: 'center', color: colors.muted, fontSize: 12, marginTop: space.sm },

  // Receipt
  receipt: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.primarySoft, borderRadius: 20, padding: space.lg, marginTop: space.md },
  receiptTitle: { fontSize: 18, fontWeight: '900', color: colors.primaryDark },

  // Checkout modal
  webviewHeader: { minHeight: 52, backgroundColor: colors.white, borderBottomWidth: 1, borderBottomColor: colors.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, justifyContent: 'space-between' },
  closeBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 48 },
  closeText: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  webviewTitle: { fontSize: 15, fontWeight: '600', color: colors.text },
});

export { CStartJob };
