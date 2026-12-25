import React, {useState} from 'react';
import {ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions} from 'react-native';
import {rupees, type Shop} from './api';
import {Button, Field, green, Icon, type IconName, ink, styles as s} from './ui';

export type Profile = {full_name:string; phone:string; address:string; city:string; complete:boolean};
type Destination = 'History' | 'Saved' | 'Basket' | 'List' | 'Map';
type AccountProps = {
  name?: string; profile?: Profile; loading: boolean; shop?: Shop;
  savedCount: number; basketCount: number; total: number; unread: number;
  open: (destination: Destination) => void;
  edit: () => void; signIn: () => void; signOut: () => void;
  notifications: () => void; seller: () => void; retry: () => void;
};

function AccountRow({icon, title, detail, onPress, expanded, badge}: {
  icon: IconName; title: string; detail?: string; onPress: () => void; expanded?: boolean; badge?: number;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{expanded}} onPress={onPress}
    style={({pressed}) => [a.row, pressed && s.pressed]}>
    <Icon name={icon} size={20}/>
    <View style={s.fill}>
      <Text style={s.label}>{title}</Text>
      {!!detail && <Text style={a.detail} numberOfLines={2}>{detail}</Text>}
    </View>
    {!!badge && <Text style={a.badge}>{badge} new</Text>}
    <Icon name={expanded === undefined ? 'chevron' : expanded ? 'up' : 'down'} size={17} color="#64776F"/>
  </Pressable>;
}

export function Account({name, profile, loading, shop, savedCount, basketCount, total, unread,
  open, edit, signIn, signOut, notifications, seller, retry}: AccountProps) {
  const [help, setHelp] = useState(false);
  const {width, fontScale} = useWindowDimensions();
  const singleColumn = width / fontScale < 345;
  const signedIn = name !== undefined;
  const displayName = profile?.full_name || name || 'Welcome to Vyapaar';
  const initials = displayName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  const shortcuts: [Destination, IconName, string, string, string, string][] = [
    ['History', 'box', 'Orders', 'Track & reorder', '#E3F3E9', green],
    ['Saved', 'heart', 'Saved items', savedCount ? `${savedCount} at this shop` : 'Your favourites', '#FCE8E5', '#AD4337'],
    ['Basket', 'basket', 'Basket', basketCount ? `${basketCount} ${basketCount === 1 ? 'item' : 'items'} · ${rupees(total)}` : 'View basket', '#FFF1D8', '#934C11'],
    ['List', 'checklist', 'Shopping list', 'Add from a list', '#E9EFFC', '#345C96'],
  ];
  return <>
    <View style={a.identity}>
      <View style={a.hero}>
        <View style={a.avatar}>
          {signedIn ? <Text style={a.initials} numberOfLines={1} adjustsFontSizeToFit>{initials}</Text> :
            <Icon name="user" size={27}/>}
        </View>
        <View style={s.fill}>
          <Text accessibilityRole="header" style={a.name} numberOfLines={2}>{displayName}</Text>
          {loading ? <ActivityIndicator color="#fff" style={{alignSelf:'flex-start'}}/> :
            !signedIn ? <Pressable accessibilityRole="button" onPress={signIn} style={a.signIn}>
              <Text style={a.signInText}>Sign in or register</Text><Icon name="arrow" size={16} color="#FFE0A9"/>
            </Pressable> :
            <Text style={a.contact} numberOfLines={2}>{profile?.complete ?
              ['•••• ' + profile.phone.slice(-4), profile.city].join('  ·  ') :
              profile ? 'Add your pickup details' : 'Profile unavailable'}</Text>}
        </View>
        {profile && <Pressable accessibilityRole="button" accessibilityLabel="Edit profile" onPress={edit}
          style={({pressed}) => [a.edit, pressed && s.pressed]}><Icon name="edit" color="#fff" size={19}/></Pressable>}
      </View>
      <AccountRow icon="store" title={shop?.name || 'Choose a pickup shop'}
        detail={shop ? 'Pickup shop · ' + shop.city : 'Find nearby shops on the map'} onPress={() => open('Map')}/>
    </View>
    {signedIn && !loading && !profile && <Button secondary icon="refresh" label="Reload profile" onPress={retry}/>}
    {profile && !profile.complete && <Button label="Complete profile" icon="user" onPress={edit}/>}

    <View style={a.shortcuts}>
      {shortcuts.map(([target, icon, title, detail, backgroundColor, color]) =>
        <Pressable key={target} accessibilityRole="button" onPress={() => open(target)}
          style={({pressed}) => [a.tile, singleColumn && a.wideTile, pressed && s.pressed]}>
          <View style={[a.tileIcon, {backgroundColor}]}><Icon name={icon} color={color} size={20}/></View>
          <View style={s.fill}>
            <Text style={s.label}>{title}</Text>
            <Text style={a.detail}>{detail}</Text>
          </View>
        </Pressable>)}
    </View>

    <Text accessibilityRole="header" style={s.subtitle}>Account settings</Text>
    <View style={a.group}>
      {profile && <>
        <AccountRow icon="pin" title="Address & contact" onPress={edit}
          detail={profile.complete ? [profile.address, profile.city].join(', ') : 'Add an address and phone number'}/>
        <View style={a.line}/>
      </>}
      <AccountRow icon="bell" title="Pickup notifications" badge={unread} onPress={notifications}/>
      <View style={a.line}/>
      <AccountRow icon="help" title="Pickup & payment help" onPress={() => setHelp(!help)} expanded={help}/>
      {help && <View style={a.help}>
        <Text style={s.label}>How do I collect an order?</Text>
        <Text style={s.muted}>Open History and wait for “Ready”. Show your pickup code at the shop.</Text>
        <Text style={s.label}>Is my online payment complete?</Text>
        <Text style={s.muted}>Open the order in History. If payment is pending, tap “Check payment status” before trying again.</Text>
      </View>}
      <View style={a.line}/>
      <AccountRow icon="store" title="Switch to shopkeeper" onPress={seller}/>
    </View>
    {signedIn && <Pressable accessibilityRole="button" onPress={signOut}
      style={({pressed}) => [a.signOut, pressed && s.pressed]}>
      <Icon name="logout" size={18} color="#A23D26"/><Text style={a.signOutText}>Sign out</Text>
    </Pressable>}
  </>;
}

export function ProfileEditor({profile, busy, onSave, cancel}: {
  profile: Profile; busy: boolean; onSave: (profile: Profile) => void; cancel: () => void;
}) {
  const [draft, setDraft] = useState(profile);
  const [validation, setValidation] = useState('');
  function save() {
    const {full_name, phone, address, city} = draft;
    if (full_name.trim().length < 2) return setValidation('Enter your full name.');
    if (phone.trim().length < 7) return setValidation('Enter a phone number with at least 7 characters.');
    if (address.trim().length < 5) return setValidation('Enter your street address.');
    if (city.trim().length < 2) return setValidation('Enter your city.');
    setValidation('');
    onSave(draft);
  }
  return <>
    <Text style={s.muted}>Your name appears on pickup orders.</Text>
    <View style={s.panel}>
      <Field label="Full name" value={draft.full_name} editable={!busy} autoCapitalize="words"
        onChangeText={full_name => setDraft(p => ({...p, full_name}))} maxLength={100}/>
      <Field label="Contact number" value={draft.phone} editable={!busy} keyboardType="phone-pad"
        onChangeText={phone => setDraft(p => ({...p, phone}))} maxLength={30}/>
      <Field label="Address" value={draft.address} editable={!busy} multiline
        onChangeText={address => setDraft(p => ({...p, address}))} maxLength={300}/>
      <Field label="City" value={draft.city} editable={!busy} autoCapitalize="words"
        onChangeText={city => setDraft(p => ({...p, city}))} maxLength={100}/>
    </View>
    {!!validation && <Text accessibilityRole="alert" style={s.error}>{validation}</Text>}
    <Button label={busy ? 'Saving…' : 'Save profile'} disabled={busy} onPress={save}/>
    <Button secondary label="Cancel" disabled={busy} onPress={cancel}/>
  </>;
}

const a = StyleSheet.create({
  identity: {backgroundColor:'#fff', borderRadius:22, overflow:'hidden', borderWidth:1, borderColor:'#DCE7DE'},
  hero: {backgroundColor:green, padding:17, gap:13, flexDirection:'row', alignItems:'center', minHeight:100},
  avatar: {width:54, height:54, borderRadius:27, backgroundColor:'#FFE1AF', alignItems:'center', justifyContent:'center'},
  initials: {fontSize:21, fontWeight:'800', color:ink, maxWidth:44},
  name: {fontSize:21, letterSpacing:-.5, color:'#fff', fontWeight:'800'},
  contact: {color:'#D7F1E5', fontSize:14, marginTop:4},
  edit: {backgroundColor:'#286B55', height:44, width:44, borderRadius:22, alignItems:'center', justifyContent:'center'},
  signIn: {flexDirection:'row', gap:6, alignItems:'center', minHeight:44},
  signInText: {color:'#FFE0A9', fontSize:15, fontWeight:'700', flexShrink:1},
  shortcuts: {flexDirection:'row', flexWrap:'wrap', justifyContent:'space-between', rowGap:10},
  tile: {width:'48.5%', backgroundColor:'#fff', borderColor:'#DFE8E0', borderWidth:1, borderRadius:17,
    padding:12, minHeight:80, flexDirection:'row', gap:9, alignItems:'center'},
  wideTile: {width:'100%', minHeight:64},
  tileIcon: {alignItems:'center', justifyContent:'center', height:36, width:36, borderRadius:12},
  detail: {fontSize:12, lineHeight:17, color:'#5A6C63', marginTop:3},
  group: {backgroundColor:'#fff', borderRadius:18, borderWidth:1, borderColor:'#DFE8E0'},
  row: {minHeight:56, flexDirection:'row', alignItems:'center', gap:13, paddingHorizontal:17, paddingVertical:13},
  line: {height:1, marginLeft:50, marginRight:16, backgroundColor:'#EAF0EA'},
  badge: {fontSize:12, fontWeight:'700', color:green, backgroundColor:'#E3F3E9', borderRadius:12,
    paddingHorizontal:9, paddingVertical:4},
  help: {gap:7, paddingHorizontal:18, paddingBottom:16},
  signOut: {flexDirection:'row', alignItems:'center', justifyContent:'center', gap:8, minHeight:48},
  signOutText: {color:'#A23D26', fontSize:15, fontWeight:'700'},
});
