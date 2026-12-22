/* src/versioning.js */
/* 软件版本（语义化版本 主版本.次版本.修订号，全项目只在这里改）+ 内容版本：只散列实际数据 / 完整规则 / 分析设置，不用文件名或行数代替内容。 */
(function(root){
'use strict';
function stable(value){
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(v=>stable(v)??'null').join(',')+']';
 return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(value[k])).join(',')+'}';
}
const K=new Uint32Array([0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2]);
const rr=(x,n)=>(x>>>n)|(x<<(32-n));
function sha256(input){
 const src=typeof input==='string'?new TextEncoder().encode(input):new Uint8Array(input.buffer||input,input.byteOffset||0,input.byteLength);
 const len=Math.ceil((src.length+9)/64)*64,b=new Uint8Array(len);b.set(src);b[src.length]=128;const dv=new DataView(b.buffer);dv.setUint32(len-8,Math.floor(src.length/0x20000000));dv.setUint32(len-4,(src.length*8)>>>0);
 const H=new Uint32Array([0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19]),w=new Uint32Array(64);
 for(let off=0;off<len;off+=64){for(let i=0;i<16;i++)w[i]=dv.getUint32(off+4*i);for(let i=16;i<64;i++){const a=w[i-15],c=w[i-2];w[i]=(w[i-16]+(rr(a,7)^rr(a,18)^(a>>>3))+w[i-7]+(rr(c,17)^rr(c,19)^(c>>>10)))>>>0;}
 let [a,c,d,e,f,g,h,j]=H;for(let i=0;i<64;i++){const t1=(j+(rr(f,6)^rr(f,11)^rr(f,25))+((f&g)^(~f&h))+K[i]+w[i])>>>0,t2=((rr(a,2)^rr(a,13)^rr(a,22))+((a&c)^(a&d)^(c&d)))>>>0;j=h;h=g;g=f;f=(e+t1)>>>0;e=d;d=c;c=a;a=(t1+t2)>>>0;}[a,c,d,e,f,g,h,j].forEach((v,i)=>H[i]=(H[i]+v)>>>0);}
 return [...H].map(x=>x.toString(16).padStart(8,'0')).join('');
}
async function digest(input){const src=typeof input==='string'?new TextEncoder().encode(input):new Uint8Array(input.buffer||input,input.byteOffset||0,input.byteLength);if(globalThis.crypto?.subtle){const b=await crypto.subtle.digest('SHA-256',src);return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');}return sha256(src);}
async function data(meta,bytes){return digest(stable({n:meta.n,ym:meta.ym,cols:meta.cols})+'|'+await digest(bytes));}
const APP='5.4.0';
const api={app:APP,stable,sha256,digest,data};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.AnyDVersion=api;
})(globalThis);
