begin;
set local lock_timeout = '5s';

create or replace function public.sabinagisa_progressive_commission(
  p_order_total numeric,
  p_order_time timestamptz
)
returns table (base_pool integer, final_pool integer, is_peak boolean)
language sql stable strict
set search_path = ''
as $pool$
  with amount as (
    select least(
      6000::numeric,
      case
        when p_order_total <= 1600 then greatest(p_order_total, 0) * 3 / 8
        when p_order_total <= 2400 then 600 + (p_order_total - 1600) / 2
        else p_order_total * 5 / 12
      end
    ) as base_yen,
    (p_order_time at time zone 'Asia/Bangkok')::time as local_time
  ), priced as (
    select base_yen, local_time >= time '18:00' or local_time < time '06:00' as peak
    from amount
  )
  select round(base_yen)::integer,
         round(base_yen * case when peak then 1.25 else 1 end)::integer,
         peak
  from priced;
$pool$;
revoke all on function public.sabinagisa_progressive_commission(numeric,timestamptz)
from public, anon, authenticated;

do $release$
declare
  effective_at constant timestamptz := statement_timestamp();
  pool_version constant text := 'sabinagisa-progressive-v2';
  calculation_sql text := pg_get_functiondef('public.calculate_bill_commission_pool(uuid,boolean)'::regprocedure);
  preview_sql text := pg_get_functiondef('public.preview_my_bill_commission(uuid,integer)'::regprocedure);
  reversal_sql text := pg_get_functiondef('public.reverse_bill_commission_distributions()'::regprocedure);
  checkout_sql text := pg_get_functiondef('public.create_bill_with_items_atomic(uuid,jsonb,jsonb,uuid)'::regprocedure);
  version_pattern constant text := $match$v_version[[:space:]]+constant[[:space:]]+text[[:space:]]*:=[[:space:]]*'pool-v1';$match$;
  once_pattern constant text := $match$if not p_force and b\.commission_calculation_version = v_version$match$;
  calculation_pattern constant text := $match$v_final[[:space:]]*:=[[:space:]]*case when v_peak then \(v_base[[:space:]]*\*[[:space:]]*5\)[[:space:]]*/[[:space:]]*4 else v_base end;$match$;
  preview_pattern constant text := $match$v_pool[[:space:]]*:=[[:space:]]*case when v_is_peak then \(v_base[[:space:]]*\*[[:space:]]*5\)[[:space:]]*/[[:space:]]*4 else v_base end;$match$;
  reversal_pattern constant text := $match$commission_calculation_version[[:space:]]*=[[:space:]]*'pool-v1'$match$;
begin
  if strpos(calculation_sql, pool_version) > 0
     and strpos(preview_sql, 'sabinagisa_progressive_commission') > 0
     and strpos(reversal_sql, pool_version) > 0 then
    raise notice 'SABINAGISA progressive commission is already active.';
    return;
  end if;

  if not exists (
    select 1 from public.branches where key::text = 'chill' and commission_mode::text = 'ON_WORK_ALL'
  ) then
    raise exception 'Expected SABINAGISA to use ON_WORK_ALL. No changes applied.';
  end if;

  if checkout_sql ~* '\mcommission_pool_base\M' then
    raise exception 'Checkout also calculates the legacy pool. Inspect its validation before applying this change.';
  end if;

  if (select count(*) from regexp_matches(calculation_sql, version_pattern, 'g')) <> 1
     or (select count(*) from regexp_matches(calculation_sql, once_pattern, 'g')) <> 1
     or (select count(*) from regexp_matches(calculation_sql, calculation_pattern, 'g')) <> 1
     or (select count(*) from regexp_matches(preview_sql, preview_pattern, 'g')) <> 1
     or (select count(*) from regexp_matches(reversal_sql, reversal_pattern, 'g')) <> 1
     or strpos(calculation_sql, pool_version) > 0
     or strpos(preview_sql, 'sabinagisa_progressive_commission') > 0
     or strpos(reversal_sql, pool_version) > 0 then
    raise exception 'Installed commission functions differ from the expected versions. No changes applied.';
  end if;

  calculation_sql := regexp_replace(calculation_sql, version_pattern, $body$v_version text := 'pool-v1';$body$);
  calculation_sql := regexp_replace(calculation_sql, once_pattern, format($body$
  if b.first_order_time >= %L::timestamptz and exists (
    select 1 from public.branches br where br.id = b.branch_id and br.key::text = 'chill'
  ) then
    v_version := %L;
  end if;

  if not p_force and b.commission_calculation_version = v_version$body$, effective_at, pool_version));
  calculation_sql := regexp_replace(calculation_sql, calculation_pattern, format($body$
  if v_version = %L then
    select p.base_pool, p.final_pool, p.is_peak into v_base, v_final, v_peak
    from public.sabinagisa_progressive_commission(b.total, b.first_order_time) p;
  else
    v_final := case when v_peak then (v_base * 5) / 4 else v_base end;
  end if;$body$, pool_version));

  preview_sql := regexp_replace(preview_sql, preview_pattern, $body$
    if branch_row.key::text = 'chill' then
      select p.base_pool, p.final_pool, p.is_peak into v_base, v_pool, v_is_peak
      from public.sabinagisa_progressive_commission(p_order_total, statement_timestamp()) p;
    else
      v_pool := case when v_is_peak then (v_base * 5) / 4 else v_base end;
    end if;$body$);

  reversal_sql := regexp_replace(reversal_sql, reversal_pattern, format(
    $body$commission_calculation_version in ('pool-v1', %L)$body$, pool_version
  ));

  execute calculation_sql;
  execute preview_sql;
  execute reversal_sql;
  raise notice 'SABINAGISA progressive commission effective %.', effective_at at time zone 'Asia/Bangkok';
end;
$release$;

commit;
