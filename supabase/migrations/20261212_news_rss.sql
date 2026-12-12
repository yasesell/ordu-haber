-- Ordu Haber: RSS kaynakları ve haberler (Supabase'e uygulandı)
create extension if not exists pg_cron;
create extension if not exists pg_net;

create table public.news_sources (
  id text primary key,
  name text not null,
  site_url text not null,
  feed_url text not null,
  color text not null default '#1E6FD9',
  sort int not null default 100,
  is_active boolean not null default true,
  last_fetched_at timestamptz,
  last_ok_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);

create table public.news_articles (
  id uuid primary key default gen_random_uuid(),
  source_id text not null references public.news_sources(id) on delete cascade,
  guid text not null,
  title text not null,
  summary text,
  content text,
  link text not null,
  image_url text,
  category text,
  author text,
  published_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (source_id, guid)
);

create index news_articles_published_idx on public.news_articles (published_at desc);
create index news_articles_source_published_idx on public.news_articles (source_id, published_at desc);
create index news_articles_category_idx on public.news_articles (category);

alter table public.news_sources enable row level security;
alter table public.news_articles enable row level security;
create policy "Aktif kaynaklar herkese açık" on public.news_sources for select to anon, authenticated using (is_active);
create policy "Haberler herkese açık" on public.news_articles for select to anon, authenticated
  using (exists (select 1 from public.news_sources s where s.id = source_id and s.is_active));

create or replace view public.news_source_stats with (security_invoker = true) as
select s.id, s.name, s.color, s.site_url, s.sort, s.last_ok_at,
       count(a.id)::int as article_count, max(a.published_at) as latest_at
from public.news_sources s left join public.news_articles a on a.source_id = s.id
where s.is_active group by s.id;

grant select on public.news_sources, public.news_articles, public.news_source_stats to anon, authenticated;

insert into public.news_sources (id, name, site_url, feed_url, color, sort) values
('ordugazete','Ordu Gazete','https://www.ordugazete.com','https://www.ordugazete.com/rss','#C62828',10),
('orduolay','Ordu Olay','https://www.orduolay.com','https://www.orduolay.com/rss.xml','#AD1457',15),
('orduulak','Ordu Ulak','https://www.orduulak.com','https://www.orduulak.com/rss','#1565C0',20),
('orduajans','OrduAjans','https://www.orduajans.net','https://www.orduajans.net/rss.xml','#EF6C00',40),
('orducu','Orducu','https://www.orducu.com','https://www.orducu.com/rss','#6A1B9A',50)
on conflict (id) do nothing;

-- 15 dakikada bir toplayıcıyı çalıştır (<ANON_KEY> yerine projenin anon anahtarı)
-- select cron.schedule('news-fetch-15min', '*/15 * * * *', $$
--   select net.http_post(url := 'https://<PROJE>.supabase.co/functions/v1/news-fetch',
--     headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer <ANON_KEY>'),
--     body := '{}'::jsonb, timeout_milliseconds := 120000); $$);
