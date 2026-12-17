const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const Module=require('node:module');const ts=require('typescript');
const file=require('node:path').resolve(__dirname,'../src/lib/auction-live.ts');const compiled=new Module(file);compiled._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,file);const {rankTeams,AuctionReconciler}=compiled.exports;
const teams=[{id:'a',name:'Alpha'},{id:'b',name:'Bravo'},{id:'c',name:'Charlie'}];
const bid=(team,amount,id=team,playerId='p',active=true)=>({id,teamId:team,amount,playerId,active});
const snapshot=(revision=1,teamBids=[],player='p')=>({revision,teams,teamBids,currentPlayer:player?{id:player}:null,highestBid:teamBids[0]});
const sale={saleId:'bid-sale',playerId:'p',teamId:'c',player:'Player',teamName:'Charlie',amount:55000,revision:3};
test('initial order is stable; no-bid teams have no fabricated rank',()=>{const rows=rankTeams(snapshot());assert.deepEqual(rows.map(r=>r.team.id),['a','b','c']);assert.ok(rows.every(r=>!r.bid&&!r.rank));});
test('a lower team overtakes both previous bidders',()=>{const before=rankTeams(snapshot(1,[bid('a',50000),bid('b',45000),bid('c',40000)]));const after=rankTeams(snapshot(2,[bid('a',50000),bid('b',45000),bid('c',55000)]));assert.deepEqual(before.map(r=>r.team.id),['a','b','c']);assert.deepEqual(after.map(r=>r.team.id),['c','a','b']);assert.deepEqual(after.map(r=>r.rank),[1,2,3]);});
test('equal amounts have deterministic name/id order',()=>assert.deepEqual(rankTeams(snapshot(1,[bid('c',50000),bid('a',50000),bid('b',50000)])).map(r=>r.team.id),['a','b','c']));
test('inactive, previous-player bids excluded, highest valid bid per team selected',()=>{const rows=rankTeams(snapshot(2,[bid('a',10,'one'),bid('a',20,'two'),bid('b',90,'old','old'),bid('c',100,'undone','p',false)]));assert.equal(rows[0].bid.amount,20);assert.equal(rows[1].bid,undefined);assert.equal(rows[2].bid,undefined);});
test('new-player context resets ranks',()=>assert.ok(rankTeams(snapshot(3,[bid('a',50000)],'next')).every(r=>!r.bid)));
test('rapid state revisions cannot roll backwards',()=>{const m=new AuctionReconciler();m.synchronize(snapshot(1));for(const version of [2,6,4,5,8,7])m.accept(snapshot(version));assert.equal(m.snapshot.revision,8);});
test('confirmed live sale triggers once before the next snapshot',()=>{const m=new AuctionReconciler();m.synchronize(snapshot(2));assert.equal(m.sale(sale),true);assert.equal(m.sale(sale),false);});
test('sale arriving after the HTTP/state response is recognized once',()=>{const m=new AuctionReconciler();m.synchronize(snapshot(2));m.accept(snapshot(3,[],'next'));assert.equal(m.sale(sale),true);assert.equal(m.sale(sale),false);});
test('initial load and reconnection do not replay historical sales',()=>{const m=new AuctionReconciler();m.accept(snapshot(2));assert.equal(m.sale(sale),false);m.synchronize(snapshot(2));m.disconnect();assert.equal(m.sale(sale),false);m.synchronize(snapshot(3,[],'next'));assert.equal(m.sale(sale),false);});
test('late previous-player event after new bids is ignored',()=>{const m=new AuctionReconciler();m.synchronize(snapshot(2));m.accept(snapshot(3,[],'next'));m.accept(snapshot(4,[],'next'));assert.equal(m.sale(sale),false);});
test('rejected/pending actions without a confirmed event do not create a celebration',()=>{const m=new AuctionReconciler();m.synchronize(snapshot(2));assert.equal(m.sale({...sale,saleId:''}),false);assert.equal(m.sale({...sale,amount:0}),false);assert.equal(m.sale({...sale,playerId:'foreign'}),false);});
test('undo is authoritative even when the new amount is lower',()=>{const m=new AuctionReconciler();m.synchronize(snapshot(1,[bid('a',100)]));m.accept(snapshot(2,[bid('b',90)]));assert.equal(rankTeams(m.snapshot)[0].team.id,'b');});

test('unsold hammer plays once for a confirmed result even when the next snapshot arrives first',()=>{
  const model=new AuctionReconciler();
  model.synchronize(snapshot(1));
  model.accept(snapshot(2,[],'next'));
  assert.equal(model.unsold('p',2),true);
  assert.equal(model.unsold('p',2),false);
  model.disconnect();
  assert.ok(!model.unsold('next',3));
});
