import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogOffer, matches, matchList, missingSearchRoute} from '../productSearch.ts';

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
