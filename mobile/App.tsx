import React, { useState } from 'react';
import { Pressable, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import CustomerMarket from './market';
import Shopkeeper from './workspace';
import { Brand, Icon, styles as s } from './ui';

export default function App() {
  const [seller, setSeller] = useState(false);
  const [visitedSeller, setVisitedSeller] = useState(false);

  return <SafeAreaProvider><SafeAreaView style={s.page}>
    <StatusBar barStyle="dark-content" />
    <View style={[s.fill, seller && {display:'none'}]}>
      <CustomerMarket active={!seller} onSeller={() => { setVisitedSeller(true); setSeller(true); }} />
    </View>
    {visitedSeller && <View style={[s.fill, !seller && {display:'none'}]}>
      <View style={s.header}>
        <Brand />
        <View style={s.fill} />
        <Pressable accessibilityRole="button" style={[s.inline, {minHeight:42}]} onPress={() => setSeller(false)}>
          <Icon name="basket" size={18}/><Text style={s.label}>Shop as customer</Text>
        </Pressable>
      </View>
      <Shopkeeper />
    </View>}
  </SafeAreaView></SafeAreaProvider>;
}
