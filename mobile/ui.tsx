import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import type { Shop } from './api';

export function Button({ label, onPress, secondary, disabled }: {
  label: string; onPress: () => void; secondary?: boolean; disabled?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled}
    style={[styles.button, secondary && styles.secondary, disabled && styles.disabled]} onPress={onPress}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </Pressable>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={styles.field}><Text style={styles.label}>{label}</Text>
    <TextInput accessibilityLabel={label} placeholderTextColor="#718073" style={styles.input} {...props} /></View>;
}

export function Options({ options, value, onChange }: { options: string[]; value: string; onChange: (choice: string) => void }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.optionsScroll}
    contentContainerStyle={styles.options}>
    {options.map(option => <Pressable accessibilityRole="button" accessibilityState={{ selected: option === value }}
      key={option} onPress={() => onChange(option)} style={[styles.chip, option === value && styles.selectedChip]}>
      <Text style={styles.label}>{option}</Text>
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
    if (selected) onChange(selected.id);
  }} />;
}

export const styles = StyleSheet.create({
  page: { flex:1, backgroundColor:'#f8f8f0' },
  content: { padding:17, paddingBottom:44, gap:12 },
  header: { paddingHorizontal:18, paddingTop:14, paddingBottom:12, backgroundColor:'#183829' },
  brand: { fontSize:28, fontWeight:'900', letterSpacing:-1.5, color:'#fcfff6' },
  tabs: { flexDirection:'row', gap:7, marginTop:11 },
  headerTab: { flex:1, padding:9, borderRadius:9, backgroundColor:'#2c523b', alignItems:'center' },
  headerSelected: { backgroundColor:'#dce9d8' },
  headerText: { color:'#fff', fontWeight:'700' },
  headerSelectedText: { color:'#183829' },
  hero: { backgroundColor:'#224733', borderRadius:16, padding:20, gap:8 },
  heroTitle: { color:'#fffcf1', fontWeight:'800', fontSize:30, letterSpacing:-1, lineHeight:34 },
  heroText: { color:'#dce9d8', fontSize:14, lineHeight:20 },
  title: { fontSize:27, color:'#202a22', letterSpacing:-.65, fontWeight:'800' },
  subtitle: { fontSize:18, color:'#202a22', fontWeight:'800' },
  label: { color:'#224733', fontWeight:'700', fontSize:13 },
  muted: { color:'#5c695e', lineHeight:19 },
  button: { backgroundColor:'#224733', borderRadius:9, paddingHorizontal:13, paddingVertical:11, justifyContent:'center', alignItems:'center' },
  buttonText: { color:'#fff', fontWeight:'800' },
  secondary: { backgroundColor:'#e6eee0' },
  secondaryText: { color:'#224733' },
  disabled: { opacity:.45 },
  chip: { backgroundColor:'#fffefa', borderColor:'#e0e6d8', borderWidth:1, borderRadius:18, paddingVertical:8, paddingHorizontal:12, justifyContent:'center' },
  selectedChip: { backgroundColor:'#dce9d8', borderColor:'#c5d9be' },
  optionsScroll: { flexGrow:0 },
  options: { gap:7, paddingVertical:3 },
  input: { color:'#202a22', backgroundColor:'#fffefa', borderColor:'#dce3d7', borderWidth:1, borderRadius:9, paddingHorizontal:11, paddingVertical:9, minHeight:43 },
  field: { gap:5 },
  panel: { backgroundColor:'#fffefa', borderColor:'#e0e6d8', borderWidth:1, borderRadius:12, padding:12, gap:7 },
  row: { flexDirection:'row', alignItems:'center', justifyContent:'space-between', gap:8 },
  wrapRow: { flexDirection:'row', flexWrap:'wrap', alignItems:'center', gap:7 },
  fill: { flex:1 },
  notice: { color:'#4c6548', backgroundColor:'#e9efe2', padding:12, borderRadius:10, lineHeight:19 },
  error: { color:'#7f352b', backgroundColor:'#f4e6df', padding:12, borderRadius:10, lineHeight:19 },
  badge: { color:'#315633', backgroundColor:'#e6eee0', paddingVertical:4, paddingHorizontal:8, borderRadius:20, alignSelf:'flex-start', overflow:'hidden', fontSize:12, textTransform:'capitalize' },
  code: { fontWeight:'900', color:'#224733', fontSize:20, letterSpacing:2 },
  photo: { width:76, height:76, borderRadius:10, backgroundColor:'#e6eee0' },
});
