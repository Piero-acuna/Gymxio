-- Avisos automáticos por correo y WhatsApp: consentimiento del miembro, canal de envío y baja por teléfono.
-- Ya aplicada en el proyecto con el nombre "notifications" (versión 20261124145236). Idempotente: se puede ejecutar aunque algo ya exista.
alter table members add column if not exists notify_consent boolean not null default false;
alter table members add column if not exists notify_consent_at timestamptz;
alter table members add column if not exists phone_key text generated always as (right(regexp_replace(coalesce(phone, ''), '\D', '', 'g'), 9)) stored;
create index if not exists members_phone_key_idx on members(phone_key);
grant select (notify_consent, notify_consent_at), update (notify_consent, notify_consent_at) on members to authenticated;  -- phone_key no se concede: solo la lee el servidor

alter table gyms add column if not exists whatsapp_reminders boolean not null default false;
grant update (whatsapp_reminders) on gyms to authenticated;

alter table reminders_log add column if not exists channel text not null default 'email' check (channel in ('email','whatsapp'));
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.reminders_log'::regclass and contype = 'u' and conname <> 'reminders_log_unique' loop
    execute format('alter table reminders_log drop constraint %I', c.conname);
  end loop;
  if not exists (select 1 from pg_constraint where conrelid = 'public.reminders_log'::regclass and conname = 'reminders_log_unique') then
    alter table reminders_log add constraint reminders_log_unique unique (member_id, kind, end_date, channel);
  end if;
end $$;
