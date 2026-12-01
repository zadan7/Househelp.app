import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Alert, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { db } from '../pages/firebase';
import { signOut } from '../services/auth';
import { isAdminUser, ADMIN_EMAIL } from '../services/admin';
import { setCommissionDecision, setRequestFeeDecision, FlowError } from '../services/jobFlow';
import { Card, InfoRow, Button } from '../component/ui';
import { colors, space, radius, type, shadow } from '../component/theme';

const naira = (n) => `₦${Number(n || 0).toLocaleString()}`;
const when = (ms) => (ms ? new Date(Number(ms)).toLocaleString() : '—');
const sum = (list, f) => list.reduce((s, x) => s + (Number(f(x)) || 0), 0);

// Live list for one query; each page re-renders as money is confirmed.
const useLive = (make, deps = []) => {
  const [rows, setRows] = useState([]);
  useEffect(() => {
    const unsub = make().onSnapshot(
      (qs) => setRows(qs.docs.map((d) => ({ id: d.id, ...d.data() }))),
      (e) => console.log('admin listener', e?.code)
    );
    return () => unsub();
  }, deps);
  return rows;
};

function AdminDashboard({ navigation }) {
  const insets = useSafeAreaInsets();
  const [ok, setOk] = useState(false);
  const [tab, setTab] = useState('commissions');
  const [busyId, setBusyId] = useState(null);

  // Only the owner's signed-in account may see this screen.
  useEffect(() => {
    if (isAdminUser()) setOk(true);
    else navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
  }, []);

  const claimed = useLive(() => db.collection('partimeRequest').where('commissionStatus', '==', 'claimed'));
  const owed = useLive(() => db.collection('partimeRequest').where('commissionStatus', '==', 'owed'));
  const received = useLive(() => db.collection('partimeRequest').where('commissionStatus', '==', 'confirmed'));
  const feesClaimed = useLive(() => db.collection('fulltimeRequest').where('requestFee.status', '==', 'claimed'));
  const feesConfirmed = useLive(() => db.collection('fulltimeRequest').where('requestFee.status', '==', 'confirmed'));

  const totals = useMemo(
    () => ({
      awaiting: sum(claimed, (j) => j.commission) + sum(feesClaimed, (f) => f.requestFee?.amount),
      outstanding: sum(owed, (j) => j.commission),
      received: sum(received, (j) => j.commission) + sum(feesConfirmed, (f) => f.requestFee?.amount),
    }),
    [claimed, owed, received, feesClaimed, feesConfirmed]
  );

  const decide = (title, text, confirmed, run, id) =>
    Alert.alert(title, text, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: confirmed ? 'Yes, received' : 'Not received',
        style: confirmed ? 'default' : 'destructive',
        onPress: async () => {
          setBusyId(id);
          try {
            await run();
          } catch (e) {
            Alert.alert('Could not update', e instanceof FlowError ? e.message : 'Check your connection and try again.');
          } finally {
            setBusyId(null);
          }
        },
      },
    ]);

  const logout = async () => {
    await signOut().catch(() => {});
    navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
  };

  if (!ok) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  const Stat = ({ label, value, tint }) => (
    <View style={[styles.stat, { borderColor: tint }]}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={[styles.statValue, { color: tint }]}>{naira(value)}</Text>
    </View>
  );

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Admin</Text>
          <Text style={styles.sub}>{ADMIN_EMAIL}</Text>
        </View>
        <TouchableOpacity onPress={logout} style={styles.logout} accessibilityLabel="Log out">
          <Ionicons name="log-out-outline" size={22} color={colors.white} />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.stats}>
          <Stat label="Awaiting you" value={totals.awaiting} tint="#B7791F" />
          <Stat label="Outstanding" value={totals.outstanding} tint="#B42318" />
          <Stat label="Received" value={totals.received} tint={colors.primary} />
        </View>

        <View style={styles.tabs}>
          {[
            ['commissions', `Commissions (${claimed.length})`],
            ['fees', `Request fees (${feesClaimed.length})`],
          ].map(([k, label]) => (
            <TouchableOpacity key={k} style={[styles.tab, tab === k && styles.tabOn]} onPress={() => setTab(k)}>
              <Text style={[styles.tabText, tab === k && { color: colors.white }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {tab === 'commissions' ? (
          <>
            <Text style={styles.section}>Waiting for your confirmation</Text>
            {claimed.length === 0 ? <Text style={styles.empty}>Nothing to confirm right now.</Text> : null}
            {claimed.map((j) => (
              <Card key={j.id}>
                <Text style={type.h2}>{naira(j.commission)} from {j.househelpName || 'househelp'}</Text>
                <InfoRow label="Job price" value={naira(j.amountPaid)} />
                <InfoRow label="Client" value={j.clientName} />
                <InfoRow label="Reference" value={j.commissionReference || '—'} />
                <InfoRow label="Said paid" value={when(j.commissionClaimedAt)} />
                <InfoRow label="Job" value={j.id} last />
                <Text style={styles.hint}>Check your Moniepoint statement before confirming.</Text>
                <View style={styles.actions}>
                  <Button
                    title="Received" style={{ flex: 1 }} disabled={busyId === j.id}
                    onPress={() => decide('Confirm payment', `Did ${naira(j.commission)} from ${j.househelpName} arrive?`, true, () => setCommissionDecision(j.id, true), j.id)}
                  />
                  <Button
                    title="Not received" variant="secondary" style={{ flex: 1 }} disabled={busyId === j.id}
                    onPress={() => decide('Not received', 'The househelp will be told to pay again.', false, () => setCommissionDecision(j.id, false, 'Not received'), j.id)}
                  />
                </View>
              </Card>
            ))}

            <Text style={styles.section}>Outstanding (not paid yet) · {naira(totals.outstanding)}</Text>
            {owed.length === 0 ? <Text style={styles.empty}>No unpaid fees.</Text> : null}
            {owed.map((j) => (
              <Card key={j.id}>
                <InfoRow label="Househelp" value={j.househelpName} />
                <InfoRow label="Fee owed" value={naira(j.commission)} />
                <InfoRow label="Job completed" value={j.completedAt ? new Date(j.completedAt).toLocaleString() : '—'} last />
              </Card>
            ))}

            <Text style={styles.section}>Received</Text>
            {received.length === 0 ? <Text style={styles.empty}>Nothing confirmed yet.</Text> : null}
            {received
              .sort((a, b) => (b.commissionConfirmedAt || 0) - (a.commissionConfirmedAt || 0))
              .slice(0, 20)
              .map((j) => (
                <Card key={j.id}>
                  <InfoRow label="Househelp" value={j.househelpName} />
                  <InfoRow label="Fee" value={naira(j.commission)} />
                  <InfoRow label="Confirmed" value={when(j.commissionConfirmedAt)} last />
                </Card>
              ))}
          </>
        ) : (
          <>
            <Text style={styles.section}>Full-time request fees waiting for you</Text>
            {feesClaimed.length === 0 ? <Text style={styles.empty}>Nothing to confirm right now.</Text> : null}
            {feesClaimed.map((f) => {
              const c = f.clientData || {};
              const name = [c.firstname, c.lastname].filter(Boolean).join(' ') || 'Client';
              return (
                <Card key={f.id}>
                  <Text style={type.h2}>{naira(f.requestFee?.amount)} from {name}</Text>
                  <InfoRow label="Request" value={f.requestType} />
                  <InfoRow label="Phone" value={c.phone} />
                  <InfoRow label="Reference" value={f.requestFee?.reference || '—'} />
                  <InfoRow label="Said paid" value={when(f.requestFee?.paidAt)} last />
                  <Text style={styles.hint}>Check your Moniepoint statement before confirming.</Text>
                  <View style={styles.actions}>
                    <Button
                      title="Received" style={{ flex: 1 }} disabled={busyId === f.id}
                      onPress={() => decide('Confirm fee', `Did ${naira(f.requestFee?.amount)} from ${name} arrive?`, true, () => setRequestFeeDecision(f.id, true), f.id)}
                    />
                    <Button
                      title="Not received" variant="secondary" style={{ flex: 1 }} disabled={busyId === f.id}
                      onPress={() => decide('Not received', 'The request stays unconfirmed.', false, () => setRequestFeeDecision(f.id, false, 'Not received'), f.id)}
                    />
                  </View>
                </Card>
              );
            })}
            <Text style={styles.section}>Confirmed</Text>
            {feesConfirmed.length === 0 ? <Text style={styles.empty}>Nothing confirmed yet.</Text> : null}
            {feesConfirmed.slice(0, 20).map((f) => (
              <Card key={f.id}>
                <InfoRow label="Request" value={f.requestType} />
                <InfoRow label="Fee" value={naira(f.requestFee?.amount)} />
                <InfoRow label="Confirmed" value={when(f.requestFee?.confirmedAt)} last />
              </Card>
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { backgroundColor: colors.primary, paddingHorizontal: space.lg, paddingBottom: space.lg, flexDirection: 'row', alignItems: 'center' },
  title: { color: colors.white, fontSize: 24, fontWeight: '900' },
  sub: { color: colors.white, opacity: 0.85, fontSize: 12 },
  logout: { padding: 10 },
  content: { padding: space.lg, paddingBottom: 60 },
  stats: { flexDirection: 'row', gap: space.sm },
  stat: { flex: 1, backgroundColor: colors.white, borderRadius: radius.md, borderWidth: 1.5, padding: space.md, ...shadow },
  statLabel: { fontSize: 11, color: colors.muted, fontWeight: '700' },
  statValue: { fontSize: 16, fontWeight: '900', marginTop: 2 },
  tabs: { flexDirection: 'row', gap: space.sm, marginVertical: space.lg },
  tab: { flex: 1, paddingVertical: 10, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', backgroundColor: colors.white },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabText: { fontWeight: '800', color: colors.text, fontSize: 13 },
  section: { ...type.h2, marginTop: space.lg, marginBottom: space.sm },
  empty: { color: colors.muted, marginBottom: space.sm },
  hint: { color: colors.muted, fontSize: 12, marginVertical: space.sm },
  actions: { flexDirection: 'row', gap: space.sm },
});

export { AdminDashboard };
