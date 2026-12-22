/** Test C and a controlled lost-response exercise for test E. Never takes external keys. */
import {xdr, Account, Asset, Horizon, Keypair, Networks, Operation as Op, TransactionBuilder as TB} from '@stellar/stellar-sdk';
import assert from 'node:assert/strict';
import {mkdirSync, writeFileSync} from 'node:fs';
import {setTimeout as delay} from 'node:timers/promises';
import {review,combine,checkSignerAccount} from '../prototype/signatures.mjs';
import {Coordinator} from '../prototype/coordinator.mjs';
const h = new Horizon.Server('https://horizon-testnet.stellar.org',{timeout:20000});
const net=Networks.TESTNET, usd=new Asset('USDC','GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5');
const [alice,bob,m]=Array.from({length:3},()=>Keypair.random()), [A,B,M]=[alice,bob,m].map(k=>k.publicKey());
const negative=process.argv.includes('--low-cap');
const stamp=Date.now(), dbfile='local/'+stamp+'.sqlite';
mkdirSync('local',{recursive:true}); mkdirSync('evidence',{recursive:true});
const log={network:'TESTNET',asset:usd.toString(),A,B,M,steps:[]};
const save=()=>writeFileSync('evidence/usdc-'+stamp+'.json',JSON.stringify(log,null,2)+'\n',{flush:true});
const hash=t=>Buffer.from(t.hash()).toString('hex');
const load=a=>h.loadAccount(a);
const units=v=>{const [w,f='']=v.split('.');return BigInt(w+f.padEnd(7,'0'))};
const str=n=>n/10000000n+'.'+String(n%10000000n).padStart(7,'0');
async function route(n){
  const q=(await h.strictReceivePaths([Asset.native()],usd,n).call()).records.find(r=>!r.path.length);
  assert(q,'No direct market for this amount');
  const max=(units(q.source_amount)*105n+99n)/100n;
  assert(max<=500000000n,'Test budget exceeded');
  const sendMax=str(max);
  log.steps.push({at:new Date().toISOString(),quote:q,sendMax}); save();
  return {sendAsset:Asset.native(),sendMax,destAsset:usd,destAmount:n,path:[]};
}
async function build(ops){
  const ac=await load(A);
  const builder=new TB(new Account(A,ac.sequence),{fee:'100',networkPassphrase:net});
  for(const op of ops)builder.addOperation(op);
  return builder.setTimeout(240).build();
}
async function record(id){
  for(let i=0;i<18;i++){
    try{return await h.transactions().transaction(id).call()} catch(e){if(i===17)throw Error('Unknown status for '+id);await delay(2000)}
  }
}
async function post(label,tx,discard=false){
  const id=hash(tx), step={label,id,submitted:new Date().toISOString()};
  log.steps.push(step);save();console.log(label,id);
  try{await h.submitTransaction(tx,{skipMemoRequiredCheck:true})}
  catch(e){step.error=e.response?.data?.extras?.result_codes??e.response?.status??e.name;save();console.log(step.error)}
  if(discard)throw Error('injected lost response');
  const r=await record(id);Object.assign(step,{ledger:r.ledger_attr,success:r.successful});save();assert.equal(r.successful,true);
}
async function snapshot(){
  return Promise.all([A,B,M].map(async address=>{
    const a=await load(address);
    return {address,seq:a.sequence,xlm:a.balances.find(b=>b.asset_type==='native').balance,
      usdc:a.balances.find(b=>b.asset_code==='USDC'&&b.asset_issuer===usd.issuer)?.balance??'0'};
  }));
}
async function run(){
  console.log('Friendbot',A);
  const f=await fetch('https://friendbot.stellar.org/?addr='+A,{signal:AbortSignal.timeout(45000)});
  if(!f.ok)console.log('Friendbot HTTP',f.status);
  for(let i=0;i<15;i++){try{await load(A);break}catch{await delay(1300)}}
  const init=await build([...[B,M].map(destination=>Op.createAccount({destination,startingBalance:'100'})),
    ...[A,M].map(source=>Op.changeTrust({source,asset:usd}))]);
  init.sign(alice,m);await post('create accounts and trustlines',init);
  const buy=await build([Op.pathPaymentStrictReceive({source:A,destination:A,...await route('4')})]);
  buy.sign(alice);await post('obtain 4 test USDC on public testnet market',buy);
  const before=log.before=await snapshot(); save();
  const firstLedger=(await h.ledgers().order('desc').limit(1).call()).records[0].sequence;
  const terms=await route('6');
  if(negative) {terms.sendMax='0.0000001';log.deliberatelyLowCap=terms.sendMax}
  const t=await build([Op.payment({source:A,destination:M,asset:usd,amount:'4'}),
    Op.pathPaymentStrictReceive({source:B,destination:M,...terms})]);
  const id=hash(t),raw=t.toXDR(); let c=new Coordinator(dbfile);
  c.freeze({invoice:'group-pass',hash:id,source:A,seq:t.sequence,maxTime:Number(t.timeBounds.maxTime),
    firstLedger,merchant:M,asset:usd.toString(),amount:'100000000'});
  const reviewed=review(raw,{network:net,merchant:M,asset:usd.toString(),total:'10',
    sequence:(BigInt(before[0].seq)+1n).toString(),fee:'200',maxTime:t.timeBounds.maxTime,
    shares:[{address:A,amount:'4',sendAsset:usd.toString(),sendMax:'4'},
      {address:B,amount:'6',sendAsset:'native',sendMax:terms.sendMax}]});
  assert.equal(id,reviewed);
  const signed={};
  for(const k of [alice,bob]){
    const who=k.publicKey();checkSignerAccount(who,await load(who));
    const copy=TB.fromXDR(raw,net);copy.sign(k);
    signed[who]=copy.toXDR();
  }
  const combined=TB.fromXDR(combine(raw,id,signed),net);
  assert.equal(hash(combined),id);assert(c.verifiedSignaturesReady(id));
  if(negative){
    const bump=TB.buildFeeBumpTransaction(M,'10000',combined,net);
    bump.sign(m);
    const outer=hash(bump);log.inner=id;log.outer=outer;save();
    await c.submit(id,async()=>post('controlled low-cap test with fee bump',bump,true)).catch(err=>assert.equal(err.message,'injected lost response'));
    const failed=await record(outer);
    log.receipt={id:failed.hash,ledger:failed.ledger_attr,closed:failed.created_at,fee:failed.fee_charged,success:failed.successful,
      result:xdr.TransactionResult.fromXDR(failed.result_xdr,'base64').toJSON()};
    const after=log.after=await snapshot();save();c.close();
    assert.equal(failed.successful,false);
    assert.equal(hash(TB.fromXDR(failed.envelope_xdr,net).innerTransaction),id);
    assert(JSON.stringify(log.receipt.result).includes('over_sendmax'));
    assert.equal(after[0].usdc,before[0].usdc);assert.equal(after[0].xlm,before[0].xlm);
    assert.equal(after[1].xlm,before[1].xlm);assert.equal(after[2].usdc,before[2].usdc);
    assert.equal(units(before[2].xlm)-units(after[2].xlm),BigInt(failed.fee_charged));
    assert.equal(BigInt(before[0].seq)+1n,BigInt(after[0].seq));
    log.checksPassed=true;save(); console.log(log.receipt);return;
  }
  try{await c.submit(id,async()=>post('combined checkout',combined,true))}
  catch(e){assert.equal(e.message,'injected lost response')}
  c.close();c=new Coordinator(dbfile);
  log.afterRestart=c.read(id).state;assert.equal(log.afterRestart,'CONFIRMATION_PENDING'); save();
  const r=await record(id);
  log.receipt={id:r.hash,ledger:r.ledger_attr,closed:r.created_at,fee:r.fee_charged,success:r.successful};
  save();assert.equal(r.successful,true);
  const tx=TB.fromXDR(r.envelope_xdr,net);
  assert.equal(hash(tx),id); assert.equal(r.hash,id);assert.equal(r.source_account,A);assert.equal(r.source_account_sequence,t.sequence);
  const ops=(await h.operations().forTransaction(id).call()).records;
  assert.equal(ops.length,2);
  for(const [i,o] of ops.entries()){
    assert.equal(o.transaction_hash,id);assert.equal(o.transaction_successful,true);
    assert.equal(o.type,i?'path_payment_strict_receive':'payment');assert.equal(o.from,i?B:A);
    assert.equal(o.to,M);assert.equal(o.asset_issuer,usd.issuer);assert.equal(o.asset_code,'USDC');
    assert.equal(units(o.amount),i?60000000n:40000000n);
  }
  assert.equal(ops[1].source_asset_type,'native');assert(units(ops[1].source_amount)<=units(terms.sendMax));
  const after=log.after=await snapshot();log.actualXlm=ops[1].source_amount;
  assert.equal(units(after[2].usdc)-units(before[2].usdc),100000000n);
  assert.equal(units(before[0].usdc)-units(after[0].usdc),40000000n);
  assert.equal(units(before[1].xlm)-units(after[1].xlm),units(log.actualXlm));
  assert.equal(units(before[0].xlm)-units(after[0].xlm),BigInt(r.fee_charged));
  log.final=await c.poll(id,async()=>({network:'TESTNET',hash:id,ledger:r.ledger_attr,source:r.source_account,
    seq:r.source_account_sequence,consumed:true,kind:'success',operationsVerified:true,merchant:M,asset:usd.toString(),
    amount:(units(ops[0].amount)+units(ops[1].amount)).toString()}));
  log.outboxRows=c.events().length;c.close();save();assert.equal(log.final,'SETTLED');assert.equal(log.outboxRows,1);
  console.log(log.receipt,log.actualXlm,log.final);
}
run().catch(e=>{console.error(e.name,e.message,e.stack?.split('\n').slice(1,4));process.exitCode=1});
