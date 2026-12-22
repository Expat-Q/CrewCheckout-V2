// Read-only. Fetch recorded transactions, verify body digest, sources, limits and outcome.
import {TransactionBuilder, Networks, Keypair, xdr} from '@stellar/stellar-sdk';
import {readdirSync,readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const dir=new URL('../evidence/',import.meta.url);
const load=path=>JSON.parse(readFileSync(new URL(path,dir)));
const cases=[];
for(const path of readdirSync(dir)){
 if(!path.endsWith('.json'))continue;
 const doc=load(path);
 if(doc.final==='SETTLED')cases.push({name:'test USDC',hash:doc.receipt.id,ledger:doc.receipt.ledger,successful:true,feeStroops:doc.receipt.fee,merchant:doc.M,issuer:doc.asset.split(':')[1],code:'USDC',sources:[doc.A,doc.B],limit:doc.steps.filter(s=>s.quote).at(-1).sendMax});
 for(const t of doc.tests||[])if(t.checksPassed){
  const {alice,bob,charlie,issuer,merchant}=doc.addresses;
  cases.push({...t,merchant,issuer,code:'CREWUSD',sources:charlie&&t.name==='moving-cap'?[alice,charlie,bob]:[alice,bob]})
 }
}
assert(cases.length>=3);
for(const c of cases){
 const response=await fetch('https://horizon-testnet.stellar.org/transactions/'+c.hash,{signal:AbortSignal.timeout(20000)});
 assert(response.ok,'Receipt unavailable. Check testnet retention or index availability.');
 const r=await response.json();
 const tx=TransactionBuilder.fromXDR(r.envelope_xdr,Networks.TESTNET);
 assert.equal(Buffer.from(tx.hash()).toString('hex'),c.hash);
 assert.equal(tx.source,c.sources[0]);assert.equal(r.ledger,c.ledger);
 assert.equal(r.successful,c.successful);assert.equal(r.fee_charged,c.feeStroops);
 assert.equal(tx.operations.length,c.sources.length);
 const result=xdr.TransactionResult.fromXDR(r.result_xdr,'base64');
 assert.equal(result.result.type,c.successful?'txSuccess':'txFailed');
 if(c.resultXdr)assert.equal(r.result_xdr,c.resultXdr);
 for(const [i,o] of tx.operations.entries()){
  assert.equal(o.source,c.sources[i]);assert.equal(o.destination,c.merchant);
  const a=o.asset??o.destAsset;
  assert.equal(a.code,c.code);assert.equal(a.issuer,c.issuer);
  const signed=tx.signatures.some(s=>Keypair.fromPublicKey(o.source).verify(tx.hash(),s.signature.value));
  assert.equal(signed,!(c.name==='missing-bob'&&i===1));
  const direct=i===0&&c.name!=='overlap';
  assert.equal(o.type,direct?'payment':'pathPaymentStrictReceive');
  assert.equal(o.amount??o.destAmount,direct?'4.0000000':c.name==='overlap'?'3.0000000':'6.0000000');
  if(!direct){assert(o.sendAsset.isNative());assert.equal(o.path.length,0);
    assert.equal(o.sendMax,i===1&&c.name==='moving-cap'?'15.0000000':c.limit.includes('.')?c.limit:c.limit+'.0000000')}
 }
 console.log(c.name,c.ledger,result.result.type,c.hash);
}
