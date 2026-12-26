// Run with: node test.js
// Uses a mock of the Obsidian API and plain `cp -Rp`, so it does not test APFS cloning itself.
const Module=require('module'),fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert'),cp=require('child_process');
const notices=[];const real=cp.execFile;let failCp=false;
cp.execFile=(b,a,o,cb)=>{assert.equal(b,'/bin/cp');assert.equal(a[0],'-Rcp');
 real('/bin/cp',['-Rp',a[1],a[2]],o,(e,x,y)=>failCp?cb(new Error('boom'),'','boom'):cb(e,x,y))};
class Plugin{constructor(a,d){this.app=a;this.d=d}async loadData(){return this.d}async saveData(){}addCommand(){}addSettingTab(){}register(){}registerInterval(){}}
const Platform={isMacOS:true};
const ol=Module._load;Module._load=(r,...x)=>r==='obsidian'?{Plugin,PluginSettingTab:class{},Setting:class{},Notice:class{constructor(m){notices.push(m)}},Platform}:ol(r,...x);
console.error=()=>{};
const P=require('./main.js');
(async()=>{
 const t=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),'b ')));const v=path.join(t,'Vault'),d=path.join(t,'Ω Backups');
 fs.mkdirSync(path.join(v,'Ψ A'),{recursive:true});fs.mkdirSync(d);fs.writeFileSync(path.join(v,'Ψ A','n.md'),'hi');
 const mk=async o=>{const p=new P({vault:{adapter:{getBasePath:()=>v}},workspace:{onLayoutReady(){}}},o);await p.onload();return p};
 const ls=()=>fs.readdirSync(d).sort();
 // decoys + old backups
 for(const n of ['Vault 2020-01-01_000000','Vault 2020-01-02_000000','Vault 2020-01-03_000000','Vault 2020-01-04_000000','Vault 2020-01-05','Other 2020-01-01_000000','Vault 2020-01-01_000000.partial'])fs.mkdirSync(path.join(d,n));
 fs.writeFileSync(path.join(d,'Vault 2020-01-01.zip'),'z');
 let p=await mk({destination:d});await p.runIfDue();
 let l=ls();console.log(l);
 assert(!l.includes('Vault 2020-01-01_000000')&&!l.includes('Vault 2020-01-02_000000'));
 assert(l.includes('Vault 2020-01-03_000000')&&l.includes('Vault 2020-01-04_000000'));
 assert(l.includes('Vault 2020-01-05')&&l.includes('Vault 2020-01-01.zip')&&l.includes('Other 2020-01-01_000000'));
 assert(!l.some(x=>x.endsWith('.partial')));
 const n=l.filter(x=>/^Vault 202[6-9]/.test(x)||/^Vault 20[3-9]/.test(x))[0];
 assert.equal(fs.readFileSync(path.join(d,n,'Ψ A','n.md'),'utf8'),'hi');
 await p.runIfDue();assert.deepEqual(ls(),l,'not due');
 await new Promise(r=>setTimeout(r,1100));failCp=true;await p.run(true);assert.deepEqual(ls(),l,'failure leaves nothing');assert(p.retryAfter>Date.now());failCp=false;
 await p.run(true);assert.equal(ls().length,l.length,'manual: +1, prunes 1');console.log(notices);
 const bad=async(x,re)=>{const q=await mk({destination:x});await assert.rejects(q.resolvePaths(),re)};
 await bad('',/Choose/);await bad('rel',/full path/);await bad(path.join(v,'Ψ A'),/outside/);await bad(path.join(t,'no'),/not found/);if(fs.existsSync('/dev/shm'))await bad('/dev/shm',/different volume/);
 const k=await mk({destination:d,keepDays:0});assert.equal(await k.prune(await k.resolvePaths()),0);
 console.log('ALL OK');
})().catch(e=>{console.log('FAIL',e);process.exit(1)});
