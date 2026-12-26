import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {rupees, type Shop} from './api';
import {Icon, IconButton, green, ink, styles as s, type IconName} from './ui';
import {RowsSkeleton} from './Skeleton';
import type {StockFilter} from './sellerStock';

export type SalesDay = {date:string; revenue:number};
export type Summary = {
  sales_revenue:number; pickup_waiting:number; pickup_ready:number; total_products:number;
  unverified_products:number; total_customers:number; sales_week?:SalesDay[];
  weekly_units?:Record<number,number>;
};
const tabs = [
  ['Home','home','Home'], ['Inventory','box','Stock'], ['Add product','plus','Add'],
  ['Pickup orders','receipt','Orders'], ['Shop','store','Shop'],
] as const;
export type Page = typeof tabs[number][0] | 'Payments' | 'Sales' | 'Assistant' | 'Restock list' | 'Label drafts' | 'WhatsApp requests';
export const navHeight = 70;

export function SellerHeader({shop, unread, disabled, onMenu}:{
  shop:Shop; unread:boolean; disabled:boolean; onMenu:(menu:'Account'|'Notifications')=>void;
}) {
  return <View style={h.header}>
    <Pressable style={[s.inline,s.fill,{gap:11}]} accessibilityRole="button" accessibilityLabel={shop.name + ', shop options'}
      disabled={disabled} onPress={()=>onMenu('Account')}>
      <View style={h.logo}><Icon name="store" size={22} color="#fff"/></View>
      <View style={s.fill}>
        <Text numberOfLines={1} style={h.store}>{shop.name}</Text>
        <Text numberOfLines={1} style={h.detail}>{[shop.city, 'Shopkeeper'].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
    <View>
      <IconButton name="bell" label="Pickup notifications" disabled={disabled} onPress={()=>onMenu('Notifications')}/>
      {unread && <View pointerEvents="none" style={h.dot}/>}
    </View>
    <IconButton name="user" label="Shopkeeper account" disabled={disabled} onPress={()=>onMenu('Account')}/>
  </View>;
}

export function SellerNav({page, go, disabled}: {page:Page; go:(page:Page)=>void; disabled:boolean}) {
  const selected = page==='WhatsApp requests' ? 'Pickup orders' : page === 'Restock list' ? 'Inventory' : page === 'Payments' || page === 'Label drafts' ? 'Shop' : page === 'Sales' ? 'Home' : page;
  return <View style={h.nav}>
    {tabs.map(([tab,icon,label])=><Pressable key={tab} accessibilityRole="tab" accessibilityLabel={tab}
      accessibilityState={{selected:selected===tab, disabled}} disabled={disabled} onPress={()=>go(tab)}
      style={({pressed})=>[s.fill,h.tab,pressed && s.pressed]}>
      <View style={[h.tabIcon,selected===tab && h.highlight,tab==='Add product' && h.add]}>
        <Icon name={icon} color={tab==='Add product' ? 'white' : selected===tab ? green : '#67786F'} size={tab==='Add product' ? 24 : 21}/>
      </View>
      <Text style={[h.tabText,selected===tab && {color:green,fontWeight:'900'}]} maxFontSizeMultiplier={1.35}>{label}</Text>
    </Pressable>)}
  </View>;
}

const days = ['S','M','T','W','T','F','S'];
export function SalesCard({summary,go,orders}:{
  summary:Summary; go:(page:Page)=>void; orders:(status:'Placed'|'Ready')=>void;
}) {
  const week = summary.sales_week;
  const today = week?.[week.length-1];
  const max = Math.max(1,...(week ?? []).map(d=>d.revenue));
  return <View style={h.hero}>
    <Pressable accessibilityRole="button" accessibilityLabel="View sales details" onPress={()=>go('Sales')}
      style={({pressed})=>[s.row,{padding:18},pressed && s.pressed]}>
      <View style={[s.fill,{gap:4}]}>
        <View style={s.inline}><Text style={h.soft}>{today ? 'Today’s sales' : 'Total sales'}</Text><Icon name="chevron" color="#D8F2E4" size={15}/></View>
        <Text style={h.amount} adjustsFontSizeToFit numberOfLines={1}>{rupees(today?.revenue ?? summary.sales_revenue)}</Text>
        <Text style={h.caption}>{today ? '7 days  ·  ' + rupees(week!.reduce((sum,d)=>sum+d.revenue,0)) : 'All completed sales'}</Text>
      </View>
      {today ? <View style={h.chart} importantForAccessibility="no-hide-descendants">
        {week!.map(d=><View key={d.date} style={[s.fill,{alignItems:'center',gap:6}]}>
          <View style={{height:Math.max(3, Math.round(52 * d.revenue/max)),width:'62%',maxWidth:17,
            borderRadius:5,backgroundColor:d===today?'#FFBB69':'#76C8A2'}}/>
          <Text style={h.day}>{days[new Date(d.date+'T00:00:00Z').getUTCDay()]}</Text>
        </View>)}
      </View> : <View style={h.receipt}><Icon name="receipt" color="#A9E5C3" size={32}/></View>}
    </Pressable>
    <View style={h.stats}>
      {([['To pack',summary.pickup_waiting,()=>orders('Placed')],['Ready',summary.pickup_ready,()=>orders('Ready')],
        ['Products',summary.total_products,()=>go('Inventory')]] as const).map(([label,count,open],i)=>
        <Pressable key={label} accessibilityRole="button" style={({pressed})=>[s.fill,h.metric,i>0 && h.divider,pressed && s.pressed]}
          onPress={open}>
          <Text style={h.value}>{count}</Text><Text style={h.caption}>{label}</Text>
        </Pressable>)}
    </View>
  </View>;
}

export function ActionRow({icon,title,detail,onPress,warning=false,count,disabled}:{
  icon:IconName; title:string; detail?:string; onPress:()=>void; warning?:boolean; count?:number; disabled?:boolean;
}) {
  return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress}
    style={({pressed})=>[s.row,h.action,pressed && s.pressed,disabled && s.disabled]}>
    <View style={[h.smallIcon,warning && {backgroundColor:'#FFF0DC'}]}><Icon name={icon} color={warning?'#A65313':green} size={19}/></View>
    <View style={[s.fill,{gap:2}]}>
      <Text style={s.label}>{title}</Text>{!!detail && <Text style={h.detail}>{detail}</Text>}
    </View>
    {count !== undefined && <Text style={[h.counter,warning && {color:'#9E4713'}]}>{count}</Text>}
    <Icon name="chevron" size={17} color="#739084"/>
  </Pressable>;
}

export function SellerHome({summary, counts, loading, missingPin, go, filter, orders, mic, scan}:{
  summary?:Summary; counts:Record<StockFilter,number>; loading:boolean; missingPin:boolean;
  go:(page:Page)=>void; filter:(filter:StockFilter)=>void; orders:(status:'Placed'|'Ready')=>void;
  mic:()=>void; scan:()=>void;
}) {
  const alerts = (['Expired','Expiring','Sold out','Low stock','Incomplete'] as const).filter(status=>counts[status]>0);
  return <>
    <View style={s.row}><Text style={s.title}>Overview</Text>
      <Text style={s.muted}>{new Date().toLocaleDateString('en-IN',{weekday:'short', day:'numeric',month:'short',timeZone:'Asia/Kolkata'})}</Text>
    </View>
    {summary ? <SalesCard summary={summary} go={go} orders={orders}/> : loading && <RowsSkeleton label="Loading shop overview" count={1}/>}
    <View style={h.assistant}>
      <View style={s.row}>
        <Pressable accessibilityRole="button" hitSlop={9} onPress={()=>go('Assistant')} style={[s.fill,{gap:5}]}>
          <View style={s.inline}><Icon name="sparkles"/><Text style={s.subtitle}>Shop assistant</Text></View>
          <Text style={h.hint}>Say or type “Add 10 kg rice and 5 kg sugar”</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Speak to shop assistant" onPress={mic}
          style={({pressed})=>[h.mic,pressed && s.pressed]}><Icon name="mic" color="white" size={23}/></Pressable>
      </View>
      <View style={[s.row,{gap:7}]}>
        {([['Scan label','camera',scan],['Restock list','checklist',()=>go('Restock list')],
          ['Voice pickup','mic',()=>go('Pickup orders')]] as const).map(([label,icon,open])=>
          <Pressable key={label} accessibilityRole="button" onPress={open} style={({pressed})=>[s.fill,h.quick,pressed && s.pressed]}>
            <Icon name={icon} size={20}/><Text style={h.quickLabel}>{label}</Text>
          </Pressable>)}
      </View>
    </View>
    <View style={s.row}><Text style={s.subtitle}>Needs attention</Text>
      <Pressable accessibilityRole="button" onPress={()=>go('Inventory')} hitSlop={8}><Text style={[s.label,{color:green}]}>View stock</Text></Pressable>
    </View>
    {loading && !summary ? <RowsSkeleton label="Checking stock" count={1}/> : <View style={h.group}>
      {!!summary?.pickup_waiting && <ActionRow icon="basket" title="Orders to pack" count={summary.pickup_waiting} onPress={()=>orders('Placed')}/>}
      {missingPin && <ActionRow icon="pin" warning title="Set your pickup pin" detail="Help nearby customers find you" onPress={()=>go('Shop')}/>}
      {alerts.map(status=><ActionRow key={status} icon={status.startsWith('Expir')?'bell':'box'} warning
        title={status==='Expiring'?'Expires within 7 days':status==='Incomplete'?'Missing price or stock':status}
        count={counts[status]} onPress={()=>filter(status)}/>)}
      {!!summary?.unverified_products && <ActionRow icon="camera" title="Review label drafts" count={summary.unverified_products} onPress={()=>go('Label drafts')}/>}
      {summary && !summary.total_products && <ActionRow title="Add your first product" detail="Photograph a label or enter details" icon="plus" onPress={()=>go('Add product')}/>}
      {summary && !!summary.total_products && !alerts.length && !summary.unverified_products && !summary.pickup_waiting && !missingPin &&
        <ActionRow icon="check" title="You're caught up" detail="No stock alerts or orders to pack" onPress={()=>go('Inventory')}/>}
    </View>}
  </>;
}

export const h = StyleSheet.create({
  header:{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:10,paddingHorizontal:17},
  logo:{width:42,height:42,borderRadius:15,alignItems:'center',justifyContent:'center',backgroundColor:green},
  store:{fontSize:17,fontWeight:'800',color:ink,letterSpacing:-.4},
  detail:{fontSize:13,color:'#62756A',lineHeight:18},
  dot:{position:'absolute',right:5,top:5,width:10,height:10,borderRadius:8,backgroundColor:'#E67530',borderWidth:1,borderColor:'white'},
  nav:{height:navHeight,flexDirection:'row',backgroundColor:'white',borderTopWidth:1,borderTopColor:'#E1EBE3',paddingHorizontal:5},
  tab:{alignItems:'center',gap:3,justifyContent:'center'},
  tabIcon:{width:48,height:31,alignItems:'center',justifyContent:'center',borderRadius:20,overflow:'hidden'},
  tabText:{fontSize:11,color:'#596B61',fontWeight:'600'},
  highlight:{backgroundColor:'#DFF2E5'},
  add:{width:44,height:38,borderRadius:15,backgroundColor:green,marginTop:-7},
  hero:{backgroundColor:'#0C513C',borderRadius:23,overflow:'hidden'},
  soft:{fontSize:14,color:'#D8F2E4',fontWeight:'600'},
  amount:{fontSize:32,color:'#FFFFFF',fontWeight:'900',letterSpacing:-1},
  caption:{fontSize:13,color:'#D4EEE0'},
  chart:{width:'41%',flexDirection:'row',alignItems:'flex-end',minHeight:74},
  day:{fontSize:11,color:'#DCF1E4',fontWeight:'600'},
  receipt:{borderRadius:30,width:60,height:60,backgroundColor:'#22654C',alignItems:'center',justifyContent:'center'},
  stats:{flexDirection:'row',backgroundColor:'#154631',paddingVertical:14},
  metric:{alignItems:'center',gap:1},
  divider:{borderLeftWidth:1,borderLeftColor:'#42735D'},
  value:{fontSize:19,fontWeight:'800',color:'white'},
  assistant:{backgroundColor:'#E3F3E8',gap:14,padding:15,borderRadius:20,borderWidth:1,borderColor:'#D5EADC'},
  mic:{width:49,height:49,alignItems:'center',justifyContent:'center',backgroundColor:green,borderRadius:25},
  hint:{color:'#416354',fontSize:14,lineHeight:20},
  quick:{borderRadius:14,backgroundColor:'#FCFFFD',gap:5,paddingHorizontal:3,paddingVertical:12,alignItems:'center'},
  quickLabel:{fontSize:12,fontWeight:'700',textAlign:'center',color:green},
  group:{backgroundColor:'white',borderRadius:19,borderWidth:1,borderColor:'#DFE9E1',paddingHorizontal:14},
  smallIcon:{width:36,height:36,borderRadius:12,alignItems:'center',justifyContent:'center',backgroundColor:'#E9F5EC'},
  action:{paddingVertical:12,minHeight:61},
  counter:{fontWeight:'800',color:green,fontSize:16},
});
