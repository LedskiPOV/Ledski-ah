import { buildSync } from "esbuild";
import test from "node:test";
import assert from "node:assert/strict";
const script = buildSync({ entryPoints:["lib/invest.ts"], bundle:true, platform:"node", format:"cjs", write:false });
const mod = {exports:{}};
new Function("module","exports",script.outputFiles[0].text)(mod,mod.exports);
const { gold,invest } = mod.exports;
const now = Date.parse("2027-01-03T23:25:00Z");
const slot = { day:0, hour:4, price:12001, weeks:2, sold:7, delta:10,consistent:true };
const make = (id,category="Potions",q={}) => ({ it:{id,category},
  q:{ask:10000,depth:140,qty:500,sold:1000,...q}, slots:[slot] });
const all = ["Flasks","Potions","Food","Elixirs","Misc","Materials"].map((c,i)=>make(i+1,c));
const plan = (p,b=gold("100"),h=48) => invest(p,b,h,now,false);

test("Gold accepts comma and point with whole copper precision only",()=>{
  for (const v of ["","0","-56",".","1.00001","20g","2e3","4,4.0","12345678"]) assert.equal(gold(v),0);
  assert.equal(gold(" 3,0401 "),30401);
  assert.equal(gold("400.5"),4005000);
});
test("Equal gold allocations, flask cap, actual spend ROI and rounded per-unit cut",()=>{
  const r = plan(all);
  assert.deepEqual(r.rows.map(x=>x.n),[5,20,20,20,20]);
  assert.equal(r.left,150000);
  assert.equal(r.profit,85*1400);
  assert.equal(r.fee,85*601);
  assert.equal(r.cost+r.profit+r.fee,r.gross);
  assert.equal(r.roi,14);
});
test("Depth, 24h volume and category exposure restrict quantity. One trade cannot form a plan",()=>{
  const a = plan([make(1,"Food",{depth:7}),make(2,"Food",{sold:140}),make(3,"Food",{sold:180})]);
  assert.equal(a.rows.length,2);
  assert.ok(a.rows.every(x=>x.n <= x.sold/20 && x.n<=20));
  assert.equal(a.rows[0].n,7);
  assert.equal(plan([make(5),make(5)]).rows.length,0);
  assert.equal(plan(all,10).rows.length,0);
});
test("Rejects stale, slow, out-of-stock, low-margin and unsupported forecasts",()=>{
  assert.equal(invest(all,1e6,48,now,true).rows.length,0);
  for(const change of [{ask:0},{qty:0},{depth:null},{sold:19},{sold:100},{ask:11000},{sold:Infinity}])
    assert.equal(plan([make(1,"Food",change),make(2)]).cost,0);
  for(const change of [{day:4},{consistent:false},{weeks:1},{sold:0},{price:10500}])
    assert.equal(plan([{...make(1),slots:[{...slot,...change}]},make(2)]).cost,0);
});
test("Earlier competitive windows beat slow ones, horizons remain strict",()=>{
  const p = all.map(row=>({...row,slots:[slot,{...slot,price:12300,day:1}]}));
  assert.ok(plan(p).rows.every(r=>r.at===Date.parse("2027-01-04T03:00:00Z")));
  assert.equal(plan(p,1e6,1).cost,0);
});
test("Randomized budgets never overspend or allocate fractional units",()=>{
  for(let j=1;j<=250;j++){
    const b=9137*j;
    const r=plan(all.map((e,i)=>({...e,q:{...e.q,depth:(j*i)%98+1,ask:(j*(i+1)*73)%10000+1}})),b);
    assert.equal(r.cost+r.left,b);
    assert.ok(r.left>=0 && r.rows.length!==1 && r.rows.length<=5);
    for(const x of r.rows) assert.ok(x.n>0 && Number.isInteger(x.n) && x.buy*x.n<=b/5);
  }
});
