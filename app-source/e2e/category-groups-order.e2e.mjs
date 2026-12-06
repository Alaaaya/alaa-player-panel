import {chromium} from 'playwright-core';
import {spawn,spawnSync} from 'node:child_process';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const root=process.cwd(), dir='/home/kit/tmp/panel/category-groups-order', out=dir+'/build';
fs.mkdirSync(dir,{recursive:true});
const env={...process.env,VITE_SUPABASE_URL:'https://mock-backend.test',VITE_SUPABASE_ANON_KEY:'fixture',VITE_CATEGORY_API_BASE:'https://mock-categories.test',VITE_CATEGORY_API_ENDPOINT:''};
const built=spawnSync('npx',['vite','build','--mode','e2e','--outDir',out,'--emptyOutDir'],{cwd:root,env,encoding:'utf8'});
if(built.status!==0)throw new Error('Fixture build failed: '+built.stderr);
fs.mkdirSync(out+'/admin',{recursive:true});fs.copyFileSync(out+'/index.html',out+'/admin/index.html');fs.cpSync(out+'/assets',out+'/admin/assets',{recursive:true});
const port=45319+Math.floor(Math.random()*600);
const server=spawn('npx',['vite','preview','--outDir',out,'--port',String(port),'--strictPort'],{cwd:root,env,stdio:['ignore','pipe','pipe'],detached:true});
await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('preview timeout')),15000);server.stdout.on('data',d=>{if(d.toString().includes('Local:')){clearTimeout(timer);resolve();}});server.on('error',reject);server.on('exit',code=>reject(new Error('preview exited '+code)));});
const browser=await chromium.launch({executablePath:'/opt/hako/bin/google-chrome',args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',hasTouch:true,serviceWorkers:'block'});
const session={access_token:'fixture',refresh_token:'fixture',token_type:'bearer',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'u-1',email:'fixture@example.invalid',aud:'authenticated'}};
await ctx.addInitScript(s=>{localStorage.setItem('lang','ar');localStorage.setItem('theme','classic');localStorage.setItem('sb-mock-backend-auth-token',JSON.stringify(s));},session);
const dev={id:'00000000-0000-0000-0000-000000000001',device_code:'A1B2C3D4E5F6',model:'Fixture TV',customer:'تلفزيون تجريبي',active:true,app_type:'universe',created_at:'2026-01-01T00:00:00Z',playlists:[{count:2}]};
const dev2={...dev,id:'00000000-0000-0000-0000-000000000004',device_code:'B2C3D4E5F6A7',customer:'غرفة ثانية'};
let devices=[dev,dev2],deleteFailure=false;
const pl1='00000000-0000-0000-0000-000000000002',pl2='00000000-0000-0000-0000-000000000003',pg='00000000-0000-0000-0000-000000000099';
const playlists=[pl1,pl2].map((id,i)=>({id,device_id:dev.id,name:'اشتراك طويل جدا لعائلة رضوان غرفة المعيشة الرئيسية عالية الدقة نسخة '+(i+1),type:'xtream',server:'https://provider.invalid',username:'fixture',password:'fixture'}));
const groups=[{id:'9',name:'DE | Sport'},{id:'007',name:'AR | News'},{id:'8',name:'ART | Films'},{id:'11',name:'AL | One'},{id:'2',name:'AR | Sport'},{id:'4',name:'DE | News'},{id:'6',name:'Other'}];
const other=[{id:'007',name:'AR | Other scope'},{id:'8',name:'DE | Other scope'},{id:'9',name:'AL | Other scope'}];
const key=(p,m)=>JSON.stringify([p,m]), leafkey=(p,m,id)=>JSON.stringify([p,m,id]);
let groupsOverride=null;
let orders=new Map(),leaves=new Map(),writes=[],requests=[],blocked=[],saveMode='ok',failLeaf='',opaque=false,hold=null;
function snapshot(p){
 const hidden={live:[],vod:[],series:[]},versions={live:{},vod:{},series:{}},order={live:null,vod:null,series:null};
 for(const m of ['live','vod','series'])order[m]=orders.get(key(p,m))??null;
 for(const [k,v] of leaves){const [pp,m,id]=JSON.parse(k);if(pp===p){if(v.hidden)hidden[m].push(id);versions[m][id]=v.version;}}
 return {hidden_category_ids:hidden,category_versions:versions,category_order:order};
}
const ok=(route,body,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(body)});
await ctx.route('**/*',route=>{const u=new URL(route.request().url());if(u.hostname==='localhost'&&u.port===String(port)&&['GET','HEAD'].includes(route.request().method()))return route.continue();if(u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com')return route.fulfill({status:200,body:''});blocked.push(route.request().url());return route.abort();});
await ctx.route('https://mock-backend.test/**',async route=>{
 const req=route.request(),u=new URL(req.url());if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
 if(u.pathname.includes('/admins'))return ok(route,{user_id:'u-1'});
 if(u.pathname.endsWith('/devices')){const id=u.searchParams.get('id')?.replace(/^eq\./,'');return ok(route,id?devices.find(d=>d.id===id)??null:devices);}
 if(u.pathname.endsWith('/admin_delete_device')){const b=req.postDataJSON();writes.push({kind:'delete',...b});if(deleteFailure)return ok(route,{message:'fixture delete failure'},500);devices=devices.filter(d=>d.id!==b.p_device_id);return ok(route,{status:'deleted'});}
 if(u.pathname.endsWith('/playlists'))return ok(route,playlists);
 if(u.pathname.endsWith('/device_category_settings'))return ok(route,snapshot(pl1));
 if(u.pathname.endsWith('/admin_set_category_hidden')){
   const b=req.postDataJSON();writes.push({kind:'hidden',...b});
   if(b.p_category_id===failLeaf)return ok(route,{message:'fixture failure'},500);
   const k=leafkey(b.p_playlist_id,b.p_media_type,b.p_category_id),prev=leaves.get(k)||{hidden:false,version:0};
   if(b.p_expected_version!==prev.version)return ok(route,{status:'conflict',...prev});
   const n={hidden:b.p_hidden,version:prev.version+1};leaves.set(k,n);return ok(route,{status:'saved',...n});
 }
 if(u.pathname.endsWith('/admin_set_category_order')){
   const b=req.postDataJSON();writes.push({kind:'order',...b});
   if(hold){const h=hold;hold=null;h.started();await h.wait;}
   const k=key(b.p_playlist_id,b.p_media_type),prev=orders.get(k),ver=prev?.version??0;
   if(saveMode==='failure'){saveMode='ok';return ok(route,{message:'fixture failure'},500);}
   if(saveMode==='conflict'){saveMode='ok';const canonical={enabled:true,mode:'groups',prefixes:['DE'],ids:[],version:ver+3};orders.set(k,canonical);return ok(route,{status:'conflict',order:canonical});}
   if(saveMode==='provider_changed'){saveMode='ok';orders.delete(k);return ok(route,{status:'provider_changed',order:null});}
   if(ver!==b.p_expected_version)return ok(route,{status:'conflict',order:prev??null});
   const saved={...b.p_order,version:ver+3};orders.set(k,saved);return ok(route,{status:'saved',order:saved});
 }
 return ok(route,{});
});
await ctx.route('https://mock-categories.test/**',async route=>{
 const req=route.request();if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
 const b=req.postDataJSON();requests.push(b);assert.equal(b.device_id,dev.id);
 let data=b.playlist_id===pl1&&b.media_type==='live'?(groupsOverride??groups):other;
 if(opaque)data=data.map((x,i)=>i===1?{...x,id:'opaque007'}:x);
 return ok(route,{status:'ok',playlist_id:b.playlist_id,media_type:b.media_type,provider_generation:pg,...snapshot(b.playlist_id),categories:data});
});
const page=await ctx.newPage(),errors=[];page.setDefaultTimeout(3000);console.log('Browser started');page.on('pageerror',e=>errors.push(e.message));
const checks=[],failures=[];
async function scenario(name,fn){if(process.env.FILTER&&!name.includes(process.env.FILTER))return;console.log('RUN '+name);try{await fn();checks.push(name);console.log('PASS '+name);}catch(e){const msg=name+': '+e.message;failures.push(msg);console.error('FAIL '+msg);await page.screenshot({path:dir+'/failure-'+name.replace(/[^a-z0-9]+/gi,'-')+'.png'}).catch(()=>{});}}
let nonce=0;
async function open(){await page.goto('http://localhost:'+port+'/admin/?test='+ ++nonce+'#/d/'+dev.id);await page.locator('#device-advanced summary').waitFor();await page.locator('#device-advanced summary').click();await page.locator('#hide-categories').click();await page.locator('.category-row').first().waitFor({timeout:5000});}

async function fresh(){devices=[dev,dev2];deleteFailure=false;orders=new Map();leaves=new Map();writes=[];requests=[];saveMode='ok';failLeaf='';opaque=false;hold=null;await open();}
const names=()=>page.locator('.category-name').allTextContents();
const rows=()=>page.locator('.category-row').evaluateAll(els=>els.map(e=>e.dataset.id));
const group=p=>page.locator('.category-group[aria-label="'+p+'"]');
const top=p=>group(p).locator('.category-group-top');
const hide=p=>group(p).locator('.category-group-hide');
async function settled(){await page.waitForFunction(()=>!document.querySelector('.category-order-toggle')?.disabled,{timeout:5000});}
async function tickTop(p){await top(p).click();await settled();}
async function tab(m){await page.locator('[data-media='+m+']').click();await page.locator('.category-row').first().waitFor();}

const deviceCard=id=>page.locator('.dev-wrap').filter({has:page.locator('.swipe-del[data-delete-device="'+id+'"]')});
async function openDeviceList(extra=[]){devices=[dev,dev2,...extra];writes=[];deleteFailure=false;await page.goto('http://localhost:'+port+'/admin/?test='+ ++nonce+'#/devices');await deviceCard(dev.id).waitFor();}
async function touchDrag(locator,dx,dy){await locator.scrollIntoViewIfNeeded();const b=await locator.boundingBox();assert.ok(b);const x=b.x+b.width*.72,y=b.y+b.height*.5,cdp=await ctx.newCDPSession(page);await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y:y+dy*i/8,id:1}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();}
async function reveal(id=dev.id){const card=deviceCard(id);await touchDrag(card.locator('.swipe-front'),-130,0);await card.evaluate(e=>{if(!e.classList.contains('open'))throw Error('swipe did not open')});return card.locator('.swipe-del');}
const original=['9','007','8','11','2','4','6'];
try{
 await scenario('group detection singleton and AR ART boundaries',async()=>{await fresh();for(const p of ['AL','AR','ART','DE'])assert.equal(await group(p).count(),1,p);assert.equal(await group('AL').locator('.category-group-name small').textContent(),'1');assert.equal(await group('AR').locator('.category-group-name small').textContent(),'2');assert.equal(await group('ART').locator('.category-group-name small').textContent(),'1');assert.deepEqual(await rows(),original);});
 await scenario('pipe-delimited 4K 8K UK and AL AR DE groups detected',async()=>{groupsOverride=[...groups,{id:'21',name:'4K| Sport'},{id:'22',name:'8K| News'},{id:'23',name:'UK| PRIME'}];try{await fresh();for(const p of ['4K','8K','UK','AL','AR','DE'])assert.equal(await group(p).count(),1,p);}finally{groupsOverride=null;}});
 await scenario('mobile desktop RTL focus and overflow',async()=>{await fresh();assert.equal(await page.locator('.category-order-help').getAttribute('dir'),'auto');assert.equal(await page.locator('.category-order-help').evaluate(e=>getComputedStyle(e).direction),'rtl');await top('AR').focus();assert.equal(await top('AR').evaluate(e=>document.activeElement===e),true);await page.screenshot({path:dir+'/mobile-ar-390.png'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);assert.equal(await page.locator('.category-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth),true);await page.setViewportSize({width:1440,height:900});await page.screenshot({path:dir+'/desktop-ar-1440.png'});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.setViewportSize({width:390,height:844});});
 await scenario('group hide show leaf versions generation scopes',async()=>{await fresh();page.once('dialog',d=>d.accept());await hide('AR').click();await page.waitForFunction(()=>document.querySelector('.category-feedback')?.textContent.includes('تم حفظ'));let w=writes.filter(x=>x.kind==='hidden');assert.deepEqual(w.map(x=>x.p_category_id),['007','2']);assert.ok(w.every(x=>x.p_device_id===dev.id&&x.p_playlist_id===pl1&&x.p_media_type==='live'&&x.p_expected_version===0&&x.p_provider_generation===pg&&x.p_hidden));page.once('dialog',d=>d.accept());await group('AR').locator('.category-group-show').click();await page.waitForFunction(()=>document.querySelector('.category-feedback')?.textContent.includes('تم حفظ'));w=writes.filter(x=>x.kind==='hidden');assert.deepEqual(w.slice(2).map(x=>[x.p_category_id,x.p_expected_version,x.p_hidden]),[['007',1,false],['2',1,false]]);await tab('vod');assert.equal(await page.locator('.category-row.is-hidden').count(),0);await page.selectOption('#category-playlist',pl2);await page.locator('.category-row').first().waitFor();assert.equal(await page.locator('.category-row.is-hidden').count(),0);});
 await scenario('partial group failure visible preserves success',async()=>{await fresh();failLeaf='2';page.once('dialog',d=>d.accept());await hide('AR').click();await page.waitForFunction(()=>document.querySelector('.category-feedback')?.textContent.includes('ما انحفظ'));assert.equal(leaves.get(leafkey(pl1,'live','007')).hidden,true);assert.equal(leaves.has(leafkey(pl1,'live','2')),false);assert.match(await page.locator('.category-feedback').textContent(),/1/);});
 await scenario('one click AR then DE and order persisted reload',async()=>{await fresh();assert.equal(await page.locator('.category-order-toggle').isChecked(),false);await tickTop('AR');await tickTop('DE');assert.deepEqual(await rows(),['007','2','9','4','8','11','6']);const w=writes.filter(x=>x.kind==='order');assert.deepEqual(w.map(x=>x.p_order.prefixes),[['AR'],['AR','DE']]);assert.ok(w.every(x=>x.p_playlist_id===pl1&&x.p_media_type==='live'&&x.p_provider_generation===pg));assert.deepEqual(w.map(x=>x.p_expected_version),[0,3]);await open();assert.deepEqual(await rows(),['007','2','9','4','8','11','6']);});
 await scenario('selected prefix chips reorder remove and optional suggestion',async()=>{await fresh();assert.equal(await page.locator('.category-order-toggle').isChecked(),false);assert.deepEqual(await rows(),original);await tickTop('AR');await tickTop('DE');const selected=page.locator('.category-sel');assert.ok(await selected.count()>=2,'Missing selected prefix chips with reorder/remove controls');const move=selected.filter({hasText:'DE'}).getByRole('button',{name:/تقديم|move earlier/i});assert.equal(await move.count(),1);await move.click();await settled();assert.deepEqual(orders.get(key(pl1,'live')).prefixes,['DE','AR']);const remove=selected.filter({hasText:'AR'}).getByRole('button',{name:/إزالة|remove/i});await remove.click();await settled();assert.deepEqual(orders.get(key(pl1,'live')).prefixes,['DE']);const suggestion=page.getByRole('button',{name:/AR.*DE|عربي.*ألماني/i});assert.ok(await suggestion.count(),'Missing optional AR DE suggestion');await suggestion.click();await settled();assert.deepEqual(orders.get(key(pl1,'live')).prefixes,['AR','DE']);await page.screenshot({path:dir+'/mobile-ar-selected.png'});});
 await scenario('manual up down saves exact 007 reload and OFF',async()=>{await fresh();await page.locator('.category-order-toggle').check();await settled();const row=page.locator('.category-row[data-id="007"]');await row.locator('[data-dir="-1"]').click();await settled();assert.deepEqual(await rows(),['007','9','8','11','2','4','6']);let w=writes.filter(x=>x.kind==='order').at(-1);assert.deepEqual(w.p_order.ids,['007','9','8','11','2','4','6']);await open();assert.deepEqual(await rows(),['007','9','8','11','2','4','6']);await page.locator('.category-row[data-id="007"] [data-dir="1"]').click();await settled();assert.deepEqual(await rows(),original);await page.locator('.category-order-toggle').uncheck();await settled();assert.deepEqual(await rows(),original);assert.equal(orders.get(key(pl1,'live')).mode,'server');});
 await scenario('malformed opaque007 rejected fail closed',async()=>{await fresh();opaque=true;await page.locator('.category-close').click();await page.locator('#hide-categories').click();await page.locator('.category-retry').waitFor({timeout:3000});assert.equal(await page.locator('.category-row').count(),0);assert.equal(writes.length,0);});

 await scenario('save failure rollback truthful',async()=>{await fresh();saveMode='failure';await top('AR').click();await settled();assert.deepEqual(await rows(),original);assert.equal(await page.locator('.category-order-toggle').isChecked(),false);assert.match(await page.locator('.category-feedback').textContent(),/ما تم الحفظ/);});
 await scenario('conflict adopts canonical on reload',async()=>{await fresh();saveMode='conflict';await top('AR').click();await page.waitForFunction(()=>document.querySelector('.category-group-top[aria-label="مختارة، رقم 1 DE"]'));assert.deepEqual(await rows(),['9','4','007','8','11','2','6']);assert.equal(orders.get(key(pl1,'live')).version,3);});
 await scenario('provider changed reload',async()=>{await fresh();saveMode='provider_changed';await top('AR').click();await page.waitForFunction(()=>document.querySelector('.category-row')&&!document.querySelector('.category-order-toggle').checked);assert.ok(requests.length>=2);assert.deepEqual(await rows(),original);});
 await scenario('media playlist scopes and switch during save',async()=>{await fresh();let started;const began=new Promise(r=>started=r);let release;const wait=new Promise(r=>release=r);hold={started,wait};await top('AR').click();await began;await tab('vod');assert.equal(await page.locator('.category-order-toggle').isChecked(),false);await page.selectOption('#category-playlist',pl2);await page.locator('.category-row').first().waitFor();assert.equal(await page.locator('.category-order-toggle').isChecked(),false);release();await page.waitForTimeout(200);assert.equal(await page.locator('.category-order-toggle').isChecked(),false);assert.equal(orders.get(key(pl1,'live')).prefixes[0],'AR');await page.selectOption('#category-playlist',pl1);await tab('series');assert.equal(await page.locator('.category-order-toggle').isChecked(),false);await tab('live');assert.deepEqual(await rows(),['007','2','9','8','11','4','6']);});


 await scenario('mobile categories visibly usable off selected and manual',async()=>{
   await page.setViewportSize({width:390,height:844});await fresh();
   const geometry=async(label)=>{
     const g=await page.evaluate(()=>{const p=document.querySelector('.category-panel'),d=document.querySelector('.category-dialog'),r=document.querySelector('.category-row'),c=document.querySelector('.category-order-toggle');p.scrollTop=0;const a=p.getBoundingClientRect(),b=d.getBoundingClientRect(),x=r.getBoundingClientRect(),q=c.getBoundingClientRect();return {height:a.height,bottom:a.bottom,dialogBottom:b.bottom,visibleRow:Math.max(0,Math.min(x.bottom,a.bottom,b.bottom)-Math.max(x.top,a.top,b.top)),checkboxWidth:q.width,checkboxHeight:q.height};});
     assert.ok(g.height>=100,label+' panel height '+g.height);assert.ok(g.bottom<=g.dialogBottom+1,label+' panel outside dialog '+JSON.stringify(g));assert.ok(g.visibleRow>=40,label+' row not visible '+JSON.stringify(g));assert.ok(g.checkboxWidth<=28&&g.checkboxHeight<=28,label+' oversized checkbox '+JSON.stringify(g));await page.screenshot({path:dir+'/mobile-rows-'+label+'.png'});
   };
   await geometry('off');await tickTop('AR');await tickTop('DE');await geometry('selected');
   await page.locator('.category-row[data-id="007"] [data-dir="1"]').click();await settled();await geometry('manual');
 });
 await scenario('mobile 390x844 category rows reachable with AR DE chosen',async()=>{await fresh();await page.setViewportSize({width:390,height:844});await page.locator('.category-order-toggle').check();await tickTop('AR');await tickTop('DE');
  const m=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),d=r('.category-dialog'),pn=r('.category-panel'),o=r('.category-order'),cb=r('.category-order-toggle');return {dBottom:d.bottom,pBottom:pn.bottom,pH:pn.height,pTop:pn.top,oH:o.height,vh:innerHeight,cbW:cb.width,cbH:cb.height,row:!!document.querySelector('.category-row')}});
  assert.ok(m.pBottom<=m.dBottom+1,JSON.stringify(m));assert.ok(m.pH>=100,JSON.stringify(m));assert.ok(m.oH<=0.25*m.vh+1,JSON.stringify(m));assert.ok(m.cbW<=24&&m.cbH<=24,JSON.stringify(m));assert.ok(m.oH>=120,JSON.stringify(m));assert.ok(await page.evaluate(()=>{const g=document.querySelector('.category-groups').getBoundingClientRect(),o=document.querySelector('.category-order').getBoundingClientRect();return g.height>=40&&g.top>=o.top-1}));assert.ok(m.row);
  await page.locator('.category-row').first().scrollIntoViewIfNeeded();assert.equal(await page.locator('.category-row').first().isVisible(),true);
  await page.screenshot({path:dir+'/mobile-category-ardeb.png'});});


 await scenario('large provider long name mobile group controls and rows reachable',async()=>{
   const priorCustomer=dev.customer,priorName=playlists[0].name;
   try{
     dev.customer='تلفزيون مزود أسماء عربية طويلة للغاية '.repeat(5);playlists[0].name='اشتراك طويل لمزود يحتوي على اسم طويل جداً '.repeat(6);
     groupsOverride=Array.from({length:90},(_,i)=>({id:String(10000+i),name:'G'+i+' | Long Provider Category '+i}));
     await page.setViewportSize({width:390,height:844});await fresh();
     const order=page.locator('.category-order'),checkbox=page.locator('.category-order-toggle');await checkbox.scrollIntoViewIfNeeded();
     const metrics=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect(),o=r('.category-order'),c=r('.category-order-toggle'),p=r('.category-panel'),d=r('.category-dialog');return {oh:o.height,ot:o.top,ob:o.bottom,ct:c.top,cb:c.bottom,ph:p.height,dt:d.top,db:d.bottom,view:innerHeight};});
     assert.ok(metrics.oh>=120,JSON.stringify(metrics));assert.ok(metrics.ph>=100,JSON.stringify(metrics));assert.ok(metrics.ct>=metrics.ot-1&&metrics.cb<=metrics.ob+1,JSON.stringify(metrics));assert.ok(metrics.ct>=metrics.dt-1&&metrics.cb<=metrics.db+1&&metrics.ct>=0&&metrics.cb<=metrics.view,JSON.stringify(metrics));
     await page.locator('.category-group-more').scrollIntoViewIfNeeded();await page.locator('.category-group-more').click();assert.equal(await group('G89').count(),1);await top('G89').scrollIntoViewIfNeeded();await top('G89').click();await settled();assert.deepEqual(orders.get(key(pl1,'live')).prefixes,['G89']);await page.screenshot({path:dir+'/mobile-many-groups.png'});
     const row=page.locator('.category-row').first();await row.scrollIntoViewIfNeeded();assert.equal(await row.isVisible(),true);const rect=await row.boundingBox();assert.ok(rect.y>=0&&rect.y+Math.min(rect.height,40)<=844,JSON.stringify(rect));await page.screenshot({path:dir+'/mobile-many-rows.png'});
   }finally{dev.customer=priorCustomer;playlists[0].name=priorName;groupsOverride=null;}
 });
 await scenario('swipe left reveals delete then cancel without writes or navigation',async()=>{
   await openDeviceList();const card=deviceCard(dev.id),button=card.locator('.swipe-del');
   assert.equal(await card.evaluate(e=>e.classList.contains('open')),false);assert.equal(await button.isVisible(),false);assert.equal(await deviceCard(dev2.id).locator('.swipe-del').isVisible(),false);assert.equal(await button.getAttribute('tabindex'),'-1');assert.equal(await button.evaluate(e=>e.closest('a')),null);
   await reveal();assert.equal(await button.isVisible(),true);assert.equal(await deviceCard(dev2.id).locator('.swipe-del').isVisible(),false);assert.equal(new URL(page.url()).hash,'#/devices');assert.equal(await button.textContent(),'حذف');assert.match(await button.getAttribute('aria-label'),new RegExp(dev.device_code));assert.equal(await button.getAttribute('tabindex'),null);
   await page.screenshot({path:dir+'/mobile-swipe-revealed.png'});await button.click();await page.locator('#del-form').waitFor();assert.equal(await page.locator('.del-name').textContent(),dev.customer);assert.equal(await page.locator('.del-code').textContent(),dev.device_code);
   assert.equal(await page.locator('.scrim input').count(),0);assert.equal(await page.locator('#del-form button.danger').isEnabled(),true);
   await page.locator('#del-form [data-close]').click();await page.locator('#del-form').waitFor({state:'detached'});assert.deepEqual(writes.filter(x=>x.kind==='delete'),[]);assert.equal(new URL(page.url()).hash,'#/devices');
 });
 await scenario('swipe delete failure and confirmed exact target',async()=>{
   await openDeviceList();deleteFailure=true;let button=await reveal();await button.click();assert.equal(await page.locator('.scrim input').count(),0);assert.equal(await page.locator('#del-form button.danger').isEnabled(),true);await page.locator('#del-form button.danger').click();
   await page.waitForFunction(()=>document.querySelector('#toast')?.textContent.length>0);await page.locator('#del-form').waitFor({state:'detached'});assert.deepEqual(writes.filter(x=>x.kind==='delete'),[{kind:'delete',p_device_id:dev.id}]);assert.equal(devices.length,2);assert.equal(new URL(page.url()).hash,'#/devices');
   deleteFailure=false;button=await reveal();await button.click();assert.equal(await page.locator('.scrim input').count(),0);assert.equal(await page.locator('#del-form button.danger').isEnabled(),true);await page.locator('#del-form button.danger').click();await deviceCard(dev.id).waitFor({state:'detached'});
   assert.deepEqual(writes.filter(x=>x.kind==='delete'),[{kind:'delete',p_device_id:dev.id},{kind:'delete',p_device_id:dev.id}]);assert.deepEqual(devices.map(d=>d.id),[dev2.id]);assert.equal(await deviceCard(dev2.id).count(),1);
 });
 await scenario('touch vertical scroll works and tap navigates normally',async()=>{
   const extra=Array.from({length:20},(_,i)=>({...dev,id:'fixture-'+i,device_code:'FIXTURE'+i}));await openDeviceList(extra);const card=deviceCard(dev.id);
   await card.scrollIntoViewIfNeeded();const before=await page.evaluate(()=>scrollY);await touchDrag(card.locator('.swipe-front'),0,-150);
   await page.waitForFunction(y=>scrollY>y,before,{timeout:3000});assert.equal(await card.evaluate(e=>e.classList.contains('open')),false);assert.equal(new URL(page.url()).hash,'#/devices');assert.deepEqual(writes.filter(x=>x.kind==='delete'),[]);
   await openDeviceList();const front=deviceCard(dev.id).locator('.swipe-front');await front.scrollIntoViewIfNeeded();const b=await front.boundingBox();await page.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.5);await page.waitForFunction(id=>location.hash==='#/d/'+id,dev.id);assert.deepEqual(writes.filter(x=>x.kind==='delete'),[]);
 });
 await scenario('device editor delete fallback is keyboard accessible',async()=>{
   await openDeviceList();await page.goto('http://localhost:'+port+'/admin/?test='+ ++nonce+'#/d/'+dev.id);await page.locator('#device-advanced summary').click();await page.locator('[data-sec=info]').click();const fallback=page.locator('#del');await fallback.waitFor();await fallback.focus();assert.equal(await fallback.evaluate(e=>document.activeElement===e),true);await page.keyboard.press('Enter');await page.locator('#del-form').waitFor();assert.equal(await page.locator('.del-code').textContent(),dev.device_code);await page.locator('#del-form [data-close]').click();await page.locator('#del-form').waitFor({state:'detached'});assert.deepEqual(writes.filter(x=>x.kind==='delete'),[]);
 });
 await scenario('no external requests and page errors',async()=>{assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);});
}finally{await browser.close();try{process.kill(-server.pid)}catch{}}
console.log(JSON.stringify({passed:checks,failures,screenshots:[dir+'/mobile-ar-390.png',dir+'/desktop-ar-1440.png'],mockOnly:true},null,2));
if(failures.length)process.exitCode=1;
