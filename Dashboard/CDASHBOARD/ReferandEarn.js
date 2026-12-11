import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, Share } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { Cmenu } from '../../component/Menu';
import { Header2 } from '../../component/Header';
import { Card, Button } from '../../component/ui';
import { colors, space, radius, type, shadow } from '../../component/theme';
import { useActions, useRole, useUser } from '../../store';
import { db } from '../../pages/firebase';
import { referralCodeFor } from '../../services/referrals';

const ReferAndEarn = ({ navigation }) => {
  const user = useUser();
  const role = useRole();
  const { updateUser } = useActions();
  const [referrals, setReferrals] = useState([]);
  const [earnings, setEarnings] = useState(0);
  const referralCode = user?.verificationCode
    ? String(user.verificationCode).trim().toUpperCase()
    : user?.referralCode || referralCodeFor({
      id: user?.id,
      firstname: user?.firstname,
      lastname: user?.lastname,
      email: user?.email,
    });

  useEffect(() => {
    if (!user?.id) return undefined;

    const collection = role === 'househelp' ? 'househelps' : 'clients';
    if (user.referralCode !== referralCode) {
      updateUser({ referralCode });
      db.collection(collection).doc(user.id).set({ referralCode }, { merge: true }).catch(() => {});
    }

    const unsubReferrals = db.collection('referrals').where('referrerId', '==', user.id).onSnapshot(
      (snap) => setReferrals(snap.docs.map((doc) => ({ id: doc.id, ...doc.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))),
      () => setReferrals([])
    );
    const unsubPayouts = db.collection('referralPayouts').where('referrerId', '==', user.id).onSnapshot(
      (snap) => setEarnings(snap.docs.reduce((sum, doc) => sum + (Number(doc.data()?.amount) || 0), 0)),
      () => setEarnings(0)
    );
    return () => { unsubReferrals(); unsubPayouts(); };
  }, [user?.id, user?.referralCode, role]);

  const copyToClipboard = async () => {
    await Clipboard.setStringAsync(referralCode);
    Alert.alert('Copied', `Referral code "${referralCode}" copied.`);
  };

  const shareReferral = async () => {
    try {
      await Share.share({
        message: `Join Househelp.ng and use my referral code ${referralCode} when you create your account.`,
      });
    } catch (_error) {
      Alert.alert('Could not share', 'Please try again.');
    }
  };

  const completed = referrals.filter((item) => item.status === 'completed').length;
  const pending = referrals.length - completed;

  return (
    <View style={styles.root}>
      <Header2 />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Ionicons name="gift-outline" size={30} color={colors.primary} />
          </View>
          <Text style={styles.heroTitle}>Refer & Earn</Text>
          <Text style={styles.heroText}>Invite friends to Househelp.ng and track their sign-ups here.</Text>
        </View>

        <Card title="Your referral code" icon="ticket-outline">
          <View style={styles.codeBox}>
            <Text style={styles.code}>{referralCode}</Text>
            <TouchableOpacity style={styles.copyBtn} onPress={copyToClipboard} accessibilityLabel="Copy referral code">
              <Ionicons name="copy-outline" size={22} color={colors.primary} />
            </TouchableOpacity>
          </View>
        </Card>

        <Card title="Referral earnings" icon="wallet-outline">
          <Text style={styles.earnings}>₦{Number(earnings || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</Text>
          <Text style={styles.meta}>1% of every confirmed qualifying job or fee.</Text>
        </Card>

        <View style={styles.stats}>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{referrals.length}</Text>
            <Text style={styles.statLabel}>Invited</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{pending}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.stat}>
            <Text style={styles.statValue}>{completed}</Text>
            <Text style={styles.statLabel}>Completed</Text>
          </View>
        </View>

        <Card title="How it works" icon="information-circle-outline">
          <Text style={styles.step}>1. Share your code with a friend.</Text>
          <Text style={styles.step}>2. They enter it while creating a client account.</Text>
          <Text style={styles.step}>3. Their sign-up appears in your referral list.</Text>
        </Card>

        {referrals.length ? (
          <Card title="Your referrals" icon="people-outline">
            {referrals.map((item) => (
              <View key={item.id} style={styles.referralRow}>
                <View style={styles.referralIcon}><Ionicons name="person-outline" size={18} color={colors.primary} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={type.h2} numberOfLines={1}>{item.referredName || 'New member'}</Text>
                  <Text style={styles.meta}>{item.status === 'completed' ? 'Completed' : 'Sign-up pending'}</Text>
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <Card title="Your referrals" icon="people-outline">
            <Text style={styles.meta}>No referrals yet. Share your code to get started.</Text>
          </Card>
        )}

        <Button title="Share Referral Code" onPress={shareReferral} />
      </ScrollView>

      <Cmenu navigation={navigation} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space.lg, paddingBottom: 110 },
  hero: { alignItems: 'center', backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: space.xl, marginBottom: space.lg, gap: space.sm },
  heroIcon: { width: 60, height: 60, borderRadius: 30, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', ...shadow },
  heroTitle: { ...type.h1 },
  heroText: { ...type.body, color: colors.muted, textAlign: 'center' },
  codeBox: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, borderRadius: radius.md,
    backgroundColor: colors.primarySoft, paddingVertical: space.sm, paddingLeft: space.lg, paddingRight: space.sm,
  },
  code: { fontSize: 20, fontWeight: '800', letterSpacing: 1.2, color: colors.text },
  copyBtn: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', gap: space.sm, marginVertical: space.md },
  stat: { flex: 1, minHeight: 72, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  statValue: { ...type.h1, color: colors.primary },
  statLabel: { color: colors.muted, fontSize: 12 },
  earnings: { ...type.h1, color: colors.primary, marginBottom: 2 },
  step: { ...type.body, color: colors.text, marginVertical: 3 },
  meta: { color: colors.muted, fontSize: 13 },
  referralRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  referralIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft },
});

export { ReferAndEarn };
