// ISO/IEC 18004 byte-mode encoder, versions 1–4, error correction Q.
// Written for this project; no third-party code or runtime dependency.
const specs = [null, [13,1,13], [22,1,22], [34,2,18], [48,2,26]];
const masks = [
  (x,y)=>(x+y)%2===0, (x,y)=>y%2===0, (x)=>x%3===0,
  (x,y)=>(x+y)%3===0, (x,y)=>(Math.floor(y/2)+Math.floor(x/3))%2===0,
  (x,y)=>(x*y%2+x*y%3)===0, (x,y)=>(x*y%2+x*y%3)%2===0,
  (x,y)=>((x+y)%2+x*y%3)%2===0,
];
function multiply(a,b) {
  let result=0;
  while (b) { if (b&1) result ^= a; a <<= 1; if (a&256) a ^= 0x11d; b >>>= 1; }
  return result;
}
function remainder(data, count) {
  let generator=[1], root=1;
  for(let i=0;i<count;i++) {
    const next=Array(generator.length+1).fill(0);
    generator.forEach((v,j)=>{ next[j]^=v; next[j+1]^=multiply(v,root); });
    generator=next; root=multiply(root,2);
  }
  const result=Array(count).fill(0);
  for(const byte of data) {
    const factor=byte^result.shift(); result.push(0);
    for(let i=0;i<count;i++) result[i]^=multiply(generator[i+1],factor);
  }
  return result;
}
function words(bytes, version) {
  const [capacity, blocks, ec]=specs[version], bits=[];
  function append(value,n) { for(let i=n-1;i>=0;i--) bits.push((value>>>i)&1); }
  append(4,4); append(bytes.length,8); for(const byte of bytes) append(byte,8);
  append(0,Math.min(4,capacity*8-bits.length)); while(bits.length%8) bits.push(0);
  const data=[]; for(let i=0;i<bits.length;i+=8) data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));
  while(data.length<capacity) data.push(data.length%2 === Math.ceil(bits.length/8)%2 ? 0xec : 0x11);
  const size=capacity/blocks, parts=Array.from({length:blocks},(_,i)=>data.slice(i*size,(i+1)*size));
  const parity=parts.map(p=>remainder(p,ec)), result=[];
  for(let i=0;i<size;i++) for(const part of parts) result.push(part[i]);
  for(let i=0;i<ec;i++) for(const part of parity) result.push(part[i]);
  return result;
}
function format(mask) {
  const data=(3<<3)|mask; let rem=data<<10;
  for(let i=14;i>=10;i--) if((rem>>>i)&1) rem ^= 0x537<<(i-10);
  return ((data<<10)|rem)^0x5412;
}
function matrix(version, data, mask) {
  const n=17+version*4, m=Array.from({length:n},()=>Array(n).fill(null));
  const set=(x,y,v)=>{if(x>=0&&y>=0&&x<n&&y<n)m[y][x]=v;};
  for(const [cx,cy] of [[3,3],[n-4,3],[3,n-4]]) for(let y=-4;y<=4;y++) for(let x=-4;x<=4;x++) {
    const d=Math.max(Math.abs(x),Math.abs(y)); set(cx+x,cy+y,d!==2&&d!==4);
  }
  for(let i=8;i<n-8;i++) {set(i,6,i%2===0);set(6,i,i%2===0);}
  if(version>1) { const c=n-7; for(let y=-2;y<=2;y++) for(let x=-2;x<=2;x++) set(c+x,c+y,Math.max(Math.abs(x),Math.abs(y))!==1); }
  const f=format(mask), bit=i=>Boolean((f>>>i)&1);
  for(let i=0;i<=5;i++)set(8,i,bit(i)); set(8,7,bit(6)); set(8,8,bit(7)); set(7,8,bit(8));
  for(let i=9;i<15;i++)set(14-i,8,bit(i));
  for(let i=0;i<8;i++)set(n-1-i,8,bit(i)); for(let i=8;i<15;i++)set(8,n-15+i,bit(i)); set(8,n-8,true);
  let index=0;
  for(let right=n-1;right>=1;right-=2) {
    if(right===6) right=5;
    for(let vert=0;vert<n;vert++) {
      const y=((right+1)&2)===0 ? n-1-vert : vert;
      for(let j=0;j<2;j++) {const x=right-j;if(m[y][x]!==null)continue;
        const value=index<data.length*8 ? ((data[index>>>3]>>>(7-index%8))&1)!==0 : false;
        m[y][x]=value!==masks[mask](x,y); index++;
      }
    }
  }
  return m;
}
function score(m) {
  const n=m.length; let p=0;
  for(let axis=0;axis<2;axis++) for(let a=0;a<n;a++) {
    let run=1, line='';
    for(let b=0;b<n;b++) {const v=axis?m[b][a]:m[a][b]; line+=v?'1':'0';
      if(b && v===(axis?m[b-1][a]:m[a][b-1])) run++; else {if(run>=5)p+=run-2;run=1;}
    } if(run>=5)p+=run-2;
    for(let i=0;i<=n-11;i++) if(line.slice(i,i+11)==='00001011101'||line.slice(i,i+11)==='10111010000')p+=40;
  }
  let dark=0; for(let y=0;y<n;y++)for(let x=0;x<n;x++) {if(m[y][x])dark++; if(x&&y&&m[y][x]===m[y-1][x]&&m[y][x]===m[y][x-1]&&m[y][x]===m[y-1][x-1])p+=3;}
  p+=Math.floor(Math.abs(dark*20-n*n*10)/(n*n))*10; return p;
}
export function encodeQr(text) {
  const bytes=new TextEncoder().encode(text);
  const version=specs.findIndex((s,i)=>i>0 && bytes.length<=s[0]-2);
  if(version<1)throw new RangeError('QR payload exceeds version 4 Q capacity');
  const data=words(bytes,version); let best,bestScore=Infinity;
  for(let mask=0;mask<8;mask++) {const candidate=matrix(version,data,mask), value=score(candidate);if(value<bestScore){best=candidate;bestScore=value;}}
  return best;
}
