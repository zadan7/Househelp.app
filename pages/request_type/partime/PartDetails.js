import React, { useState } from 'react';
import { Alert } from 'react-native';
import { Screen, ScreenHeader, Card, Field, Button } from '../../../component/ui';
import { db, auth } from '../../firebase';
import NigerianStateAndLGASelector from '../../../component/NigerianStateAndLGASelector';

function PartDetails({ navigation, route }) {
  const { chores = [], total = 0, apartment = '' } = route?.params || {};
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [email, setEmail] = useState('');
  const [state, setState] = useState('');
  const [LGA, setLga] = useState('');
  const [errors, setErrors] = useState({});

  const clear = (k) => errors[k] && setErrors((p) => ({ ...p, [k]: undefined }));

  const validate = () => {
    const e = {};
    if (!name.trim()) e.name = 'Name is required.';
    if (!/^\d{10,15}$/.test(phone.trim())) e.phone = 'Phone number must be 10-15 digits.';
    if (!address.trim()) e.address = 'Address is required.';
    if (!/\S+@\S+\.\S+/.test(email.trim())) e.email = 'Invalid email format.';
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const done = async () => {
    if (loading) return;
    if (!chores.length) {
      return Alert.alert('No chores selected', 'Please choose your chores first.', [
        { text: 'OK', onPress: () => navigation.navigate('partime') },
      ]);
    }
    if (!validate()) return Alert.alert('Check your details', 'Please correct the highlighted fields.');
    if (!state || !LGA) return Alert.alert('Location needed', 'Please select your state and LGA.');
    setLoading(true);
    try {
      // Anonymous sign-in gives the guest a real uid so the request can be tied to them
      // (enable Anonymous in Firebase console > Authentication). Ordering still works if it fails.
      let uid = null;
      try {
        uid = auth.currentUser?.uid || (await auth.signInAnonymously()).user.uid;
      } catch (e) {}
      await db.collection('requests').add({
        clientId: uid,
        isGuest: true,
        clientName: name.trim(),
        phone: phone.trim(),
        email: email.trim().toLowerCase(),
        address: address.trim(),
        state,
        lga: LGA,
        apartmentType: apartment,
        location: null,
        requestType: 'Part-time',
        chores,
        totalCost: chores.reduce((s, c) => s + (Number(c.price) || 0), 0),
        createdAt: new Date(),
        status: 'pending',
      });
      Alert.alert('Request sent', 'We have received your request and will contact you shortly.', [
        { text: 'OK', onPress: () => navigation.reset({ index: 0, routes: [{ name: 'Home' }] }) },
      ]);
    } catch (e) {
      Alert.alert('Error', 'Could not send your request. Check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <ScreenHeader title="Your information" subtitle="Tell us how to reach you." onBack={() => navigation.goBack()} />
      <Card>
        <Field label="Full name" value={name} onChangeText={(t) => { setName(t); clear('name'); }} error={errors.name} />
        <Field label="Phone number" value={phone} onChangeText={(t) => { setPhone(t); clear('phone'); }} error={errors.phone} keyboardType="phone-pad" />
        <NigerianStateAndLGASelector state={state} lga={LGA} onStateChange={setState} onLGAChange={setLga} />
        <Field label="Address" value={address} onChangeText={(t) => { setAddress(t); clear('address'); }} error={errors.address} />
        <Field label="Email" value={email} onChangeText={(t) => { setEmail(t); clear('email'); }} error={errors.email} keyboardType="email-address" autoCapitalize="none" />
      </Card>
      <Button title="Send request" onPress={done} loading={loading} disabled={loading} />
    </Screen>
  );
}

export { PartDetails };
