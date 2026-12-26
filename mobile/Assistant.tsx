import React, {useEffect, useRef, useState} from 'react';
import {AppState, DeviceEventEmitter, Linking, NativeModules, PermissionsAndroid as Permissions,
  Platform, Pressable, ScrollView, Text, View} from 'react-native';
import type {Session} from './api';
import {BACKEND_URL} from './backend';
import {Language, phrases, transactionLanguage} from './voiceLanguage';
import {Brand, Button, Icon, IconButton, styles as s, green} from './ui';
import {CatalogSkeleton} from './Skeleton';
import type {Point} from './shopLocations';

type Role = 'seller' | 'customer';
type Update = {role: Role; body: string; shopId: number; id?: string; language?: Language;
  event: 'alert' | 'expired' | 'offline' | 'connected' | 'changed'};
export type PickupNotice = {id: string; body: string; shopId: number; language: Language};
export const assistant = NativeModules.VyapaarAssistant as {
  locationEnabled(): Promise<boolean>;
  locate(): Promise<Point & {accuracy: number}>;
  speak(base: string, token: string, language: Language, text: string): Promise<boolean>;
  listen(base: string, token: string, language: string): Promise<{text: string; language: string}>;
  stopVoice(): void;
  listenStock?(language:string): Promise<string>;
  stopStock?(): void;
  setVoiceSpeakerEnabled?(enabled: boolean): void;
  loadSession?(role: SessionRole): Promise<string | null>;
  saveSession?(role: SessionRole, session: string): Promise<void>;
  clearSession?(role: SessionRole): Promise<void>;
  watch(role: Role, token: string, url: string, audio: boolean): void;
  unwatch(role: Role): void;
};
export type SessionRole = 'customer' | 'shopkeeper';
const {ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION, POST_NOTIFICATIONS, RECORD_AUDIO} = Permissions.PERMISSIONS;

function isSession(value: unknown): value is Session {
  if (!value || typeof value !== 'object') return false;
  const session = value as Record<string, unknown>;
  const account = session.account;
  if (!account || typeof account !== 'object') return false;
  const details = account as Record<string, unknown>;
  return typeof session.access_token === 'string' && session.access_token.length > 0 &&
    typeof details.id === 'number' && typeof details.full_name === 'string' &&
    (details.role === 'customer' || details.role === 'shopkeeper');
}

export async function loadStoredSession(role: SessionRole) {
  const serialized = await assistant.loadSession?.(role);
  if (!serialized) return undefined;
  const value: unknown = JSON.parse(serialized);
  if (!isSession(value) || value.account.role !== role) {
    throw new Error('The saved sign-in is invalid. Please sign in again.');
  }
  return value;
}

export async function saveStoredSession(role: SessionRole, session: Session) {
  if (!assistant.saveSession) {
    throw new Error('Secure sign-in storage is unavailable. Install the latest app version to keep you signed in.');
  }
  await assistant.saveSession(role, JSON.stringify(session));
}

export async function clearStoredSession(role: SessionRole) {
  await assistant.clearSession?.(role);
}

export function LocationGate({children}: {children: React.ReactNode}) {
  const [status, setStatus] = useState<'checking' | 'permission' | 'disabled' | 'ready' | 'blocked'>('checking');
  const [started, setStarted] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState('');
  const revision = useRef(0);

  async function check() {
    const id = ++revision.current;
    try {
      const enabled = await assistant.locationEnabled();
      const allowed = await Permissions.check(ACCESS_COARSE_LOCATION);
      if (revision.current !== id) return;
      if (!enabled) setStatus('disabled');
      else if (!allowed) setStatus(old => old === 'blocked' ? old : 'permission');
      else { setStarted(true); setStatus('ready'); setMessage(''); }
    } catch { setStatus('blocked'); setMessage('Could not check location. Check your app settings and try again.'); }
  }

  useEffect(() => {
    void check();
    const changes = DeviceEventEmitter.addListener('locationChanged', () => void check());
    const resume = AppState.addEventListener('change', next => { if (next === 'active') void check(); });
    return () => { changes.remove(); resume.remove(); };
  }, []);

  async function enable() {
    setWorking(true);
    try {
      if (status === 'disabled') await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      else if (status === 'blocked') await Linking.openSettings();
      else {
        const grants = await Permissions.requestMultiple([ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION]);
        if (grants[ACCESS_COARSE_LOCATION] === 'never_ask_again') setStatus('blocked');
        else await check();
      }
    } catch { setMessage('Open Android Settings to allow location for Vyapaar.'); }
    finally { setWorking(false); }
  }

  return <>
    {started && <View style={[s.fill, status !== 'ready' && {display:'none'}]}>{children}</View>}
    {status !== 'ready' && <ScrollView contentContainerStyle={[s.content, status !== 'checking' && {flexGrow:1, justifyContent:'center'}]}>
      <Brand />
      {status === 'checking' ? <CatalogSkeleton/> : <>
        <View style={{alignSelf:'flex-start', backgroundColor:'#E3F1E9', borderRadius:34, padding:17}}>
          <Icon name="pin" size={32} />
        </View>
        <Text style={s.title}>{status === 'disabled' ? 'Turn on location' : 'Find pickup shops near you'}</Text>
        <Text style={s.muted}>Vyapaar needs location access while you use the app. Voice search uses your current position to find nearby stock. Shopkeepers can share a pickup pin.</Text>
        {status === 'blocked' && <Text style={s.notice}>Open Permissions → Location and allow access while using the app.</Text>}
        {!!message && <Text style={s.error}>{message}</Text>}
        <Button icon="pin" label={status === 'disabled' ? 'Open location settings' : status === 'blocked' ? 'Open app settings' : 'Allow location'}
          disabled={working} onPress={() => void enable()} />
        <Button secondary label="Check again" disabled={working} onPress={() => void check()} />
      </>}
    </ScrollView>}
  </>;
}

export async function enableNotifications() {
  if (Number(Platform.Version) >= 33 && !(await Permissions.check(POST_NOTIFICATIONS))) {
    return await Permissions.request(POST_NOTIFICATIONS) === 'granted';
  }
  return true;
}

export function usePickupAlerts(role: Role, token: string | undefined, onChange: () => void,
  onExpired: () => void, audio = false, orderId?: string) {
  const [alert, setAlert] = useState<Update>();
  const [notifications, setNotifications] = useState<PickupNotice[]>([]);
  const [offline, setOffline] = useState(false);
  const [denied, setDenied] = useState(false);
  const callbacks = useRef({onChange, onExpired});
  callbacks.current = {onChange, onExpired};
  useEffect(() => {
    setAlert(undefined); setNotifications([]); setOffline(false); setDenied(false);
    if (!token) return;
    const events = DeviceEventEmitter.addListener('pickupUpdate', (event: Update) => {
      if (event.role !== role) return;
      if (event.event === 'alert') {
        setAlert(event);
        if (event.id && event.body) {
          const notice = {id:event.id, body:event.body, shopId:event.shopId, language:event.language ?? 'en-IN'};
          setNotifications(previous => [notice, ...previous.filter(item => item.id !== notice.id)]);
          if (role === 'customer' && AppState.currentState === 'active') {
            void speak(token, notice.language, notice.body).catch(() => undefined);
          }
        }
      }
      if (event.event === 'expired') callbacks.current.onExpired();
      if (event.event === 'changed') {
        callbacks.current.onChange();
      }
      if (event.event === 'offline' || event.event === 'connected') setOffline(event.event === 'offline');
    });
    const settings = AppState.addEventListener('change', state => {
      if (state === 'active' && Number(Platform.Version) >= 33) {
        void Permissions.check(POST_NOTIFICATIONS).then(granted => { if (granted) setDenied(false); });
      }
    });
    return () => { events.remove(); settings.remove(); assistant.unwatch(role); };
  }, [role, token]);
  useEffect(() => {
    if (!token) return;
    let disposed = false;
    async function start() {
      if (role === 'seller' || orderId) {
        const granted = role === 'seller' ? await enableNotifications().catch(() => false)
          : Number(Platform.Version) < 33 || await Permissions.check(POST_NOTIFICATIONS);
        if (!disposed) setDenied(!granted);
      }
      if (!disposed && token) assistant.watch(role, token, BACKEND_URL.replace(/\/+$/, '') + '/api/v1/pickup/updates', audio);
    }
    void start();
    return () => { disposed = true; };
  }, [role, token, audio, orderId]);
  return {
    notifications,
    dismissNotification: (id: string) => setNotifications(previous => previous.filter(item => item.id !== id)),
    render: (open: (shopId: number) => void) => <>
    {offline && <Text style={s.notice}>Live alerts unavailable. Retrying automatically. Refresh Orders to check.</Text>}
    {denied && <Pressable onPress={() => void Linking.openSettings()} accessibilityRole="button">
      <Text style={s.notice}>Phone alerts are off. Tap to allow notifications in Settings.</Text>
    </Pressable>}
    {role === 'seller' && alert && <View style={[s.row, {paddingHorizontal:14, paddingVertical:7, backgroundColor:'#E3F1E9'}]}>
      <Pressable style={s.fill} accessibilityRole="button" onPress={() => { open(alert.shopId); setAlert(undefined); }}>
        <Text accessibilityLiveRegion="polite" style={s.label} numberOfLines={3}>{alert.body}</Text>
        <Text style={{color:green, fontWeight:'700'}}>View orders →</Text>
      </Pressable>
      <IconButton name="close" label="Dismiss alert" onPress={() => setAlert(undefined)} />
    </View>}
    </>,
  };
}

const speechBase = BACKEND_URL.replace(/\/+$/, '') + '/api/v1/assistant';
export function speak(token: string, language: Language, text: string) {
  return assistant.speak(speechBase, token, language, text);
}

// Closing, typing or tapping a choice cancels the current turn and any pending microphone restart.
export function useVoice(token: string, language: Language | undefined, onText: (text: string, locale: Language) => void,
  onExpired?: () => void) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [error, setError] = useState('');
  const revision = useRef(0);
  const askingPermission = useRef(false);
  const receive = useRef(onText);
  receive.current = onText;
  function stop() {
    revision.current++;
    assistant.stopVoice();
    setListening(false);
    setTranscribing(false);
    setError('');
  }
  useEffect(() => {
    const background = AppState.addEventListener('change', state => {
      // The Android permission dialog temporarily pauses the activity.
      if (state !== 'active' && !askingPermission.current) stop();
    });
    const disabled = DeviceEventEmitter.addListener('locationChanged', enabled => { if (!enabled) stop(); });
    const processing = DeviceEventEmitter.addListener('transcribing', () => setTranscribing(true));
    return () => { background.remove(); disabled.remove(); processing.remove(); revision.current++; assistant.stopVoice(); };
  }, []);
  async function listen(locale = language) {
    stop();
    const id = revision.current;
    try {
      if (!(await Permissions.check(RECORD_AUDIO))) {
        askingPermission.current = true;
        try {
          if (await Permissions.request(RECORD_AUDIO) !== 'granted') {
            setError('Allow the microphone in Settings or type below.');
            return;
          }
        } finally { askingPermission.current = false; }
      }
      if (!(await assistant.locationEnabled()) || revision.current !== id || AppState.currentState !== 'active') return;
      setListening(true);
      const result = await assistant.listen(speechBase, token, locale ?? '');
      if (id !== revision.current) return;
      const selected = transactionLanguage(locale, result.language);
      setListening(false); setTranscribing(false);
      receive.current(result.text, selected);
    } catch (failure) {
      if (id !== revision.current) return;
      setListening(false); setTranscribing(false);
      const code = (failure as {code?: string} | null)?.code;
      if (code === 'AUTH' && onExpired) { onExpired(); return; }
      const copy = phrases[locale ?? 'en-IN'];
      if (code !== 'STOP') setError(code === 'NO_SPEECH' ? copy.retry :
        code === 'CONFIG' && !locale ? 'Gnani speech is not configured. Type your request below.' : copy.unavailable);
    }
  }
  async function say(text: string, reply: boolean, locale = language ?? 'en-IN') {
    stop();
    const id = revision.current;
    if (AppState.currentState !== 'active' || !(await assistant.locationEnabled().catch(() => false)) || id !== revision.current) return;
    const spoken = await speak(token, locale, text).catch(() => false);
    if (id !== revision.current) return;
    if (spoken && reply) void listen(locale);
    if (!spoken) setError(phrases[locale].unavailable);
  }
  return {listening, transcribing, error, listen, stop, say};
}
