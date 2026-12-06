-- Additive migration. Private consistent backup verified before deployment.
begin;
alter table public.device_category_settings add column category_order jsonb default null;
create function public.admin_set_category_order(p_device_id uuid,p_playlist_id uuid,p_media_type text,p_order jsonb,p_expected_version bigint,p_provider_generation uuid)
returns jsonb language plpgsql security definer set search_path=pg_catalog,public as $$
declare generation uuid; settings public.device_category_settings; current_order jsonb; v bigint;
 item jsonb; value text; prefixes jsonb='[]'; ids jsonb='[]'; normalized jsonb; saved jsonb;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501'; end if;
 if p_media_type is null or p_media_type not in ('live','vod','series') or p_expected_version is null or p_expected_version<0
 or p_order is null or jsonb_typeof(p_order)<>'object' or octet_length(p_order::text)>1048576 then return jsonb_build_object('status','invalid'); end if;
 if (select count(*) from jsonb_object_keys(p_order))<>4 or not (p_order ?& array['enabled','mode','prefixes','ids'])
 or jsonb_typeof(p_order->'enabled')<>'boolean' or jsonb_typeof(p_order->'mode')<>'string'
 or p_order->>'mode' not in ('server','groups','manual') or jsonb_typeof(p_order->'prefixes')<>'array' or jsonb_typeof(p_order->'ids')<>'array'
 then return jsonb_build_object('status','invalid'); end if;
 -- A single mode is authoritative, never silently combine dormant payloads.
 if ((p_order->>'enabled')::boolean=false and (p_order->>'mode'<>'server' or p_order->'prefixes'<>'[]'::jsonb or p_order->'ids'<>'[]'::jsonb))
 or ((p_order->>'enabled')::boolean=true and p_order->>'mode'='server')
 or (p_order->>'mode'='groups' and p_order->'ids'<>'[]'::jsonb)
 or (p_order->>'mode'='manual' and p_order->'prefixes'<>'[]'::jsonb)
 then return jsonb_build_object('status','invalid'); end if;
 if jsonb_array_length(p_order->'prefixes')>128 or jsonb_array_length(p_order->'ids')>10000 then return jsonb_build_object('status','invalid'); end if;
 for item in select * from jsonb_array_elements(p_order->'prefixes') loop
  if jsonb_typeof(item)<>'string' then return jsonb_build_object('status','invalid'); end if;
  value:=upper(normalize(btrim(item #>> '{}'),NFKC));
  if length(value)<1 or length(value)>32 or value !~ '^[[:alnum:]]+$' or prefixes ? value then return jsonb_build_object('status','invalid'); end if;
  prefixes:=prefixes||jsonb_build_array(value);
 end loop;
 for item in select * from jsonb_array_elements(p_order->'ids') loop
  if jsonb_typeof(item)<>'string' then return jsonb_build_object('status','invalid'); end if;
  value:=item #>> '{}';
  if value !~ '^[0-9]{1,64}$' or ids ? value then return jsonb_build_object('status','invalid'); end if;
  ids:=ids||jsonb_build_array(value);
 end loop;
 normalized:=jsonb_build_object('enabled',p_order->'enabled','mode',p_order->'mode','prefixes',prefixes,'ids',ids);
 perform 1 from public.devices where id=p_device_id for update;
 if not found then return jsonb_build_object('status','not_found'); end if;
 select category_provider_generation into generation from public.playlists where id=p_playlist_id and device_id=p_device_id and type='xtream' for update;
 if not found then return jsonb_build_object('status','not_found'); end if;
 if p_provider_generation is null or generation<>p_provider_generation then return jsonb_build_object('status','provider_changed'); end if;
 insert into public.device_category_settings(device_id,playlist_id) values(p_device_id,p_playlist_id) on conflict do nothing;
 select * into settings from public.device_category_settings where device_id=p_device_id and playlist_id=p_playlist_id for update;
 current_order:=settings.category_order->p_media_type;
 v:=coalesce((current_order->>'version')::bigint,0);
 if v<>p_expected_version then return jsonb_build_object('status','conflict','order',current_order); end if;
 if v=9223372036854775807 then return jsonb_build_object('status','limit_reached'); end if;
 saved:=normalized||jsonb_build_object('version',v+1);
 update public.device_category_settings set category_order=jsonb_set(coalesce(category_order,'{}'),array[p_media_type],saved) where device_id=p_device_id and playlist_id=p_playlist_id;
 return jsonb_build_object('status','saved','order',saved);
end $$;
revoke all on function public.admin_set_category_order(uuid,uuid,text,jsonb,bigint,uuid) from public,anon,authenticated;
grant execute on function public.admin_set_category_order(uuid,uuid,text,jsonb,bigint,uuid) to authenticated;
CREATE OR REPLACE FUNCTION public.admin_get_category_snapshot(p_device_id uuid, p_playlist_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare snapshot jsonb;
begin
 if not public.is_admin() then raise exception 'forbidden' using errcode='42501'; end if;
 select jsonb_build_object('category_order',s.category_order,'provider_generation',p.category_provider_generation,'hidden_category_ids',coalesce(s.hidden_category_ids,'{"live":[],"vod":[],"series":[]}'::jsonb),'category_versions',coalesce(s.category_versions,'{"live":{},"vod":{},"series":{}}'::jsonb)) into snapshot
 from public.playlists p left join public.device_category_settings s on s.playlist_id=p.id and s.device_id=p.device_id
 where p.id=p_playlist_id and p.device_id=p_device_id and p.type='xtream';
 return snapshot;
end $function$
;
CREATE OR REPLACE FUNCTION public.get_device_config_v2(p_device_code text, p_device_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'device_private'
AS $function$
declare result jsonb; lists jsonb;
begin
 result := device_private.get_device_config_v2_base(p_device_code,p_device_token);
 if result->>'status' IS DISTINCT FROM 'active' then return result; end if;
 select coalesce(jsonb_agg(p || jsonb_build_object('category_order',s.category_order,'category_settings_version',1,'category_provider_generation',(select category_provider_generation from public.playlists where id=(p->>'id')::uuid),'category_config_revision','hc1_' || encode(sha256(convert_to(jsonb_build_object('category_order',s.category_order,'playlist_id',p->>'id','provider_generation',(select category_provider_generation from public.playlists where id=(p->>'id')::uuid),'hidden_category_ids',coalesce(s.hidden_category_ids,'{"live":[],"vod":[],"series":[]}'::jsonb))::text,'UTF8')),'hex'),'hidden_category_ids',coalesce(s.hidden_category_ids,'{"live":[],"vod":[],"series":[]}'::jsonb)) order by n),'[]'::jsonb) into lists
 from jsonb_array_elements(result->'playlists') with ordinality a(p,n)
 left join public.device_category_settings s on s.playlist_id=(p->>'id')::uuid
 and s.device_id=(select id from public.devices where device_code=result->>'device_code');
 return jsonb_set(result,'{playlists}',lists);
end $function$
;
-- Existing snapshot/config ACLs are preserved by CREATE OR REPLACE.
notify pgrst,'reload schema';
commit;
