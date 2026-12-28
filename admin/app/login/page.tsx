'use client';

import { useState } from 'react';
import { api, message, type Session } from '../../lib/api';
import { saveSession } from '../../lib/management-session';
import { PublicNav } from '../public-nav';
import AccessCard from '../access-card';

export default function LoginPage() {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(email: string, password: string, remember: boolean) {
    setBusy(true);
    setError('');
    try {
      const signed = await api<Session>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, channel: 'management' }),
      });
      saveSession(signed, remember);
      location.assign('/console');
    } catch (error) {
      setError(message(error));
      setBusy(false);
    }
  }
  return (
    <>
      <PublicNav />
      <AccessCard submit={submit} error={error} busy={busy} />
    </>
  );
}
