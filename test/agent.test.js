import {test} from 'node:test';
import assert from 'node:assert/strict';
import {classify,lang,parseSlot} from '../agent.js';
test('STOP overrides an unconfirmed action',()=>assert.equal(classify('STOP',{pending:{type:'reattempt'}}).type,'stop'));
test('explicit confirmation is required',()=>{assert.equal(classify('yes',{pending:{type:'rto'}}).type,'confirm');assert.notEqual(classify('yes',{}).type,'confirm')});
test('language detection and address extraction',()=>{assert.equal(lang('मुझे कल चाहिए'),'hi');assert.equal(lang('நாளை காலை'),'ta');assert.equal(lang('mujhe kal chahiye'),'hinglish');assert.equal(classify('12 MG Road, Bengaluru, 560019').data.pincode,'560019')});
test('slot validates date and Sunday',()=>{let d=new Date(2026,11,26,9);assert.deepEqual(parseSlot('2026-12-28 morning',d),{date:'2026-12-28',slot:'morning',note:'Customer confirmed via rescue chat'});assert.equal(parseSlot('2026-12-27 morning',d),null);assert.equal(parseSlot('2026-12-30 evening',d),null)})
