import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { CatalogProduct, rupees } from './api';
import { matches, matchList } from './catalog';
import { Button, Field, Icon, Options, styles as s, green, ink } from './ui';

import {ProductDetails, ProductPhoto} from './ProductPhoto';
import {quantityStep} from './sellerStock';

export type Basket = Record<number, number>;
export {quantityStep};
type Controls = {
  product: CatalogProduct; quantity: number; disabled: boolean;
  adjust: (productId: number, delta: number) => void;
};

export function Quantity({ product, quantity, adjust, disabled }: Controls) {
  const step = quantityStep(product.unit);
  if (!quantity) return <Pressable accessibilityLabel={'Add ' + product.name} accessibilityRole="button"
    disabled={disabled || !product.available} onPress={() => adjust(product.id, step)}
    style={({pressed}) => [p.add, !product.available && p.sold, pressed && s.pressed]}>
    {product.available ? <Icon name="plus" size={20} color="#fff" /> : <Text style={p.soldText}>Sold out</Text>}
  </Pressable>;
  return <View style={p.stepper}>
    <Pressable style={p.step} accessibilityLabel={`Remove ${step} ${product.unit} of ${product.name}`} accessibilityRole="button"
      disabled={disabled} onPress={() => adjust(product.id, -step)}>
      <Icon name={quantity === step ? 'trash' : 'minus'} size={16} color="#fff" />
    </Pressable>
    <Text style={p.count}>{quantity}{step < 1 ? ' ' + product.unit : ''}</Text>
    <Pressable style={p.step} accessibilityLabel={`Add ${step} ${product.unit} of ${product.name}`} accessibilityRole="button"
      disabled={disabled || quantity >= 99 || !product.available} onPress={() => adjust(product.id, step)}>
      <Icon name="plus" size={16} color={quantity >= 99 || !product.available ? '#95AEA3' : 'white'} />
    </Pressable>
  </View>;
}

export function ProductGrid({ products, basket, saved, onSave, adjust, disabled }: {
  products: CatalogProduct[]; basket: Basket; saved: number[]; onSave: (id: number) => void;
  adjust: Controls['adjust']; disabled: boolean;
}) {
  const {width, fontScale} = useWindowDimensions();
  const [detail, setDetail] = useState<CatalogProduct>();
  const narrow = width < 320 || width / fontScale < 310;
  return <View style={p.grid}>
    {detail && <ProductDetails product={detail} close={()=>setDetail(undefined)}/>}
    {products.map(product => {
      const liked = saved.includes(product.id);
      const quantity = basket[product.id] ?? 0;
      return <View key={product.id} style={[p.card, narrow && {width:'100%'}]}>
        <View style={p.art}>
          <Pressable accessibilityRole="button" accessibilityLabel={'View '+product.name}
            onPress={()=>setDetail(product)}>
            <ProductPhoto product={product} size={108}/>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{selected:liked}} hitSlop={4}
            accessibilityLabel={(liked ? 'Unsave ' : 'Save ') + product.name} onPress={() => onSave(product.id)}
            style={[p.heart, liked && p.liked]}>
            <Icon name="heart" size={16} color={liked ? '#fff' : green} />
          </Pressable>
        </View>
        <View style={p.body}>
          <Text numberOfLines={2} style={p.name}>{product.name}</Text>
          <Text style={p.unit}>{quantityStep(product.unit) < 1 ? 'Price per ' + product.unit : product.unit}</Text>
          <View style={p.bottom}>
            <Text style={p.price}>{rupees(product.price)}</Text>
            <Quantity {...{ product, quantity, adjust, disabled }} />
          </View>
        </View>
      </View>;
    })}
  </View>;
}

const sortModes = ['Featured', 'Lowest price', 'Highest price'];
export function Shelves({ products, showSaved, openList, ...grid }: Omit<React.ComponentProps<typeof ProductGrid>, 'products'> & {
  products: CatalogProduct[]; showSaved: boolean; openList: () => void;
}) {
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(16);
  const [sort, setSort] = useState(0);
  const [inStock, setInStock] = useState(false);
  const categories = ['All', ...new Set(products.map(product => product.category).filter(Boolean))];
  const selectedCategory = categories.includes(category) ? category : 'All';
  const visible = products.filter(product => (!showSaved || grid.saved.includes(product.id)) &&
    (selectedCategory === 'All' || product.category === selectedCategory) && (!inStock || product.available) && matches(product, query));
  if (sort) visible.sort((a, b) => sort === 1 ? a.price - b.price : b.price - a.price);
  return <>
    <View style={s.row}>
      <View style={p.search}>
        <Icon name="search" size={19} />
        <TextInput accessibilityLabel="Search products" placeholder="Search products" placeholderTextColor="#73847A"
          style={p.searchText} value={query} onChangeText={text => { setQuery(text); setLimit(16); }} returnKeyType="search" />
        {query !== '' && <Pressable hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search"
          onPress={() => setQuery('')}><Icon name="close" size={18}/></Pressable>}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Match shopping list" onPress={openList}
        style={({pressed}) => [p.listButton, pressed && s.pressed]}>
        <Icon name="checklist" size={19} /><Text style={s.label}>List</Text>
      </Pressable>
    </View>
    <Options options={categories} value={selectedCategory} onChange={value => { setCategory(value); setLimit(16); }} />
    <View style={s.row}>
      <Pressable style={s.inline} hitSlop={8} accessibilityRole="button" accessibilityLabel={'Sort products, ' + sortModes[sort]}
        onPress={() => setSort((sort + 1) % sortModes.length)}>
        <Text style={s.subtitle}>{sortModes[sort]}</Text><Icon name="sort" size={16} />
      </Pressable>
      <Pressable style={s.inline} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{checked:inStock}}
        onPress={() => setInStock(!inStock)}>
        <View style={[p.check, inStock && s.active]}>{inStock && <Icon name="check" color="#fff" size={14}/>}</View>
        <Text style={s.label}>In stock</Text>
      </Pressable>
    </View>
    {!visible.length && <Text style={s.notice}>{showSaved && !products.some(item => grid.saved.includes(item.id))
      ? 'Tap the heart on a product to save it for this visit.' : 'No matches. Try another name or category.'}</Text>}
    <ProductGrid products={visible.slice(0, limit)} {...grid} />
    {visible.length > limit && <Button secondary label="Show more" onPress={() => setLimit(limit + 16)} />}
  </>;
}

export function ListBuilder({ products, onAdd }: {
  products: CatalogProduct[]; onAdd: (items: CatalogProduct[]) => void;
}) {
  const [text, setText] = useState('');
  const [skipped, setSkipped] = useState<number[]>([]);
  const {found, missing} = matchList(text, products);
  const picked = found.filter(item => !skipped.includes(item.id));
  const total = picked.reduce((sum, item) => sum + item.price, 0);
  function edit(value: string) { setText(value); setSkipped([]); }
  return <>
    <Text style={s.title}>Shopping list</Text>
    <Text style={s.muted}>Separate items with commas or new lines. Review one pack per match at the lowest in-stock price.</Text>
    <Field label="Your list" multiline numberOfLines={3} placeholder="Milk, apples, chawal…" value={text} maxLength={500} onChangeText={edit} />
    {!text && <Button secondary label="Try a breakfast list" onPress={() => edit('Milk, bread, eggs, apples')} />}
    {found.map(product => {
      const skip = skipped.includes(product.id);
      return <Pressable style={[s.panel, s.row]} key={product.id} accessibilityRole="checkbox" accessibilityState={{checked:!skip}}
        onPress={() => setSkipped(skip ? skipped.filter(id => id !== product.id) : [...skipped, product.id])}>
        <View style={[p.check, !skip && s.active]}>{!skip && <Icon name="check" size={14} color="#fff" />}</View>
        <ProductPhoto product={product} size={42}/>
        <View style={s.fill}><Text style={s.label}>{product.name}</Text><Text style={s.muted}>{product.unit}</Text></View>
        <Text style={s.label}>{rupees(product.price)}</Text>
      </Pressable>;
    })}
    {!!missing.length && <Text style={s.notice}>No in-stock match for {missing.join(', ')}.</Text>}
    {!!picked.length && <Button label={`Add ${picked.length} to basket · ${rupees(total)}`} onPress={() => onAdd(picked)} />}
  </>;
}

const p = StyleSheet.create({
  listButton: { flexDirection:'row', gap:6, paddingHorizontal:14, backgroundColor:'#E3F1E9', borderRadius:16,
    alignItems:'center', justifyContent:'center', minHeight:48 },
  search: { flex:1, borderWidth:1, borderColor:'#DAE3DB', borderRadius:16, backgroundColor:'#fff',
    paddingHorizontal:13, flexDirection:'row', alignItems:'center', gap:8 },
  searchText: { flex:1, paddingHorizontal:0, paddingVertical:10, color:ink, fontSize:15, minHeight:48 },
  check: { width:19, height:19, borderRadius:6, borderWidth:1, borderColor:'#9EB3A5', alignItems:'center', justifyContent:'center' },
  grid: { flexDirection:'row', flexWrap:'wrap', justifyContent:'space-between', rowGap:14 },
  card: { width:'48.4%', backgroundColor:'#fff', borderRadius:20, overflow:'hidden', borderWidth:1, borderColor:'#E2E9DF' },
  art: { height:116, alignItems:'center', justifyContent:'center', backgroundColor:'#F6F6F4' },
  heart: { position:'absolute', top:7, right:7, width:34, height:34, alignItems:'center', justifyContent:'center',
    borderRadius:20, backgroundColor:'#FFFFFFEF' },
  liked: { backgroundColor:'#C54440' },
  body: { flex:1, paddingHorizontal:11, paddingVertical:11, gap:4 },
  name: { color:ink, fontSize:16, fontWeight:'700', letterSpacing:-.35 },
  unit: { color:'#64776C', fontSize:13, marginBottom:4 },
  bottom: { marginTop:'auto', flexDirection:'row', flexWrap:'wrap', justifyContent:'space-between', alignItems:'center', gap:4 },
  price: { fontSize:18, color:green, fontWeight:'800' },
  add: { minWidth:39, height:39, alignItems:'center', justifyContent:'center', borderRadius:13, backgroundColor:green },
  sold: { backgroundColor:'#EFEFEB', paddingHorizontal:8 },
  soldText: { color:'#645F54', fontWeight:'600', fontSize:12 },
  stepper: { flexDirection:'row', alignItems:'center', backgroundColor:green, borderRadius:14, maxWidth:'100%' },
  step: { minHeight:40, minWidth:32, alignItems:'center', justifyContent:'center' },
  count: { color:'#fff', fontWeight:'800', minWidth:16, flexShrink:1, textAlign:'center' },
});
