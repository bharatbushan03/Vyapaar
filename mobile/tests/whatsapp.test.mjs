import test from 'node:test';
import assert from 'node:assert/strict';
import {originalAmounts, revision, when} from '../whatsappData.ts';

const draft={requested:[{product_id:1,name:'Milk',quantity:2},{product_id:2,name:'Bread',quantity:1}],
  current:[{product_id:1,quantity:1.5},{product_id:2,quantity:0}]};
test('WhatsApp review preserves approved fractions, drops zeros and never submits display prices',()=>{
  assert.deepEqual(revision(draft,originalAmounts(draft)),[{product_id:1,quantity:1.5}]);
  assert.deepEqual(revision(draft,{1:'0.25',2:'1'}),[{product_id:1,quantity:0.25},{product_id:2,quantity:1}]);
  for(const invalid of ['','3','-1','0.0001','2e0','NaN']) assert.throws(()=>revision(draft,{1:invalid}));
});
test('pickup dates are displayed in Indian time regardless of device time zone',()=>{
  assert.match(when('2026-12-02T20:30:00Z'),/3 Dec.*2:00.*IST/);
});
