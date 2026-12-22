// Disposable live testnet experiment. No private keys or signed envelopes are written.
import { Account, Asset, BASE_FEE, Keypair, Networks, Operation, TransactionBuilder, xdr } from '@stellar/stellar-sdk';
import { writeFileSync, mkdirSync, renameSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
const horizon = 'https://horizon-testnet.stellar.org';
const networkPassphrase = Networks.TESTNET;
const people = ['issuer','alice','bob','merchant','maker','charlie'];
const keys = Object.fromEntries(people.map(name => [name, Keypair.random()]));
const addresses = Object.fromEntries(people.map(name => [name, keys[name].publicKey()]));
const {issuer, alice, bob, merchant, maker, charlie} = addresses;
const asset = new Asset('CREWUSD', issuer);
const xlm = Asset.native();
const path = new URL('../evidence/', import.meta.url);
mkdirSync(path, {recursive:true});
const log = {networkPassphrase, addresses, started:new Date().toISOString(), tests:[]};
const out = new URL('depth-'+issuer.slice(-10)+'.json', path);
function persist(){
  const tmp = new URL(out.href+'.tmp');
  writeFileSync(tmp, JSON.stringify(log,null,2)+'\n',{flush:true});
  renameSync(tmp,out);
}
async function get(url, attempts=5){
  for(let n=1;n<=attempts;n++){
    try{
      const res=await fetch(url,{signal:AbortSignal.timeout(14000)});
      const data=await res.json();
      if(!res.ok) throw Error('GET '+res.status+' '+url+' '+data.title);
      return data;
    }catch(error){
      if(n===attempts) throw error;
      await sleep(1500);
    }
  }
}
const hash = tx => Buffer.from(tx.hash()).toString('hex');
const decode = envelope => TransactionBuilder.fromXDR(envelope,networkPassphrase);
function build(name,seq,ops,signers){
  const builder=new TransactionBuilder(new Account(addresses[name],seq),{fee:name==="alice"?"1000000":BASE_FEE,networkPassphrase});
  for(const op of ops) builder.addOperation(op);
  const frozen=builder.setTimeout(180).build();
  const unsigned=frozen.toXDR();
  const combined=decode(unsigned);
  for(const signer of signers){
    const copy=decode(unsigned);
    copy.sign(keys[signer]);
    const returned=decode(copy.toXDR());
    assert.equal(returned.signatures.length,1);
    assert.equal(hash(returned),hash(frozen));
    const sig=returned.signatures[0];
    const pub=Keypair.fromPublicKey(addresses[signer]);
    assert(pub.verify(frozen.hash(),sig.signature.value));
    combined.signatures.push(sig);
  }
  assert.equal(hash(frozen), hash(combined));
  return combined;
}
async function submit(test,tx){
  const h=hash(tx);
  Object.assign(test,{hash:h,networkURL:horizon+'/transactions/'+h,sequence:tx.sequence,signatureCount:tx.signatures.length,maxTime:tx.timeBounds.maxTime,state:'pending'});
  persist();
  console.log(test.name,h);
  try{
    const res=await fetch('https://soroban-testnet.stellar.org/',{
      method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method:'sendTransaction',params:{transaction:tx.toXDR()}}),
      signal:AbortSignal.timeout(17000)
    });
    test.postStatus=res.status;
    const data=await res.json();
    test.rpcStatus=data.result?.status;
    if(data.result?.errorResultXdr) test.rejection=xdr.TransactionResult.fromXDR(data.result.errorResultXdr,'base64').toJSON();
    if(data.title) test.title=data.title;
  }catch(e){ test.transportError=e.name; }
  persist();
  console.log(test.postStatus,test.rpcStatus||test.transportError||'');
  if(test.rejection) throw Error('Rejected before confirmation '+JSON.stringify(test.rejection));
  const receipt=await get(test.networkURL,55);
  assert.equal(receipt.hash,h);
  assert.equal(receipt.source_account,tx.source);
  assert.equal(receipt.source_account_sequence,tx.sequence);
  assert.equal(hash(decode(receipt.envelope_xdr)),h);
  const result=xdr.TransactionResult.fromXDR(receipt.result_xdr,'base64');
  assert.equal(receipt.successful,result.result.type==='txSuccess');
  Object.assign(test,{state:'confirmed',ledger:receipt.ledger,closedAt:receipt.created_at,successful:receipt.successful,feeStroops:receipt.fee_charged,resultXdr:receipt.result_xdr,result:result.toJSON()});
  persist();
  console.log(test.ledger,JSON.stringify(test.result.result));
}
function units(str){
  const [w,f='']=str.split('.');
  return BigInt(w)*10000000n+BigInt(f.padEnd(7,'0'));
}
async function snapshot(){
  return Object.fromEntries(await Promise.all(people.slice(1).map(async name=>{
    const a=await get(horizon+'/accounts/'+addresses[name]);
    const balance=a.balances.find(b=>b.asset_code==='CREWUSD' && b.asset_issuer===issuer);
    return [name,{sequence:a.sequence,xlm:a.balances.find(b=>b.asset_type==='native').balance,crew:balance?.balance??'0',selling:balance?.selling_liabilities??'0'}];
  })));
}
async function quote(amount){
  const qs=new URLSearchParams({source_assets:'native',destination_asset_type:'credit_alphanum12',destination_asset_code:'CREWUSD',destination_asset_issuer:issuer,destination_amount:amount});
  const data=await get(horizon+'/paths/strict-receive?'+qs);
  return data._embedded.records.find(r=>r.source_asset_type==='native' && r.path.length===0);
}
const direct=Operation.payment({source:alice,destination:merchant,asset,amount:'4'});
const routed=(source,destAmount,sendMax)=>Operation.pathPaymentStrictReceive({source,sendAsset:xlm,sendMax,destination:merchant,destAsset:asset,destAmount,path:[]});
async function run(name,limit,overlap=false,missing=false){
  const before=await snapshot();
  const quotes=await Promise.all((overlap?['3','3']:['6']).map(quote));
  for(const q of quotes) assert.equal(units(q.source_amount),units(q.destination_amount)*2n);
  const moving=name==='moving-cap';
  const ops=moving?[direct,routed(charlie,'6','15'),routed(bob,'6',limit)]:overlap?[routed(alice,'3',limit),routed(bob,'3',limit)]:[direct,routed(bob,'6',limit)];
  const signers=moving?['alice','charlie','bob']:missing?['alice']:['alice','bob'];
  const tx=build('alice',before.alice.sequence,ops,signers);
  const test={name,before,quotes,limit,signers};
  log.tests.push(test);
  await submit(test,tx);
  const after=test.after=await snapshot();
  persist();
  const success=name==='exact';
  const change=(role,asset)=>units(after[role][asset])-units(before[role][asset]);
  assert.equal(test.successful,success);
  assert.equal(change('alice','xlm'),-BigInt(test.feeStroops));
  assert.equal(change('alice','crew'),success?-40000000n:0n);
  assert.equal(change('bob','xlm'),success?-120000000n:0n);
  assert.equal(change('merchant','crew'),success?100000000n:0n);
  assert.equal(change('maker','crew'),success?-60000000n:0n);
  assert.equal(change('maker','xlm'),success?120000000n:0n);
  assert.equal(change('maker','selling'),success?-60000000n:0n);
  assert.equal(BigInt(after.alice.sequence),BigInt(before.alice.sequence)+1n);
  assert.equal(after.bob.sequence,before.bob.sequence);
  if(moving) assert.equal(change('charlie','xlm'),0n);
  if(!success){
    const expected=missing?'bad_auth':overlap?'too_few_offers':'over_sendmax';
    assert(JSON.stringify(test.result).replaceAll('_','').includes(expected.replaceAll('_','')));
  }
  test.checksPassed=true;
  persist();
}
assert.equal((await get(horizon+'/')).network_passphrase,networkPassphrase);
console.log('Testnet setup',issuer);
await get('https://friendbot.stellar.org/?addr='+issuer);
const a=await get(horizon+'/accounts/'+issuer);
log.setup={name:'seed'};
const setup=build('issuer',a.sequence,[
  ...[alice,bob,merchant,maker,charlie].map(destination=>Operation.createAccount({destination,startingBalance:'100'})),
  ...[alice,merchant,maker].map(source=>Operation.changeTrust({source,asset})),
  ...[alice,maker].map(destination=>Operation.payment({destination,asset,amount:'20'})),
  Operation.manageSellOffer({source:maker,selling:asset,buying:xlm,amount:'10',price:'2',offerId:'0'}),
  Operation.manageSellOffer({source:maker,selling:asset,buying:xlm,amount:'10',price:'4',offerId:'0'})
],['issuer','alice','merchant','maker']);
await submit(log.setup,setup);
assert(log.setup.successful);
await run('moving-cap','13');
try { await run('missing-bob','15',false,true); } catch (error) {
  const test=log.tests.at(-1);
  if(test.name!=='missing-bob'||!JSON.stringify(test.rejection||{}).includes('op_bad_auth')) throw error;
  test.state='rpc-rejected';test.after=await snapshot();persist();assert.deepEqual(test.before,test.after);
  console.log('RPC rejected missing authorization. No ledger inclusion claimed.');
}
