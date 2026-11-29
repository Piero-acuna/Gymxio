-- Permisos por empleado. El dueño (role = owner) tiene todos; recepción y entrenador son plantillas que el dueño puede ajustar.
alter table profiles add column permissions text[] not null default '{}'
  check (permissions <@ array['members.manage','members.delete','members.dni','attendance','payments.view','plans.manage','classes.manage','complaints']::text[]);
update profiles set permissions = case role
  when 'reception' then array['members.manage','members.dni','attendance','payments.view']
  when 'trainer' then array['attendance'] else permissions end;

create function has_perm(p text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select role = 'owner' or p = any(permissions) from profiles where user_id = auth.uid()), false)
$$;
create function need_perm(p text) returns bigint language plpgsql stable security definer set search_path=public as $$
declare g bigint; ok boolean;
begin
  select gym_id, (role = 'owner' or p = any(permissions)) into g, ok from profiles where user_id = auth.uid();
  if g is null or not ok then raise exception 'No tienes permiso para esta acción.'; end if;
  return g;
end $$;
revoke execute on function has_perm(text), need_perm(text) from public, anon;
grant execute on function has_perm(text), need_perm(text) to authenticated;

-- Funciones: ahora piden el permiso concreto en vez del rol
create or replace function register_member(p_name text,p_dni text,p_phone text,p_plan bigint,p_method text) returns bigint language plpgsql security definer set search_path=public as $$
declare g bigint := need_perm('members.manage'); pl plans; nid bigint;
begin
  select * into pl from plans where plans.id=p_plan and gym_id=g and active;
  if not found then raise exception 'Plan no válido.'; end if;
  insert into members(gym_id,name,dni,phone,plan_id,plan_name,start_date,end_date)
    values (g,trim(p_name),p_dni,p_phone,pl.id,pl.name,gym_today(),gym_today()+pl.days-1) returning members.id into nid;
  insert into payments(gym_id,member_id,plan_name,amount,method) values (g,nid,pl.name,pl.price,p_method);
  return nid;
exception when unique_violation then raise exception 'Ya existe un miembro con ese DNI.';
end $$;

create or replace function renew_member(p_member bigint,p_plan bigint,p_method text) returns date language plpgsql security definer set search_path=public as $$
declare g bigint := need_perm('members.manage'); pl plans; m members; base date; ne date;
begin
  select * into pl from plans where plans.id=p_plan and gym_id=g and active; if not found then raise exception 'Plan no válido.'; end if;
  select * into m from members where members.id=p_member and gym_id=g; if not found then raise exception 'Miembro no encontrado.'; end if;
  base := greatest(coalesce(m.end_date+1, gym_today()), gym_today()); ne := base+pl.days-1;
  update members set plan_id=pl.id, plan_name=pl.name, start_date=base, end_date=ne where members.id=m.id;
  insert into payments(gym_id,member_id,plan_name,amount,method) values (g,m.id,pl.name,pl.price,p_method);
  return ne;
end $$;

-- check_in: solo manual y QR (la huella y los lectores entran por api/ con check_in_server)
create or replace function check_in(p_member bigint, p_via text default 'manual', p_extra text default null) returns text language plpgsql security definer set search_path=public as $$
declare g bigint := need_perm('attendance'); m members; mid bigint := p_member;
begin
  if p_via = 'qr' then
    begin mid := split_part(p_extra,':',2)::bigint; exception when others then raise exception 'QR no válido.'; end;
    select * into m from members where members.id=mid and gym_id=g and qr_token=split_part(p_extra,':',3) and split_part(p_extra,':',1)='GYMXIO';
    if not found then raise exception 'QR no válido. Genera el carnet de nuevo.'; end if;
  elsif p_via = 'manual' then
    select * into m from members where members.id=mid and gym_id=g; if not found then raise exception 'Miembro no encontrado.'; end if;
  else
    raise exception 'Método de ingreso no válido.';
  end if;
  if m.end_date is null or m.end_date < gym_today() then raise exception 'Membresía vencida. Renueva para registrar el ingreso.'; end if;
  insert into attendance(gym_id,member_id,via) values (g,m.id,p_via) on conflict (member_id,day) do nothing;
  if not found then raise exception '% ya ingresó hoy.', m.name; end if;
  return m.name;
end $$;

create or replace function member_secrets(p_member bigint) returns table(qr_token text, enroll_token text)
language plpgsql stable security definer set search_path=public as $$
declare g bigint := need_perm('members.manage');
begin
  return query select m.qr_token, m.enroll_token from members m where m.id = p_member and m.gym_id = g;
end $$;

drop function register_credential(bigint, text);  -- vía antigua sin verificar la firma: reemplazada por api/bio.js

-- Políticas por permiso
drop policy mem_u on members;
create policy mem_u on members for update using (gym_id = (select my_gym()) and (select has_perm('members.manage')));
drop policy mem_d on members;
create policy mem_d on members for delete using (gym_id = (select my_gym()) and (select has_perm('members.delete')));
drop policy pay_r on payments;
create policy pay_r on payments for select using (gym_id = (select my_gym()) and (select has_perm('payments.view')));

drop policy plans_i on plans; drop policy plans_u on plans; drop policy plans_d on plans;
create policy plans_i on plans for insert with check (gym_id = (select my_gym()) and (select has_perm('plans.manage')));
create policy plans_u on plans for update using (gym_id = (select my_gym()) and (select has_perm('plans.manage'))) with check (gym_id = (select my_gym()) and (select has_perm('plans.manage')));
create policy plans_d on plans for delete using (gym_id = (select my_gym()) and (select has_perm('plans.manage')));
drop policy cls_i on classes; drop policy cls_u on classes; drop policy cls_d on classes;
create policy cls_i on classes for insert with check (gym_id = (select my_gym()) and (select has_perm('classes.manage')));
create policy cls_u on classes for update using (gym_id = (select my_gym()) and (select has_perm('classes.manage'))) with check (gym_id = (select my_gym()) and (select has_perm('classes.manage')));
create policy cls_d on classes for delete using (gym_id = (select my_gym()) and (select has_perm('classes.manage')));
drop policy cp_r on complaints;
create policy cp_r on complaints for select using (gym_id = (select my_gym()) and (select has_perm('complaints')));

-- Archivos: la foto del rostro la ve todo el personal; el DNI solo quien tenga members.dni
drop policy mf_read on storage.objects; drop policy mf_ins on storage.objects; drop policy mf_upd on storage.objects; drop policy mf_del on storage.objects;
create policy mf_read on storage.objects for select using (
  bucket_id = 'member-files' and (storage.foldername(name))[1] = (select my_gym())::text
  and (storage.filename(name) like 'photo.%' or (select has_perm('members.dni'))));
create policy mf_ins on storage.objects for insert with check (
  bucket_id = 'member-files' and (storage.foldername(name))[1] = (select my_gym())::text
  and ((storage.filename(name) like 'photo.%' and (select has_perm('members.manage'))) or (storage.filename(name) like 'dni_%' and (select has_perm('members.dni')))));
create policy mf_upd on storage.objects for update using (
  bucket_id = 'member-files' and (storage.foldername(name))[1] = (select my_gym())::text
  and ((storage.filename(name) like 'photo.%' and (select has_perm('members.manage'))) or (storage.filename(name) like 'dni_%' and (select has_perm('members.dni')))));
create policy mf_del on storage.objects for delete using (
  bucket_id = 'member-files' and (storage.foldername(name))[1] = (select my_gym())::text
  and ((select has_perm('members.delete')) or (storage.filename(name) like 'photo.%' and (select has_perm('members.manage'))) or (storage.filename(name) like 'dni_%' and (select has_perm('members.dni')))));
