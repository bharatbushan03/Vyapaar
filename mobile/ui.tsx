import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import type { Shop } from './api';

export const green = '#10543F';
export const ink = '#152E25';
export const orange = '#FFAC51';

export function BrandMark({size = 32}: {size?: number}) {
  return <Image source={require('./assets/vyapaar.png')} accessible={false}
    style={{width:size, height:size}} />;
}

export function Brand() {
  return <View style={styles.brandRow} accessible accessibilityLabel="Vyapaar">
    <BrandMark/>
    <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.15} style={styles.brand}>
      vyapaar<Text style={{color:'#FFB649'}}>.</Text>
    </Text>
  </View>;
}
const glyphs = {
  basket: 58602, pin: 57617, map: 57616, home: 57589, store: 58340, user: 58472,
  heart: 57586, search: 57681, checklist: 57808, receipt: 58796, plus: 57661, minus: 57628,
  close: 57778, check: 57452, arrow: 57417, sort: 58237, eye: 57530, hidden: 57531,
  center: 57516, directions: 57635, done: 57894,
  sparkles: 58386, bell: 57433, box: 57641, camera: 57444, image: 57590, refresh: 57669, login: 57613,
  trash: 57742, repeat: 57672, mic: 57624,
  chevron: 57455, down: 57453, up: 57456, edit: 57849, logout: 57614, help: 57474, back: 57416,
};
export type IconName = keyof typeof glyphs;

export function Icon({ name, size = 20, color = green }: { name: IconName; size?: number; color?: string }) {
  return <Text accessible={false} importantForAccessibility="no" allowFontScaling={false}
    style={{ fontFamily: 'lucide', fontSize: size, color, includeFontPadding: false }}>
    {String.fromCodePoint(glyphs[name])}
  </Text>;
}

export function Button({ label, onPress, secondary, disabled, icon }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean; icon?: IconName;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }}
    disabled={disabled} onPress={onPress}
    style={({pressed}) => [styles.button, secondary && styles.secondary, disabled && styles.disabled, pressed && styles.pressed]}>
    {icon && <Icon name={icon} size={18} color={secondary ? green : '#fff'} />}
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}

export function IconButton({ name, label, onPress, active, disabled }: {
  name: IconName; label: string; onPress: () => void; active?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{selected: active, disabled}}
    onPress={onPress} disabled={disabled} hitSlop={4}
    style={({pressed}) => [styles.iconButton, active && styles.active, pressed && styles.pressed, disabled && styles.disabled]}>
    <Icon name={name} color={active ? '#fff' : green} />
  </Pressable>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor="#78847f" selectionColor={green}
      style={styles.input} {...props} /></View>;
}

export function Options({ options, value, onChange }: { options: string[]; value: string; onChange: (choice: string) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.optionsScroll}
    contentContainerStyle={styles.options} keyboardShouldPersistTaps="handled">
    {options.map(option => <Pressable accessibilityRole="button" accessibilityState={{ selected: option === value }}
      key={option} onPress={() => onChange(option)} style={[styles.chip, option === value && styles.selectedChip]}>
      <Text style={[styles.label, option === value && styles.selectedLabel]}>{option}</Text>
    </Pressable>)}
  </ScrollView>;
}

export function StorePicker({ shops, shopId, onChange }: { shops: Shop[]; shopId?: number; onChange: (id: number) => void }) {
  const shop = shops.find(item => item.id === shopId);
  if (!shop) return null;
  if (shops.length === 1) return <Text style={styles.muted}>{shop.name} · {shop.city}</Text>;
  const label = (item: Shop) => `${item.name} · ${item.city} (${item.id})`;
  return <Options options={shops.map(label)} value={label(shop)} onChange={choice => {
    const selected = shops.find(item => label(item) === choice);
    if (selected && selected.id !== shopId) onChange(selected.id);
  }} />;
}

export const styles = StyleSheet.create({
  page: { flex:1, backgroundColor:'#FAFBF7' },
  content: { padding:18, paddingBottom:38, gap:15, maxWidth:740, alignSelf:'center', width:'100%' },
  header: { flexDirection:'row', alignItems:'center', gap:8, paddingHorizontal:17, paddingVertical:9, backgroundColor:'#FAFBF7' },
  brandRow: { flexDirection:'row', alignItems:'center', gap:7, flexShrink:1 },
  brand: { fontSize:25, fontWeight:'900', letterSpacing:-1.4, color:'#104837', flexShrink:1 },
  title: { fontSize:28, color:ink, letterSpacing:-1, fontWeight:'800', flexShrink:1 },
  subtitle: { fontSize:18, color:ink, letterSpacing:-.4, fontWeight:'800', flexShrink:1 },
  label: { color:ink, fontWeight:'700', fontSize:14, flexShrink:1 },
  muted: { color:'#5C6C65', lineHeight:20, fontSize:14 },
  button: { flexDirection:'row', gap:7, backgroundColor:green, borderRadius:14, paddingHorizontal:15, minHeight:46,
    paddingVertical:11, justifyContent:'center', alignItems:'center', maxWidth:'100%' },
  buttonText: { color:'#fff', fontWeight:'700', fontSize:15, flexShrink:1, textAlign:'center' },
  secondary: { backgroundColor:'#E3F1E9' },
  secondaryText: { color:green },
  disabled: { opacity:.5 },
  pressed: { opacity:.72 },
  iconButton: { width:42, height:42, borderRadius:14, backgroundColor:'#E8F1EA', alignItems:'center', justifyContent:'center' },
  active: { backgroundColor:green },
  chip: { backgroundColor:'#fff', borderColor:'#DDE6DF', borderWidth:1, borderRadius:24, paddingHorizontal:16, minHeight:41, justifyContent:'center' },
  selectedChip: { backgroundColor:green, borderColor:green },
  selectedLabel: { color:'#fff' },
  optionsScroll: { flexGrow:0 },
  options: { gap:8, paddingVertical:2 },
  input: { color:ink, backgroundColor:'#fff', borderColor:'#D8E3DB', borderWidth:1, borderRadius:14, paddingHorizontal:14,
    paddingVertical:10, minHeight:49, fontSize:16 },
  field: { gap:7 },
  panel: { backgroundColor:'#fff', borderColor:'#DFE8E0', borderWidth:1, borderRadius:20, padding:16, gap:12 },
  row: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:10 },
  inline: { flexDirection:'row', alignItems:'center', gap:7 },
  wrapRow: { flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:8 },
  fill: { flex:1 },
  notice: { color:green, backgroundColor:'#E5F3EB', padding:14, borderRadius:14, lineHeight:20 },
  error: { color:'#933A25', backgroundColor:'#FFF0E9', padding:14, borderRadius:14, lineHeight:20 },
  badge: { color:green, backgroundColor:'#E4F3E7', paddingVertical:6, paddingHorizontal:10, borderRadius:20, alignSelf:'flex-start',
    overflow:'hidden', fontSize:12, fontWeight:'700', textTransform:'capitalize' },
  code: { fontWeight:'900', color:green, fontSize:21, letterSpacing:2 },
  photo: { width:76, height:76, borderRadius:12, backgroundColor:'#E6EEE0' },
});
