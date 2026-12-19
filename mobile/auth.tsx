import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { api, errorMessage, Session } from './api';
import { Button, Field, styles as s } from './ui';

export function MobileSignIn({ role, onSignedIn }: { role: 'shopkeeper' | 'customer'; onSignedIn: (session: Session) => void }) {
  const [register, setRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!email.trim() || !password || busy) return;
    if (register && (fullName.trim().length < 2 || password.length < 12)) {
      setError('Enter your name and a password of at least 12 characters.'); return;
    }
    setBusy(true); setError('');
    try {
      const signedIn = await api<Session>(register ? '/auth/register' : '/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password, channel: 'mobile', ...(register ? { full_name: fullName.trim() } : {}) }),
      });
      if (signedIn.account.role !== role) {
        await api('/auth/logout', { method: 'POST' }, signedIn.access_token).catch(() => undefined);
        throw new Error(role === 'customer' ? 'Sign in with a customer account.' : 'Sign in with your shopkeeper account.');
      }
      setPassword('');
      onSignedIn(signedIn);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  return <View style={s.panel}>
    <Text style={s.subtitle}>{register ? 'Create customer account' : role === 'shopkeeper' ? 'Shopkeeper sign-in' : 'Customer sign-in'}</Text>
    {register && <Field label="Full name" autoComplete="name" value={fullName} onChangeText={setFullName} maxLength={100} />}
    <Field label="Email address" keyboardType="email-address" autoComplete="email" autoCapitalize="none" autoCorrect={false}
      value={email} onChangeText={setEmail} maxLength={254} />
    <Field label="Password" secureTextEntry autoComplete={register ? 'new-password' : 'current-password'}
      autoCapitalize="none" value={password} onChangeText={setPassword} maxLength={128} />
    {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
    <Button label={busy ? 'Continuing…' : register ? 'Create account' : 'Sign in'}
      disabled={busy || !email.trim() || !password} onPress={() => void submit()} />
    {role === 'customer' && <Button secondary disabled={busy}
      label={register ? 'Already registered? Sign in' : 'Create a customer account'}
      onPress={() => { setRegister(value => !value); setError(''); }} />}
  </View>;
}
