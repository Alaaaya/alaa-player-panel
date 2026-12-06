
import { validatePlaylist } from './playlist.js';
export function mountEasyServer({root,sb,d,playlists,esc,t,toast,openAdvanced}) {
 const pl=playlists[0]; let current=pl;
 root.innerHTML=`<form id="easy-server" class="card" novalidate><div class="row between"><h2>السيرفر</h2><button type="button" class="btn ghost sm" id="saved-servers">اختيار سيرفر موجود</button></div><div id="saved-options"></div><p class="muted sm">الصق البيانات واحفظ. الجهاز بيتفعّل تلقائياً.</p><div class="seg"><label><input type="radio" name="type" value="xtream" ${!pl||pl.type==='xtream'?'checked':''}><span>Xtream</span></label><label><input type="radio" name="type" value="m3u" ${pl?.type==='m3u'?'checked':''}><span>M3U</span></label></div><div class="t-xtream"><label>رابط السيرفر أو رابط الاشتراك الكامل<input name="server" dir="ltr" value="${esc(pl?.server)}" placeholder="https://server.com:8080" autocomplete="off" autocapitalize="off" spellcheck="false"></label><div class="grid2"><label>اسم المستخدم<input name="username" dir="ltr" value="${esc(pl?.username)}" autocomplete="off" autocapitalize="off" spellcheck="false"></label><label>كلمة المرور<span class="pwrow"><input name="password" type="password" dir="ltr" value="${esc(pl?.password)}" autocomplete="new-password"><button type="button" class="btn ghost sm" id="easy-show">إظهار</button></span></label></div></div><div class="t-m3u"><label>رابط M3U<input name="url" dir="ltr" value="${esc(pl?.url)}" placeholder="https://server.com/list.m3u" autocapitalize="off" spellcheck="false"></label></div><button class="btn primary wide" type="submit">حفظ السيرفر وتفعيل الجهاز</button><p id="easy-result" role="status" aria-live="polite"></p><p class="muted sm">القوائم الإضافية بتبقى محفوظة. لإضافة قائمة أو تعديل الفئات افتح «متقدم».</p></form>`;
 const form=root.querySelector('form'), result=root.querySelector('#easy-result');
 const sync=()=>form.dataset.type=form.elements.type.value;
 form.querySelectorAll('[name=type]').forEach(r=>r.onchange=sync);sync();
 root.querySelector('#easy-show').onclick=e=>{const i=form.elements.password;i.type=i.type==='password'?'text':'password';e.currentTarget.textContent=i.type==='password'?'إظهار':'إخفاء';};
 // Full Xtream URLs may carry credentials. Parse locally, never log or persist them.
 form.elements.server.addEventListener('input',()=>{
   try {const u=new URL(form.elements.server.value.trim());if(!['http:','https:'].includes(u.protocol)||!u.searchParams.has('username')||!u.searchParams.has('password'))return;
   form.elements.username.value=u.searchParams.get('username');form.elements.password.value=u.searchParams.get('password');
   form.elements.server.value=u.origin+u.pathname.replace(/\/(get|player_api|xmltv)\.php$/,'').replace(/\/$/,'');result.textContent='تم تعبئة بيانات الدخول من الرابط.';}catch{}
 });
 root.querySelector('#saved-servers').onclick=async e=>{
   const b=e.currentTarget;b.disabled=true;
   try {
     const {data,error}=await sb.from('playlists').select('id,name,type,server,url,username,password,epg_url').order('created_at',{ascending:false});
     if(error)throw error;
     const options=root.querySelector('#saved-options');options.replaceChildren();
     const label=document.createElement('label');label.textContent='اختار اشتراكاً موجوداً';
     const select=document.createElement('select');select.innerHTML='<option value="">اختر السيرفر</option>';
     const rows=data||[]; rows.forEach((p,i)=>{const o=document.createElement('option');o.value=String(i);let host='';try{host=new URL(p.server||p.url).host;}catch{}o.textContent=[p.name,host].filter(Boolean).join(' · ');select.append(o);});
     label.append(select);options.append(label);
     if(!rows.length)result.textContent='ما في سيرفرات محفوظة بعد.';
     select.onchange=()=>{if(select.value==='')return;const p=rows[Number(select.value)];form.elements.type.value=p.type;['server','url','username','password'].forEach(k=>form.elements[k].value=p[k]||'');sync();result.textContent='تمت تعبئة البيانات. اضغط حفظ لتطبيقها على هالجهاز.';};
   }catch{result.textContent='ما قدرنا نحمّل السيرفرات. جرّب مرة ثانية.';}
   finally{b.disabled=false;}
 };
 form.onsubmit=async e=>{
   e.preventDefault();if(form.dataset.busy)return;
   const v=validatePlaylist({...Object.fromEntries(new FormData(form)),name:current?.name||'Subscription',epg_url:current?.epg_url||''},d.id);
   form.querySelectorAll('[aria-invalid]').forEach(i=>i.removeAttribute('aria-invalid'));result.className='';
   if(v.error){result.textContent=t(v.error);result.className='err';form.elements[v.field]?.setAttribute('aria-invalid','true');form.elements[v.field]?.focus();return;}
   const b=form.querySelector('[type=submit]');form.dataset.busy='1';b.disabled=true;b.textContent='عم نحفظ…';
   try {
     const {data,error}=await sb.rpc('admin_save_subscription',{p_device_id:d.id,p_playlist_id:current?.id||null,p_playlist:v.row});
     if(error||data?.status!=='saved'||!data.playlist_id)throw Error();
     current={...current,...v.row,id:data.playlist_id};result.textContent='تم الحفظ والتفعيل. افتح التطبيق للمشاهدة.';toast(t('saved'));
     const act=document.querySelector('#easy-activate');if(act){act.textContent='الجهاز مفعّل';act.disabled=true;}
     root.dispatchEvent(new CustomEvent('subscription-saved',{detail:current}));
   }catch{result.textContent='ما تم الحفظ. بياناتك بعدها هون، جرّب مرة ثانية.';result.className='err';}
   finally{delete form.dataset.busy;b.disabled=false;b.textContent='حفظ السيرفر وتفعيل الجهاز';}
 };
}
