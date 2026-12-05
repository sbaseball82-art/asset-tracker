import test from 'node:test';
import assert from 'node:assert/strict';
import {parseEnvelope,seal,unseal,MAX_BACKUP_BYTES} from '../app/private-storage.mjs';
const ids=['gross','base'], pass='synthetic-test-passphrase';
const plain={fields:{gross:'2345.67',base:'public'},verified:true};
test('round trip, random salt/iv and no plaintext',async()=>{
 const a=await seal(plain,pass,ids),b=await seal(plain,pass,ids);
 assert.notEqual(a,b);assert.ok(!a.includes('2345.67')&&!a.includes(pass));
 assert.deepEqual(await unseal(a,pass,ids),plain);
 assert.deepEqual(Object.keys(parseEnvelope(a)).sort(),['data','iv','salt','v']);
});
test('wrong password and authenticated tamper rejection',async()=>{
 const a=await seal(plain,pass,ids);
 await assert.rejects(unseal(a,'wrong-passphrase',ids));
 const e=JSON.parse(a);const bytes=Buffer.from(e.data,'base64');bytes[0]^=1;e.data=bytes.toString('base64');
 await assert.rejects(unseal(JSON.stringify(e),pass,ids));
});
test('malformed, plaintext, extra keys and oversized rejected',async()=>{
 const raw=await seal(plain,pass,ids);
 for(const bad of ['{}',JSON.stringify(plain),'x'.repeat(MAX_BACKUP_BYTES+1),JSON.stringify({...JSON.parse(raw),extra:'private'}),JSON.stringify({...JSON.parse(raw),iv:'AAAA'}),JSON.stringify({...JSON.parse(raw),v:2})])assert.throws(()=>parseEnvelope(bad));
 await assert.rejects(seal({...plain,fields:{...plain.fields,secret:'x'}},pass,ids));
 await assert.rejects(seal({...plain,verified:'yes'},pass,ids));
});
