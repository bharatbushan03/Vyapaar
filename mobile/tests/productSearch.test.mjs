import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogBatch, catalogOffer, isPreparedSubstitute, matches, matchList, missingSearchRoute, splitShoppingRequest, validateOfferBatch} from '../productSearch.ts';
import {nearestShops} from '../shopLocations.ts';

const point = {latitude:32.7, longitude:74.85};
const soap = {id:7, name:'Bath Soap', brand:'Everyday Home', category:'Care', price:80, unit:'1 pack', available:true};
const market = {id:2, name:'Market', city:'Jammu'};
const find = (text, products = [soap]) => catalogOffer(text, point, [market], {}, undefined, async () => products);

test('only missing assistant routes or absent pins use catalog compatibility', () => {
  assert.ok(missingSearchRoute(404, 'Not Found'));
  assert.ok(missingSearchRoute(404, 'No pickup pin is available yet.'));
  for (const [code, text] of [[404,'No in-stock match'], [401,'Not Found'], [403,'Not Found'], [503,'Not Found']]) {
    assert.equal(missingSearchRoute(code, text), false);
  }
});

test('legacy shops without coordinates can offer soap without claiming a distance', async () => {
  for (const text of ['I need to buy a soap.', 'I need to buy a saop', 'sopa', 'sop', 'sope', 'soapp',
    'soep', 'मुझे साबुन चाहिए।', 'sabun', 'everyday soapp', 'I neeed to by a saop', 'I need a bar of soap']) {
    assert.deepEqual(await find(text), {shop_id:2, shop_name:'Market', product:soap, quantity:1, distance_km:null}, text);
  }
  assert.equal((await find('two bars of soap')).quantity, 2);
  assert.equal((await find('500 ml milk', [{...soap, name:'Whole Milk', unit:'ltr'}])).quantity, 0.5);
  assert.ok(matches(soap,'saop'));
  assert.deepEqual(matchList('saop, xyz', [soap]), {found:[soap], missing:['xyz']});
});

const potatoes = {...soap, id:8, name:'Potatoes', category:'Produce', price:40, unit:'kg'};
const bhujia = {...soap, id:9, name:'Aloo Bhujia', category:'Snacks', price:15};

test('a cheaper or nearer prepared snack cannot stand in for potatoes', async () => {
  for (const text of ['potatoes', 'potato', 'aloo', 'alu', 'मुझे आलू चाहिए', 'મને બટાકા જોઈએ છે',
    'எனக்கு உருளைக்கிழங்கு வேண்டும்', 'నాకు బంగాళాదుంప కావాలి', 'ನನಗೆ ಆಲೂಗಡ್ಡೆ ಬೇಕು',
    'search for potatoes', 'I am searching for potatoes', 'I need to buy potatoes', 'potatoe']) {
    assert.equal((await find(text, [bhujia, potatoes]))?.product.name, 'Potatoes', text);
    assert.equal(await find(text, [bhujia]), undefined, text);
    assert.ok(isPreparedSubstitute(text, bhujia), text);
  }
  const products = async id => id === 1 ? [bhujia] : [potatoes];
  const shops = [{...market, id:1, ...point}, market];
  assert.equal((await catalogOffer('potatoes', point, shops, {}, undefined, products)).shop_id, market.id);
  assert.equal(await catalogOffer('potatoes', point, shops, {9:1}, 1, products), undefined);
  assert.equal((await find('2 kg potatoes', [bhujia, potatoes])).quantity, 2);
  assert.equal(await find('potato', [bhujia, {...potatoes, available:false}]), undefined);
  assert.deepEqual(matchList('potatoes', [bhujia, potatoes]), {found:[potatoes], missing:[]});
  const baby = {...potatoes, name:'Baby Potatoes', unit:'500 g', price:60};
  assert.equal((await find('aloo', [bhujia, baby])).product, baby);
  assert.deepEqual(matchList('aloo', [bhujia, baby]), {found:[baby], missing:[]});
  assert.equal(matches(bhujia, 'aloo'), false);
  assert.equal(matches(bhujia, 'potatoes'), false);
});

test('explicit snack requests still find the snack', async () => {
  for (const text of ['aloo bhujia', 'bhujia', 'aloo bhujiya', 'आलू भुजिया']) {
    assert.equal((await find(text, [potatoes, bhujia]))?.product.id, bhujia.id, text);
    assert.ok(matches(bhujia, text));
    assert.equal(isPreparedSubstitute(text, bhujia), false);
  }
  assert.equal(isPreparedSubstitute('potatoes', potatoes), false);
  assert.equal(isPreparedSubstitute('apple juice', {...soap, name:'Apple Juice'}), false);
});

test('voice shopping splits multi-item requests without dropping quantities or native-language conjunctions', () => {
  assert.deepEqual(splitShoppingRequest('I need 2 kg potatoes and 1 kg onions, milk please'), [
    'I need 2 kg potatoes', '1 kg onions', 'milk please',
  ]);
  assert.deepEqual(splitShoppingRequest('मुझे आलू और प्याज चाहिए'), ['मुझे आलू', 'प्याज चाहिए']);
  assert.deepEqual(splitShoppingRequest('મને બટાકા અને ડુંગળી જોઈએ છે'), ['મને બટાકા', 'ડુંગળી જોઈએ છે']);
  assert.deepEqual(splitShoppingRequest('எனக்கு அரிசி மற்றும் பால் வேண்டும்'), ['எனக்கு அரிசி', 'பால் வேண்டும்']);
  assert.deepEqual(splitShoppingRequest('నాకు బియ్యం మరియు పాలు కావాలి'), ['నాకు బియ్యం', 'పాలు కావాలి']);
  assert.deepEqual(splitShoppingRequest('tea with milk'), ['tea with milk']);
  assert.deepEqual(splitShoppingRequest('rice and'), ['rice and']);
});

test('catalog fallback searches for a single shop with the whole list and reserves repeated quantities', async () => {
  const near = {...market, id:1, ...point};
  const products = async id => id === near.id ? [soap] : [{...soap, id:19}, potatoes];
  const search = (texts, basket={}, shop) => catalogBatch(texts, point, [near, market], basket, shop, products);
  const all = validateOfferBatch(await search(['soap','potatoes']));
  assert.deepEqual(all.results.map(r => r.offer?.shop_id), [market.id, market.id]);
  const locked = await search(['soap','potatoes'], {7:1}, near.id);
  assert.deepEqual(locked.results.map(r => r.status), ['found','missing']);
  const duplicate = await search(['soap','soap'], {7:98}, near.id);
  assert.deepEqual(duplicate.results.map(r => r.status), ['found','missing']);
});

test('voice batch responses require a valid offer schema and status relationship', () => {
  const offer = {
    shop_id:2, shop_name:'Market', distance_km:0.2, quantity:1,
    product:{...soap, image_url:null},
  };
  assert.deepEqual(validateOfferBatch({results:[
    {requested:'soap', status:'found', offer},
    {requested:'milk', status:'missing', offer:null},
  ]}).results.map(item => item.status), ['found', 'missing']);
  for (const response of [
    {results:[]},
    {results:[{requested:'soap', status:'found', offer:null}]},
    {results:[{requested:'soap', status:'missing', offer}]},
    {results:[{requested:'soap', status:'found', offer:{...offer, quantity:0}}]},
  ]) assert.throws(() => validateOfferBatch(response));
});

test('the map candidates are always the five nearest shops, independent of selection', () => {
  const nearest = Array.from({length:5}, (_, index) => ({
    ...market, id:index + 1, latitude:32.7 + index * 0.01, longitude:74.85,
  }));
  const selectedButFar = {...market, id:99, latitude:34, longitude:74.85};
  assert.deepEqual(nearestShops([selectedButFar, ...nearest.reverse()], point).map(shop => shop.id), [1, 2, 3, 4, 5]);
  assert.equal(nearestShops([selectedButFar, ...nearest], point).length, 5);
});

test('no automatic substitutions, unavailable items, invalid quantities or commands', async () => {
  for (const text of ['soup','pay','no','add it','soap and milk','not soap','cancel soap','0 soap','100 soap','0.5 soap','1 kg soap']) {
    assert.equal(await find(text), undefined, text);
  }
  assert.equal(await find('soap', [{...soap,available:false}]), undefined);
  assert.equal(await find('apple', [{...soap,name:'Apple Juice'}]), undefined);
  assert.equal(await find('soap', [{...soap,name:'Soap Powder'}]), undefined);
  assert.equal(await find('everyday'), undefined);
});

test('nearest eligible shop wins, exact names outrank typos, basket cannot cross shops', async () => {
  const near = {...market,id:1,...point};
  const far = {...market,id:3,...point,latitude:33};
  const shops = [market, far, near];
  const search = (items, basket={}, shopId) => catalogOffer('soap', point, shops, basket, shopId, async id => items[id] ?? []);
  const both = {1:[soap], 3:[soap]};
  assert.equal((await search(both)).shop_id, near.id);
  assert.equal((await search({1:[{...soap,name:'Soapy'}],3:[soap]})).shop_id, far.id);
  assert.equal((await search(both,{7:1},far.id)).shop_id, far.id);
  assert.equal(await search(both,{7:99},near.id), undefined);
  assert.equal(await search({1:[soap]},{7:2},far.id), undefined);
});
