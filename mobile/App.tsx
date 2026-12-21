import React, { useState } from 'react';
import { Pressable, SafeAreaView, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import CustomerMarket from './market';
import Shopkeeper from './workspace';
import { styles as s } from './ui';

export default function App() {
  const [role, setRole] = useState<'customer' | 'shopkeeper'>('customer');
  const [sellerOpened, setSellerOpened] = useState(false);
  return <SafeAreaView style={s.page}>
    <StatusBar style="auto" />
    <View style={s.header}>
      <Text style={s.brand}>vyapaar.</Text>
      <View style={s.tabs}>
        {(['customer', 'shopkeeper'] as const).map(item => <Pressable accessibilityRole="button"
          accessibilityState={{ selected: item === role }} key={item} onPress={() => {
            if (item === 'shopkeeper') setSellerOpened(true);
            setRole(item);
          }}
          style={[s.headerTab, role === item && s.headerSelected]}>
          <Text style={[s.headerText, role === item && s.headerSelectedText]}>{item === 'customer' ? 'Storefront' : 'Shopkeeper'}</Text>
        </Pressable>)}
      </View>
    </View>
    <View style={{ flex: 1, display: role === 'customer' ? 'flex' : 'none' }}>
      <CustomerMarket />
    </View>
    {sellerOpened && <View style={{ flex: 1, display: role === 'shopkeeper' ? 'flex' : 'none' }}>
      <Shopkeeper />
    </View>}
  </SafeAreaView>;
}
