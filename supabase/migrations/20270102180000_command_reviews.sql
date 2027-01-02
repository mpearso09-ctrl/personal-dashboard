-- Additive only. Browser sessions may propose their own tasks and read their own history.
create table public.command_reviews (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 title text not null check(length(trim(title)) between 1 and 180),
 reason text not null check(length(reason) between 1 and 500),
 state text not null default 'pending' check(state in ('pending','approved','dismissed')),
 task_id uuid,
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 check ((state='approved')=(task_id is not null)),
 check ((state='pending')=(decided_at is null))
);
create unique index command_pending_once on public.command_reviews (user_id,lower(trim(title))) where state='pending';
create index command_history on public.command_reviews(user_id,created_at desc);
alter table public.command_reviews enable row level security;
revoke all on public.command_reviews from public, anon, authenticated;
grant select,insert(title,reason) on public.command_reviews to authenticated;
create policy own_history on public.command_reviews for select to authenticated using(user_id=(select auth.uid()));
create policy propose_only on public.command_reviews for insert to authenticated with check(user_id=(select auth.uid()) and state='pending' and user_id='ef7d8079-ded2-486a-b0c8-d0812f890c07');
-- The only executable action is adding the displayed title to the caller's own task list.
create function public.decide_command_review(proposal uuid, accept boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare owner_id uuid:=auth.uid(); r public.command_reviews%rowtype; created uuid;
begin
 if owner_id is distinct from 'ef7d8079-ded2-486a-b0c8-d0812f890c07'::uuid or accept is null then raise exception 'Invalid decision'; end if;
 select * into strict r from public.command_reviews where id=proposal and user_id=owner_id for update;
 if r.state<>'pending' then return r.task_id; end if;
 if accept then
  if not exists(select from public.household_members where user_id=owner_id and household_id='16098cc2-e3b8-4939-929f-492a3afca363') then raise exception 'Household membership required'; end if;
  insert into public.tasks(title,user_id,household_id) values(r.title,owner_id,'16098cc2-e3b8-4939-929f-492a3afca363') returning id into created;
 end if;
 update public.command_reviews set state=case when accept then 'approved' else 'dismissed' end,task_id=created,decided_at=now() where id=r.id;
 return created;
end $$;
revoke all on function public.decide_command_review(uuid,boolean) from public,anon;
grant execute on function public.decide_command_review(uuid,boolean) to authenticated;

