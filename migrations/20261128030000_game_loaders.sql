create table if not exists public.game_loaders (
    guild_id text not null,
    game_key text not null check (game_key = any (array['free-fire', 'cs2', 'roblox', 'robrun', 'minecraft']::text[])),
    url text,
    enabled boolean not null default true,
    updated_by text not null,
    updated_at timestamptz not null default now(),
    primary key (guild_id, game_key),
    check ((enabled and url is not null) or (not enabled and url is null)),
    check (url is null or char_length(url) <= 2048),
    check (url is null or url ~ '^https://')
);

alter table public.game_loaders enable row level security;
revoke all on table public.game_loaders from anon, authenticated;
grant select, insert, update, delete on table public.game_loaders to service_role;
