import {test} from 'node:test';
import assert from 'node:assert/strict';
import {batchBasketActions, hasBatchActionIntent, readyMatches, shoppingCommand} from '../voiceCommands.ts';
import {fill, phrases, transactionLanguage} from '../voiceLanguage.ts';

test('every supported locale has actionable prompts and stays fixed for one transaction', () => {
  assert.equal(Object.keys(phrases).length, 10);
  for (const [language, t] of Object.entries(phrases)) {
    const chosen = transactionLanguage(undefined, language);
    assert.equal(transactionLanguage(chosen, 'en-IN'), language);
    assert.equal(shoppingCommand(t.yes, 'confirm', false), 'add', language);
    assert.equal(shoppingCommand(t.no, 'confirm', false), 'skip', language);
    assert.ok(t.batchPrompt.includes('{items}'), language);
    assert.ok(t.batchHelp && t.addItem && t.removeItem && t.removed, language);
    assert.equal(shoppingCommand(t.done, 'more', true), 'checkout', language);
    assert.notEqual(shoppingCommand(t.done, 'confirm', true), 'add', language);
    const offer = fill(t.offer, {shop:'Fresh', item:'Bath Soap', price:'₹42'});
    for (const value of ['Fresh', 'Bath Soap', '₹42']) assert.ok(offer.includes(value));
    assert.ok(fill(t.notify, {name:'Priya', items:'Tea'}).includes('Priya'));
  }
  assert.throws(() => transactionLanguage(undefined, 'xx-IN'));
  assert.equal(shoppingCommand('ठीक है।', 'more', true), 'checkout');
  assert.equal(shoppingCommand('हाँ, मत जोड़ो', 'confirm', false), 'clarify');
  assert.equal(shoppingCommand('பால் வேண்டும்', 'search', false), 'search');
});

test('native pickup names retain script and reject negative updates', () => {
  const priya = {id:'abc', customer_name:'प्रिया', status:'placed', shop_id:2};
  assert.deepEqual(readyMatches('प्रिया का ऑर्डर तैयार है।', [priya], 2), [priya]);
  assert.deepEqual(readyMatches('प्रिया का ऑर्डर तैयार नहीं है', [priya], 2), []);
  const tamil = {...priya, customer_name:'பிரியா'};
  assert.deepEqual(readyMatches('பிரியா ஆர்டர் தயார்', [tamil], 2), [tamil]);
});

test('search, explicit confirmation, more items, then user checkout', () => {
  assert.equal(shoppingCommand('I need to buy soap', 'search', false), 'search');
  assert.equal(shoppingCommand('Yes, book it!', 'confirm', false), 'add');
  assert.equal(shoppingCommand('no', 'confirm', true), 'skip');
  assert.equal(shoppingCommand('yes', 'more', true), 'prompt');
  assert.equal(shoppingCommand('Milk please', 'more', true), 'search');
  for (const text of ['That’s OK', 'no thanks', 'done', 'check out']) {
    assert.equal(shoppingCommand(text, 'more', true), 'checkout');
    assert.notEqual(shoppingCommand(text, 'confirm', false), 'add');
    assert.notEqual(shoppingCommand(text, 'search', false), 'checkout');
  }
  assert.equal(shoppingCommand('Pay online', 'confirm', true), 'clarify');
});

test('voice batch commands add, remove or leave named and numbered results', () => {
  const results = ['Rice', 'Potatoes'].map(name => ({
    requested:name.toLowerCase(), status:'found',
    offer:{shop_id:2, shop_name:'Market', distance_km:0.2, quantity:1,
      product:{id:name === 'Rice' ? 1 : 2, name, brand:'', category:'Food', price:40, unit:'1 pack', available:true}},
  }));
  const labels = text => batchBasketActions(text, results)?.map(({offer, action}) => [offer.product.name, action]);
  assert.deepEqual(labels('leave this item and add this one'), [['Rice', 'skip'], ['Potatoes', 'add']]);
  assert.deepEqual(labels('leave rice and add potatoes'), [['Rice', 'skip'], ['Potatoes', 'add']]);
  assert.deepEqual(labels("don't add rice and add potatoes"), [['Rice', 'skip'], ['Potatoes', 'add']]);
  assert.deepEqual(labels('do not add the first and never remove potatoes'), [['Rice','skip'], ['Potatoes','skip']]);
  assert.deepEqual(labels('add item 2 and remove first'), [['Rice', 'remove'], ['Potatoes', 'add']]);
  assert.deepEqual(labels('add item two and remove first'), [['Rice', 'remove'], ['Potatoes', 'add']]);
  assert.deepEqual(labels('add all'), [['Rice', 'add'], ['Potatoes', 'add']]);
  assert.equal(batchBasketActions('maybe', results), undefined);
  assert.ok(hasBatchActionIntent('add this item'));
});

test('shop commands match only placed orders at the chosen shop and preserve ambiguities', () => {
  const order = {id:'123abcde-f12-456', customer_name:'Priya Singh', status:'placed', shop_id:2};
  const orders = [order, {...order, status:'awaiting_payment'}, {...order, shop_id:3}];
  for (const text of ["Priya’s order is ready, wake her", "Priya order is ready wake him", "order 123ABCDE-F12 ready", "mark Priya Singh as ready"]) {
    assert.deepEqual(readyMatches(text, orders, 2), [order]);
  }
  for (const text of ['Priya not ready', "Priya isn't ready", 'is Priya ready?', 'priya', 'Priya order is almost ready']) {
    assert.deepEqual(readyMatches(text, orders, 2), []);
  }
  assert.equal(readyMatches('Priya is ready', [...orders,{...order, customer_name:'Priya Shah'}], 2).length, 2);
});
