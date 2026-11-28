import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeQr } from '../qr.mjs';

test('QR byte mode selects smallest Q version and preserves finder and timing patterns', () => {
  for (const [length, size] of [[1,21],[12,25],[21,29],[33,33]]) {
    const matrix = encodeQr('a'.repeat(length));
    assert.equal(matrix.length, size);
    for (const [x,y] of [[0,0],[size-7,0],[0,size-7]]) {
      for (let dy=0;dy<7;dy++) for (let dx=0;dx<7;dx++) {
        const distance = Math.max(Math.abs(dx-3), Math.abs(dy-3));
        assert.equal(matrix[y+dy][x+dx], distance !== 2);
      }
    }
    for(let n=8;n<size-8;n++) assert.equal(matrix[6][n], n%2===0);
  }
  assert.throws(() => encodeQr('a'.repeat(47)));
});

test('independently reads format, unmasks byte data, and verifies Q parity', () => {
  const masks = [(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,x=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(y/2)+Math.floor(x/3))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
  for (const input of ['a','a'.repeat(12),'cables://box/BOX-7K3M','a'.repeat(46)]) {
    const m=encodeQr(input), n=m.length, version=(n-17)/4;
    let f=0; const coords=[[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    coords.forEach(([x,y],i)=>{if(m[y][x])f|=1<<i});
    let mask=-1;
    for(let k=0;k<8;k++){const d=(3<<3)|k;let r=d<<10;for(let i=14;i>=10;i--)if(r&(1<<i))r^=0x537<<(i-10);if(((d<<10)|r)^0x5412 ^ f)continue;mask=k;}
    assert.notEqual(mask,-1, 'valid Q format BCH');
    const reserved=(x,y)=> (x<9&&y<9)||(x>=n-8&&y<9)||(x<9&&y>=n-8)||x===6||y===6||(version>1&&x>=n-9&&x<=n-5&&y>=n-9&&y<=n-5);
    const bits=[];
    for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let i=0;i<n;i++){const y=((right+1)&2)===0?n-1-i:i;for(let j=0;j<2;j++){const x=right-j;if(!reserved(x,y))bits.push(Number(m[y][x]!==masks[mask](x,y)));}}}
    const read=(start,count)=>bits.slice(start,start+count).reduce((a,b)=>2*a+b,0);
    const [capacity,blocks,ec]=[null,[13,1,13],[22,1,22],[34,2,18],[48,2,26]][version];
    const bytes=Array.from({length:capacity+blocks*ec},(_,i)=>read(i*8,8));
    const plain=Array.from({length:blocks},(_,b)=>Array.from({length:capacity/blocks},(_,i)=>bytes[i*blocks+b])).flat();
    const plainBits=plain.flatMap(b=>Array.from({length:8},(_,i)=>(b>>>(7-i))&1));
    const take=(start,count)=>plainBits.slice(start,start+count).reduce((a,b)=>2*a+b,0);
    assert.equal(take(0,4),4); assert.equal(take(4,8),input.length);
    assert.equal(String.fromCharCode(...Array.from({length:input.length},(_,i)=>take(12+i*8,8))),input);
    // Divisibility by every root of the QR generator polynomial independently verifies RS parity.
    const mul=(a,b)=>{let out=0;while(b){if(b&1)out^=a;b>>=1;a<<=1;if(a&256)a^=0x11d;}return out;};
    const power=i=>{let v=1;while(i--)v=mul(v,2);return v;};
    for(let block=0;block<blocks;block++) {
      const code=[...Array.from({length:capacity/blocks},(_,i)=>bytes[i*blocks+block]),...Array.from({length:ec},(_,i)=>bytes[capacity+i*blocks+block])];
      for(let root=0;root<ec;root++) assert.equal(code.reduce((sum,b)=>mul(sum,power(root))^b,0),0, `RS root ${root}`);
    }
  }
});

