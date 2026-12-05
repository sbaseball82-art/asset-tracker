import {validateIncome} from './income.mjs';
// Local-only encrypted backup, compatible with existing v1 records.
export const MAX_BACKUP_BYTES=65536;
const encode=v=>btoa(String.fromCharCode(...v));
const decode=v=>{if(typeof v!=='string'||v.length>MAX_BACKUP_BYTES||!/^[A-Za-z0-9+/]+={0,2}$/.test(v))throw Error('base64');const bytes=Uint8Array.from(atob(v),x=>x.charCodeAt(0));if(encode(bytes)!==v)throw Error('base64');return bytes;};
export function parseEnvelope(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>MAX_BACKUP_BYTES)throw Error('size');
 const o=JSON.parse(raw);
 if(!o||typeof o!=='object'||Array.isArray(o)||Object.keys(o).sort().join(',')!=='data,iv,salt,v'||o.v!==1)throw Error('format');
 const salt=decode(o.salt),iv=decode(o.iv),data=decode(o.data);
 if(salt.length!==16||iv.length!==12||data.length<17)throw Error('format');
 return {v:1,salt:o.salt,iv:o.iv,data:o.data};
}
async function derive(pass,salt){
 if(typeof pass!=='string'||pass.length<12)throw Error('passphrase');
 const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
 return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:600000},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
export function validatePlain(o,ids){
 if(!o||typeof o!=='object'||Array.isArray(o)||!['fields,verified','fields,income,verified'].includes(Object.keys(o).sort().join(','))||typeof o.verified!=='boolean'||!o.fields||typeof o.fields!=='object'||Array.isArray(o.fields))throw Error('payload');
 if(Object.keys(o.fields).sort().join(',')!==[...ids].sort().join(','))throw Error('fields');
 const fields={};
 for(const id of ids){const v=o.fields[id];if(typeof v!=='string'||v.length>256)throw Error('field');fields[id]=v;}
 return {fields,verified:o.verified,...(Object.hasOwn(o,'income')?{income:validateIncome(o.income)}:{})};
}
export async function seal(plain,pass,ids){
 const checked=validatePlain(plain,ids),salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),key=await derive(pass,salt);
 const content=new TextEncoder().encode(JSON.stringify(checked));
 const encrypted=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},key,content));
 return JSON.stringify(parseEnvelope(JSON.stringify({v:1,salt:encode(salt),iv:encode(iv),data:encode(encrypted)})));
}
export async function unseal(raw,pass,ids){
 const e=parseEnvelope(raw),key=await derive(pass,decode(e.salt));
 const content=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(e.iv)},key,decode(e.data));
 return validatePlain(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(content)),ids);
}
