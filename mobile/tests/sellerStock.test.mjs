import {test} from 'node:test';
import assert from 'node:assert/strict';
import {localCommands, planChanges, inventoryReport, suggestCategory} from '../sellerStock.ts';

const rice = {id:1,name:'Rice',unit:'kg',quantity:2,price:40,brand:'Gold',category:'Staples'};
const potatoes = {id:2,name:'Potatoes',unit:'kg',quantity:20,price:25,brand:'',category:'Vegetables'};
const milk = {id:3,name:'Milk',unit:'ltr',quantity:7,price:50,brand:'Fresh',category:'Dairy'};
const snack = {id:4,name:'Aloo Bhujia',unit:'pieces',quantity:0,price:10,brand:'',category:'Snacks'};
const products = [rice,potatoes,milk,snack];
const parse = (text,items=products)=>planChanges(localCommands(text),items);

test('one review combines deliveries, absolute counts and price corrections',()=>{
  const result = parse('Add 10 kg rice and 5 kg potatoes, set milk price to 55');
  assert.deepEqual(result.issues,[]);
  assert.deepEqual(result.proposals.map(p=>p.changes),[{quantity:12},{quantity:25},{price:55}]);
  assert.deepEqual(parse('Set milk stock to 4.5 ltr\nset milk price to ₹58').proposals[0].changes,{quantity:4.5,price:58});
  assert.deepEqual(parse('add 3 kg rice at 46').proposals[0].changes,{quantity:5,price:46});
  assert.equal(rice.quantity,2);
  assert.equal(parse('new 12 pieces bread at 40').create.price,40);
});

test('Hindi commands respect the unit and exact catalog name',()=>{
  assert.equal(parse('५ किलो चावल जोड़ो').proposals[0].changes.quantity,7);
  assert.equal(parse('दूध का दाम 55 करो').proposals[0].changes.price,55);
  assert.equal(parse('आलू का स्टॉक 8 किलो करो').proposals[0].changes.quantity,8);
  assert.equal(parse('Add 2 kg aloo',[snack]).proposals.length,0);
});

test('unsafe or ambiguous requests never produce a partial batch',()=>{
  for (const phrase of ["Don't add 10 kg rice",'Add -2 kg rice','Set milk price to 0','Add 2.5 pieces aloo bhujia',
      'Add 2 kg milk','Add 2 kg rice and 1 kg salt','Add 1 kg rice and 2 kg rice','add 1,000 kg rice',
      'set rice stock to 1.2 kg','Add 1 kg rice?','new 2 kg rice']) {
    const batch = parse(phrase);
    assert.ok(batch.issues.length,phrase);
    assert.equal(batch.proposals.length,0,phrase);
    assert.equal(batch.create,undefined,phrase);
  }
  const more = products.concat({...rice,id:6,brand:'Other'});
  assert.equal(parse('add 2 kg rice',more).proposals.length,0);
  assert.equal(parse('add 2 kg Gold rice',more).proposals.length,1);
  assert.equal(parse('add 2 kg rice',[{...rice,quantity:null}]).proposals.length,0);
});

test('Indian calendar cutoffs, restock rounding and missing sales history',()=>{
  const {counts,restock} = inventoryReport([{...rice,expiry_date:'2026-08-31'},milk,snack,potatoes],
    {1:10,3:10.1,2:42},Date.parse('2026-08-31T19:00:00Z'));
  assert.equal(counts.Expired,1);
  assert.equal(counts['Sold out'],1);
  assert.deepEqual(restock.map(r=>[r.product.id,r.suggested]),[[4,null],[2,22],[3,3.25]]);
});

test('local category classifier abstains for unrelated or ambiguous names',()=>{
  assert.equal(suggestCategory('Brown Rice',products),'Staples');
  assert.equal(suggestCategory('Face wash',products),undefined);
  assert.equal(suggestCategory('Rice',[rice,{...rice,category:'Other'}]),undefined);
});
