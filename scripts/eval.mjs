// Offline classifier-only evaluation. Does not call TMS or exercise the web server.
import {readFileSync} from 'node:fs';import {classify} from '../agent.js';
const file=process.argv[2];if(!file)throw Error('Usage: node scripts/eval.mjs /path/to/sample_conversations.jsonl');
const cases=readFileSync(file,'utf8').trim().split(/\r?\n/).map(JSON.parse);let total=0,correct=0,by={};const fixedNow=new Date(2026,11,22,10); // Tuesday, so next three days are valid.
for(const c of cases){let gold=c.gold.action;if(['no_reply','redirect','no_promise'].includes(gold))continue;let state={city:c.city,now:fixedNow},predicted=null;
 for(const text of c.customer_turns){let p=classify(text,state);if(p.type==='ask_address'||p.type==='ask_pin')state={...state,awaiting:'address',addressText:[state.addressText||'',text].join(' ')};else if(p.type==='ask_slot')state={...state,awaiting:'slot',slotText:[state.slotText||'',text].join(' ')};else if(['reattempt','address','prepaid','rto'].includes(p.type))state={...state,pending:p};else if(p.type==='confirm')predicted=state.pending;else if(p.type==='stop'||p.type==='abuse')predicted=p;}
 let expected={address_update:'address',reattempt:'reattempt',prepaid:'prepaid',rto:'rto',opt_out:'stop',close_politely:'abuse'}[gold];let ok=predicted?.type===expected;
 if(ok&&gold==='address_update')ok=predicted.data.pincode===c.gold.pincode&&predicted.data.line1===c.gold.line1&&predicted.data.landmark===c.gold.landmark;
 if(ok&&gold==='reattempt'){let day=new Date(predicted.data.date+'T00:00:00');ok=Math.round((day-new Date(2026,11,22))/86400000)===c.gold.day_offset&&predicted.data.slot===c.gold.slot}
 total++;correct+=Number(ok);let row=by[gold]||={correct:0,total:0};row.total++;row.correct+=Number(ok);
}
console.log(JSON.stringify({description:'Offline intent and exact extracted outcome; excludes no-reply, redirect and no-promise; no TMS or UI',correct,total,accuracy:Number((correct/total*100).toFixed(1)),by_action:by},null,2));
