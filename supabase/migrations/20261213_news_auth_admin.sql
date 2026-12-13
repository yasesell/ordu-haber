-- Ordu Haber: üyelik, yöneticiler, bulutta kaydedilenler, haber gizleme/sabitleme (Supabase'e uygulandı)
-- Giriş: Supabase Auth e-posta kodu (OTP). Yöneticiler ordu-cepte'nin is_admin bayrağından ayrıdır.

create table public.news_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create table public.news_pending_admins (
  email text primary key check (email = lower(email)),
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.news_admins enable row level security;
alter table public.news_pending_admins enable row level security;
revoke all on public.news_admins, public.news_pending_admins from anon, authenticated;

create or replace function public.news_is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from public.news_admins where user_id = auth.uid()) $$;

-- Girişten sonra çağrılır: e-posta bekleyen listede ise yönetici yapar
create or replace function public.news_claim_admin() returns boolean language plpgsql security definer set search_path = public, auth as $$
declare v_email text;
begin
  if auth.uid() is null then return false; end if;
  select lower(email) into v_email from auth.users where id = auth.uid();
  if v_email is not null and exists (select 1 from public.news_pending_admins where email = v_email) then
    insert into public.news_admins (user_id, added_by)
      select auth.uid(), added_by from public.news_pending_admins where email = v_email on conflict do nothing;
    delete from public.news_pending_admins where email = v_email;
  end if;
  return public.news_is_admin();
end $$;

-- news_admin_list / news_admin_add / news_admin_remove / news_admin_sources / news_admin_stats:
-- hepsi önce news_is_admin() kontrolü yapar (tam tanımlar Supabase'de, "news_auth_admin" göçünde).

alter table public.news_articles add column is_hidden boolean not null default false, add column pinned_at timestamptz;
create index news_articles_pinned_idx on public.news_articles (pinned_at desc) where pinned_at is not null;

drop policy "Haberler herkese açık" on public.news_articles;
create policy "Haberler herkese açık" on public.news_articles for select to anon, authenticated
  using (public.news_is_admin() or (not is_hidden and exists (select 1 from public.news_sources s where s.id = source_id and s.is_active)));
create policy "Yönetici haber düzenler" on public.news_articles for update to authenticated using (public.news_is_admin()) with check (public.news_is_admin());
create policy "Yönetici haber siler" on public.news_articles for delete to authenticated using (public.news_is_admin());
grant update (is_hidden, pinned_at) on public.news_articles to authenticated;
grant delete on public.news_articles to authenticated;

drop policy "Aktif kaynaklar herkese açık" on public.news_sources;
create policy "Aktif kaynaklar herkese açık" on public.news_sources for select to anon, authenticated using (is_active or public.news_is_admin());
create policy "Yönetici kaynak ekler" on public.news_sources for insert to authenticated with check (public.news_is_admin());
create policy "Yönetici kaynak düzenler" on public.news_sources for update to authenticated using (public.news_is_admin()) with check (public.news_is_admin());
create policy "Yönetici kaynak siler" on public.news_sources for delete to authenticated using (public.news_is_admin());
grant insert (id, name, site_url, feed_url, color, sort, is_active) on public.news_sources to authenticated;
grant update (name, site_url, feed_url, color, sort, is_active) on public.news_sources to authenticated;
grant delete on public.news_sources to authenticated;

create table public.news_bookmarks (
  user_id uuid not null references auth.users(id) on delete cascade,
  article_id text not null,
  article jsonb not null,
  created_at timestamptz not null default now(),
  primary key (user_id, article_id)
);
alter table public.news_bookmarks enable row level security;
create policy "Kendi kaydedilenleri" on public.news_bookmarks for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.news_bookmarks to authenticated;

-- İlk yönetici:
-- insert into public.news_pending_admins (email) values ('ornek@mail.com');
