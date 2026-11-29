-- Portal del miembro (enlace personal sin contraseña), recordatorios y reservas de clases

alter table members add column portal_token text not null default encode(gen_random_bytes(16),'hex'), add column email text;
create unique index members_portal_token_idx on members(portal_token);
grant select (email), update (email) on members to authenticated;   -- portal_token NO se concede: es un secreto

drop function member_secrets(bigint);
create function member_secrets(p_member bigint) returns table(qr_token text, enroll_token text, portal_token text)
language plpgsql stable security definer set search_path=public as $$
declare g bigint := need_perm('members.manage');
begin
  return query select m.qr_token, m.enroll_token, m.portal_token from members m where m.id = p_member and m.gym_id = g;
end $$;
revoke execute on function member_secrets(bigint) from public, anon;
grant execute on function member_secrets(bigint) to authenticated;

create function rotate_portal_token(p_member bigint) returns text language plpgsql security definer set search_path=public, extensions as $$
declare g bigint := need_perm('members.manage'); t text := encode(gen_random_bytes(16),'hex');
begin
  update members set portal_token = t where id = p_member and gym_id = g;
  if not found then raise exception 'Miembro no encontrado.'; end if;
  return t;
end $$;
revoke execute on function rotate_portal_token(bigint) from public, anon;
grant execute on function rotate_portal_token(bigint) to authenticated;

-- Mensaje de recordatorio del gimnasio y envío automático por correo (opcional)
alter table gyms add column reminder_message text check (reminder_message is null or length(reminder_message) <= 600),
  add column email_reminders boolean not null default false;
grant update (reminder_message, email_reminders) on gyms to authenticated;

create table reminders_log(
  id bigint generated always as identity primary key,
  gym_id bigint not null references gyms on delete cascade,
  member_id bigint not null references members on delete cascade,
  kind text not null check (kind in ('antes','hoy','despues')),
  end_date date not null,
  sent_at timestamptz not null default now(),
  unique (member_id, kind, end_date)
);
create index reminders_log_gym_idx on reminders_log(gym_id);
alter table reminders_log enable row level security;
create policy rl_r on reminders_log for select using (gym_id = (select my_gym()) and (select has_perm('members.manage')));
revoke all on reminders_log from anon;
revoke insert, update, delete, truncate, trigger, references on reminders_log from authenticated;

-- Reservas de clases con cupos y lista de espera
create table class_bookings(
  id bigint generated always as identity primary key,
  gym_id bigint not null references gyms on delete cascade,
  class_id bigint not null references classes on delete cascade,
  member_id bigint not null references members on delete cascade,
  day date not null,
  status text not null default 'confirmada' check (status in ('confirmada','espera')),
  created_at timestamptz not null default now(),
  unique (class_id, member_id, day)
);
create index class_bookings_gym_day_idx on class_bookings(gym_id, day);
create index class_bookings_member_idx on class_bookings(member_id);
alter table class_bookings enable row level security;
create policy cb_r on class_bookings for select using (gym_id = (select my_gym()));
revoke all on class_bookings from anon;
revoke insert, update, delete, truncate, trigger, references on class_bookings from authenticated;

create function book_class_server(p_gym bigint, p_class bigint, p_member bigint, p_day date) returns text
language plpgsql security definer set search_path=public as $$
declare c classes; m members; today date := (now() at time zone 'America/Lima')::date; abbr text; taken int; st text;
begin
  select * into c from classes where id = p_class and gym_id = p_gym;
  if not found then raise exception 'Clase no encontrada.'; end if;
  select * into m from members where id = p_member and gym_id = p_gym;
  if not found then raise exception 'Miembro no encontrado.'; end if;
  if p_day < today or p_day > today + 14 then raise exception 'Solo puedes reservar dentro de los próximos 14 días.'; end if;
  abbr := (array['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'])[extract(isodow from p_day)::int];
  if position(abbr in c.days) = 0 then raise exception 'Esa clase no se dicta ese día.'; end if;
  if p_day = today and c.at_time <= (now() at time zone 'America/Lima')::time then raise exception 'La clase de hoy ya empezó.'; end if;
  if m.end_date is null or m.end_date < p_day then raise exception 'Tu membresía no está vigente para esa fecha.'; end if;
  perform pg_advisory_xact_lock(hashtext('book:' || p_class::text || ':' || p_day::text));
  if exists (select 1 from class_bookings where class_id = p_class and member_id = p_member and day = p_day) then
    raise exception 'Ya reservaste esta clase.';
  end if;
  select count(*) into taken from class_bookings where class_id = p_class and day = p_day and status = 'confirmada';
  st := case when taken < c.capacity then 'confirmada' else 'espera' end;
  insert into class_bookings(gym_id, class_id, member_id, day, status) values (p_gym, p_class, p_member, p_day, st);
  return st;
end $$;

create function cancel_booking_server(p_gym bigint, p_booking bigint, p_member bigint default null) returns void
language plpgsql security definer set search_path=public as $$
declare b class_bookings; nxt bigint;
begin
  select * into b from class_bookings where id = p_booking and gym_id = p_gym and (p_member is null or member_id = p_member);
  if not found then raise exception 'Reserva no encontrada.'; end if;
  perform pg_advisory_xact_lock(hashtext('book:' || b.class_id::text || ':' || b.day::text));
  delete from class_bookings where id = b.id;
  if b.status = 'confirmada' then  -- el primero de la lista de espera sube a confirmada
    select id into nxt from class_bookings where class_id = b.class_id and day = b.day and status = 'espera' order by created_at, id limit 1;
    if nxt is not null then update class_bookings set status = 'confirmada' where id = nxt; end if;
  end if;
end $$;
revoke execute on function book_class_server(bigint,bigint,bigint,date), cancel_booking_server(bigint,bigint,bigint) from public, anon, authenticated;
grant execute on function book_class_server(bigint,bigint,bigint,date), cancel_booking_server(bigint,bigint,bigint) to service_role;

-- Versiones para el personal (reservar o cancelar en nombre de un miembro)
create function book_class(p_class bigint, p_member bigint, p_day date) returns text language plpgsql security definer set search_path=public as $$
declare g bigint := need_perm('members.manage');
begin return book_class_server(g, p_class, p_member, p_day); end $$;
create function cancel_booking(p_booking bigint) returns void language plpgsql security definer set search_path=public as $$
declare g bigint := need_perm('members.manage');
begin perform cancel_booking_server(g, p_booking, null); end $$;
revoke execute on function book_class(bigint,bigint,date), cancel_booking(bigint) from public, anon;
grant execute on function book_class(bigint,bigint,date), cancel_booking(bigint) to authenticated;
