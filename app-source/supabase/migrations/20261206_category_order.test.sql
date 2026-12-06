-- Run as database owner. All synthetic fixtures and budget writes are rolled back.
begin;
do $$
declare d uuid=gen_random_uuid(); d2 uuid=gen_random_uuid(); p uuid=gen_random_uuid(); g uuid;
 admin_id uuid; r jsonb; s jsonb; old_revision text; token text=repeat('b',64);
 payload jsonb='{"enabled":true,"mode":"groups","prefixes":[" ar ","عربي","TÜRKÇE","de"],"ids":[]}';
 bad jsonb; failure boolean;
begin
 select user_id into admin_id from public.admins limit 1;
 if admin_id is null then raise exception 'admin test prerequisite missing'; end if;
 insert into public.devices(id,device_code,active) values(d,upper('TEST_ORDER_'||d::text),true),(d2,upper('TEST_ORDER_'||d2::text),true);
 insert into public.playlists(id,device_id,type,server) values(p,d,'xtream','https://synthetic.invalid');
 select category_provider_generation into g from public.playlists where id=p;
 insert into device_private.tokens(device_id,token_hash) values(d,sha256(convert_to(token,'UTF8')));
 -- Real role ACL, not merely a boolean simulation.
 execute 'set local role anon';
 failure:=false;
 begin perform public.admin_set_category_order(d,p,'live',payload,0,g); exception when insufficient_privilege then failure:=true; end;
 if not failure then raise exception 'anon could save'; end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 execute 'set local role authenticated';
 failure:=false;
 begin perform public.admin_set_category_order(d,p,'live',payload,0,g); exception when insufficient_privilege then failure:=true; end;
 if not failure then raise exception 'nonadmin could save'; end if;
 failure:=false;
 begin perform public.admin_get_category_snapshot(d,p); exception when insufficient_privilege then failure:=true; end;
 if not failure then raise exception 'nonadmin could snapshot'; end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 execute 'set local role authenticated';
 failure:=false;
 begin update public.device_category_settings set category_order='{}' where device_id=d; exception when insufficient_privilege then failure:=true; end;
 if not failure then raise exception 'direct write permitted'; end if;
 r:=public.admin_get_category_snapshot(d,p);
 if r->'category_order'<>'null'::jsonb then raise exception 'default not null'; end if;
 r:=public.admin_set_category_hidden(d,p,'live','7',true,0,g);
 if r->>'status'<>'saved' then raise exception 'hide failed'; end if;
 r:=public.get_device_config_v2(upper('TEST_ORDER_'||d::text),token);
 if r->>'status'<>'active' or r#>>'{playlists,0,category_settings_version}'<>'1' then raise exception 'active config failed'; end if;
 old_revision:=r#>>'{playlists,0,category_config_revision}';
 r:=public.admin_set_category_order(d,p,'live',payload,0,g);
 if r->>'status'<>'saved' or r#>>'{order,version}'<>'1' or r#>>'{order,prefixes,0}'<>'AR' or r#>>'{order,prefixes,2}'<>'TÜRKÇE' then raise exception 'save/normalization failed'; end if;
 s:=r->'order';
 r:=public.admin_set_category_order(d,p,'live',payload,0,g);
 if r->>'status'<>'conflict' or r->'order'<>s then raise exception 'CAS failed'; end if;
 r:=public.admin_set_category_order(d2,p,'live',payload,0,g);
 if r->>'status'<>'not_found' then raise exception 'cross device failed'; end if;
 r:=public.admin_set_category_order(d,p,'live',payload,1,gen_random_uuid());
 if r->>'status'<>'provider_changed' then raise exception 'generation failed'; end if;
 for bad in select value from jsonb_array_elements('[
 null,true,1,"scalar",[],{},
 {"enabled":false,"mode":"groups","prefixes":[],"ids":[]},
 {"enabled":true,"mode":"server","prefixes":[],"ids":[]},
 {"enabled":true,"mode":"groups","prefixes":[],"ids":["1"]},
 {"enabled":true,"mode":"manual","prefixes":["AR"],"ids":[]},{"enabled":null,"mode":"groups","prefixes":[],"ids":[]},
 {"enabled":true,"mode":"bad","prefixes":[],"ids":[]},
 {"enabled":true,"mode":"manual","prefixes":[],"ids":[1]},
 {"enabled":true,"mode":"groups","prefixes":["ar","AR"],"ids":[]},
 {"enabled":true,"mode":"groups","prefixes":["AR|"],"ids":[]},
 {"enabled":true,"mode":"manual","prefixes":[],"ids":["1","1"]},
 {"enabled":true,"mode":"manual","prefixes":[],"ids":["x"]},
 {"enabled":true,"mode":"manual","prefixes":{},"ids":[]}
 ]') loop
 r:=public.admin_set_category_order(d,p,'live',bad,1,g);
 if r->>'status'<>'invalid' then raise exception 'malformed accepted %',bad; end if;
 end loop;
 -- Hard bounds are checked without truncating any submitted order.
 select jsonb_build_object('enabled',true,'mode','manual','prefixes','[]'::jsonb,'ids',jsonb_agg(i::text)) into bad from generate_series(1,10001) i;
 r:=public.admin_set_category_order(d,p,'live',bad,1,g);
 if r->>'status'<>'invalid' then raise exception 'ID bound failed'; end if;
 select jsonb_build_object('enabled',true,'mode','groups','ids','[]'::jsonb,'prefixes',jsonb_agg('P'||i)) into bad from generate_series(1,129) i;
 r:=public.admin_set_category_order(d,p,'live',bad,1,g);
 if r->>'status'<>'invalid' then raise exception 'prefix bound failed'; end if;
 bad:=jsonb_build_object('enabled',true,'mode','manual','prefixes','[]'::jsonb,'ids',jsonb_build_array(repeat('1',65)));
 r:=public.admin_set_category_order(d,p,'live',bad,1,g);
 if r->>'status'<>'invalid' then raise exception 'ID length failed'; end if;
 r:=public.admin_set_category_order(d,p,'vod','{"enabled":true,"mode":"manual","prefixes":[],"ids":["001","1"]}',0,g);
 if r#>>'{order,ids,0}'<>'001' then raise exception 'leading zeros lost'; end if;
 if r->>'status'<>'saved' then raise exception 'media isolation failed'; end if;
 r:=public.admin_get_category_snapshot(d,p);
 if r#>'{category_order,live}'<>s or r#>'{hidden_category_ids,live}'<>'["7"]'::jsonb or r#>'{category_order,series}' is not null then raise exception 'hidden/media snapshot corrupted'; end if;
 r:=public.get_device_config_v2(upper('TEST_ORDER_'||d::text),token);
 if r#>'{playlists,0,category_order,live}'<>s or r#>>'{playlists,0,category_config_revision}'=old_revision or r#>'{playlists,0,hidden_category_ids,live}'<>'["7"]'::jsonb then raise exception 'active export failed'; end if;
 r:=public.get_device_config_v2(upper('TEST_ORDER_'||d::text),'invalid');
 if r->>'status'<>'unauthorized' or r ? 'playlists' or r ? 'category_order' then raise exception 'unauthorized leakage'; end if;
 execute 'reset role';
 update public.playlists set server='https://changed.synthetic.invalid' where id=p;
 perform set_config('request.jwt.claim.sub',admin_id::text,true);
 execute 'set local role authenticated';
 r:=public.admin_get_category_snapshot(d,p);
 if r->'category_order'<>'null'::jsonb or r->>'provider_generation'=g::text then raise exception 'provider reset failed'; end if;
 execute 'reset role';
end $$;
select 'PASS roles, CAS, generation, malformed, Unicode, IDs, hidden, active/denied config, media/device isolation; fixtures rolled back' result;
rollback;
