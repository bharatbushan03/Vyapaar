import React, { useState } from 'react';
import { StatusBar, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import CustomerMarket from './market';
import Shopkeeper from './workspace';
import { styles as s } from './ui';
import { LocationGate } from './Assistant';

export default function App() {
  const [seller, setSeller] = useState(false);
  const [visitedSeller, setVisitedSeller] = useState(false);

  return <SafeAreaProvider><SafeAreaView style={s.page}>
    <StatusBar barStyle="dark-content" />
    <LocationGate>
    <View style={[s.fill, seller && {display:'none'}]}>
      <CustomerMarket active={!seller} onSeller={() => { setVisitedSeller(true); setSeller(true); }} />
    </View>
    {visitedSeller && <View style={[s.fill, !seller && {display:'none'}]}>
      <Shopkeeper active={seller} onCustomer={() => setSeller(false)} />
    </View>}
    </LocationGate>
  </SafeAreaView></SafeAreaProvider>;
}
