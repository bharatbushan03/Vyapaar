import React, { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { api, errorMessage, Session } from './api';
import { Button, Field, Icon, green, styles as s } from './ui';
import { ShopLocationPicker, type ShopAddress } from './ShopLocationPicker';

export function MobileSignIn({ role, onSignedIn }: {
  role: 'shopkeeper' | 'customer';
  onSignedIn: (session: Session) => void;
}) {
  const customer = role === 'customer';
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [fullName, setFullName] = useState('');
  const [shopName, setShopName] = useState('');
  const [shopType, setShopType] = useState('');
  const [location, setLocation] = useState<ShopAddress>();
  const [phone, setPhone] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [error, setError] = useState('');

  async function submit() {
    if (submitting.current) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.');
      return;
    }
    if (!password) { setError('Enter your password.'); return; }
    if (register && (fullName.trim().length < 2 || password.length < 12)) {
      setError('Enter your name and a password of at least 12 characters.');
      return;
    }
    if (register && !customer && (shopName.trim().length < 2 || shopType.trim().length < 2 ||
      !location || phone.trim().length < 7)) {
      setError('Complete your shop name, type, map location and contact number.');
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError('');
    try {
      if (register && !customer) {
        const selectedLocation = location;
        if (!selectedLocation) {
          setError('Choose your shop location on the map.');
          return;
        }
        await api('/auth/shop-applications', {method:'POST', body:JSON.stringify({
          email:email.trim(), password, full_name:fullName.trim(), shop_name:shopName.trim(),
          shop_type:shopType.trim(), city:selectedLocation.city, address:selectedLocation.address, phone:phone.trim(),
          latitude:selectedLocation.latitude, longitude:selectedLocation.longitude,
        })});
        setPassword('');
        setSubmitted(true);
        return;
      }
      const signedIn = await api<Session>(register ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password, channel: 'mobile', ...(register ? { full_name: fullName.trim() } : {}) }),
      });
      if (signedIn.account.role !== role) {
        void api('/auth/logout', { method: 'POST' }, signedIn.access_token).catch(() => undefined);
        throw new Error(customer ? 'Use a customer account here. Sellers can log in under Shopkeeper.' : 'Use your shopkeeper account here.');
      }
      setPassword('');
      onSignedIn(signedIn);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return <View style={auth.form}>
    <View style={s.row}>
      <View style={[s.fill, {gap:5}]}>
        <Text style={s.title}>{register ? customer ? 'Create account' : 'Apply for a shop' : customer ? 'Customer login' : 'Shopkeeper login'}</Text>
        <Text style={s.muted}>{customer ? 'Track your orders and find pickup codes.' : 'Manage stock, scan products and prepare pickups.'}</Text>
      </View>
      <Image style={auth.image} source={customer ? require('./assets/groceries/basket.png') : require('./assets/groceries/convenience_store.png')}/>
    </View>
    {register && <Field label="Full name" placeholder="Your pickup name" autoComplete="name" value={fullName}
      editable={!busy} onChangeText={setFullName} maxLength={100} />}
    {register && !customer && <>
      <Field label="Shop name" value={shopName} onChangeText={setShopName} maxLength={160} />
      <Field label="Type of shop" placeholder="Grocery, pharmacy, bakery…" value={shopType} onChangeText={setShopType} maxLength={100} />
      <ShopLocationPicker value={location} disabled={busy} onChange={setLocation} />
      <Field label="Contact number" keyboardType="phone-pad" value={phone} onChangeText={setPhone} maxLength={30} />
    </>}
    <Field label="Email address" placeholder="you@example.com" keyboardType="email-address" autoComplete="email"
      autoCapitalize="none" autoCorrect={false} value={email} onChangeText={setEmail} maxLength={254} editable={!busy} />
    <View style={s.field}>
      <Text style={s.label}>Password</Text>
      <View style={auth.password}>
        <TextInput accessibilityLabel="Password" style={[s.input, {paddingRight:52}]} placeholderTextColor="#78847f"
          placeholder={register ? 'At least 12 characters' : 'Enter your password'}
          secureTextEntry={!visible} autoComplete={register ? 'new-password' : 'current-password'}
          autoCorrect={false} autoCapitalize="none" value={password} onChangeText={setPassword}
          editable={!busy} maxLength={128} returnKeyType="done" onSubmitEditing={() => void submit()} />
        <Pressable style={auth.reveal} accessibilityRole="button" accessibilityLabel={visible ? 'Hide password' : 'Show password'}
          onPress={() => setVisible(value => !value)}><Icon name={visible ? 'hidden' : 'eye'}/></Pressable>
      </View>
    </View>
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    {submitted && <Text style={s.notice}>Application submitted. A platform administrator must approve it before you can sign in.</Text>}
    <Button label={busy ? 'Please wait…' : register ? customer ? 'Create account' : 'Submit application' : 'Log in'} disabled={busy || submitted} onPress={() => void submit()} />
    <Pressable accessibilityRole="button" disabled={busy} style={auth.toggle}
      onPress={() => { setRegister(!register); setSubmitted(false); setError(''); setVisible(false); }}>
      <Text style={s.muted}>{register ? 'Have an account? ' : 'New to Vyapaar? '}
        <Text style={[s.label, {color:green}]}>{register ? 'Log in' : customer ? 'Create account' : 'Apply for a shop'}</Text>
      </Text>
    </Pressable>
  </View>;
}

const auth = StyleSheet.create({
  form: { gap:19, paddingTop:10 },
  image: { width:86, height:86 },
  password: { justifyContent:'center' },
  reveal: { position:'absolute', right:2, padding:13 },
  toggle: { alignItems:'center', justifyContent:'center', minHeight:44 },
});
