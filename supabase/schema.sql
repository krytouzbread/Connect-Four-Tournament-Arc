-- Crumb Cup schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;
create table if not exists public.profiles(
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default 'Contestant',
 approved boolean not null default false,
 role text not null default 'player' check(role in ('player','admin')),
 created_at timestamptz not null default now()
);
create table if not exists public.lobbies(
 id uuid primary key default gen_random_uuid(),
 status text not null default 'waiting' check(status in ('waiting','live','completed','closed')),
 red_player_id uuid not null references public.profiles(id),
 yellow_player_id uuid not null references public.profiles(id),
 board integer[] not null default array_fill(0,array[42]),
 current_player integer not null default 1 check(current_player in (1,2)),
 game_number integer not null default 1 check(game_number between 1 and 5),
 red_game_wins integer not null default 0 check(red_game_wins between 0 and 3),
 yellow_game_wins integer not null default 0 check(yellow_game_wins between 0 and 3),
 game_winner integer check(game_winner in (0,1,2)),
 winner_id uuid references public.profiles(id),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check(red_player_id<>yellow_player_id)
);
create unique index if not exists one_open_crumb_cup_lobby on public.lobbies((status)) where status in ('waiting','live');
create table if not exists public.lobby_moves(
 id bigint generated always as identity primary key,
 lobby_id uuid not null references public.lobbies(id) on delete cascade,
 column_index integer not null check(column_index between 0 and 6),
 row_index integer not null check(row_index between 0 and 5),
 player_id uuid not null references public.profiles(id),
 piece integer not null check(piece in (1,2)),
 created_at timestamptz not null default now()
);
create or replace function public.new_crumbcup_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.profiles(id,display_name) values(new.id,coalesce(nullif(new.raw_user_meta_data->>'display_name',''),split_part(new.email,'@',1)));
 return new;
end; $$;
drop trigger if exists crumbcup_auth_user on auth.users;
create trigger crumbcup_auth_user after insert on auth.users for each row execute procedure public.new_crumbcup_user();
create or replace function public.is_crumbcup_admin() returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.profiles where id=auth.uid() and role='admin');
$$;
alter table public.profiles enable row level security;
alter table public.lobbies enable row level security;
alter table public.lobby_moves enable row level security;
drop policy if exists profiles_public_read on public.profiles;
create policy profiles_public_read on public.profiles for select using(true);
drop policy if exists profiles_own_update on public.profiles;
create policy profiles_own_update on public.profiles for update using(id=auth.uid()) with check(id=auth.uid());
drop policy if exists lobbies_public_read on public.lobbies;
create policy lobbies_public_read on public.lobbies for select using(true);
drop policy if exists moves_public_read on public.lobby_moves;
create policy moves_public_read on public.lobby_moves for select using(true);
revoke insert,update,delete on public.lobbies from anon,authenticated;
revoke insert,update,delete on public.lobby_moves from anon,authenticated;
grant select on public.profiles,public.lobbies,public.lobby_moves to anon,authenticated;
grant update(display_name) on public.profiles to authenticated;

create or replace function public.admin_create_lobby(p_red_player uuid,p_yellow_player uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare new_id uuid;
begin
 if not public.is_crumbcup_admin() then raise exception 'Admin access required'; end if;
 if p_red_player=p_yellow_player then raise exception 'Choose two different contestants'; end if;
 if not exists(select 1 from public.profiles where id=p_red_player and approved) or not exists(select 1 from public.profiles where id=p_yellow_player and approved) then raise exception 'Both players must be approved'; end if;
 if exists(select 1 from public.lobbies where status in ('waiting','live')) then raise exception 'Close the current lobby first'; end if;
 insert into public.lobbies(red_player_id,yellow_player_id) values(p_red_player,p_yellow_player) returning id into new_id;
 return new_id;
end; $$;
create or replace function public.admin_start_lobby(p_lobby_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_crumbcup_admin() then raise exception 'Admin access required'; end if;
 update public.lobbies set status='live',updated_at=now() where id=p_lobby_id and status='waiting' and winner_id is null;
 if not found then raise exception 'Lobby is not waiting to start'; end if;
end; $$;
create or replace function public.admin_next_game(p_lobby_id uuid) returns void language plpgsql security definer set search_path=public as $$
declare l public.lobbies%rowtype;
begin
 if not public.is_crumbcup_admin() then raise exception 'Admin access required'; end if;
 select * into l from public.lobbies where id=p_lobby_id for update;
 if not found or l.status<>'live' or l.game_winner is null or l.winner_id is not null then raise exception 'No finished game is waiting'; end if;
 if l.game_number>=5 then raise exception 'Series limit reached'; end if;
 update public.lobbies set board=array_fill(0,array[42]),current_player=1,game_number=game_number+1,game_winner=null,updated_at=now() where id=p_lobby_id;
end; $$;
create or replace function public.admin_reset_game(p_lobby_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_crumbcup_admin() then raise exception 'Admin access required'; end if;
 update public.lobbies set board=array_fill(0,array[42]),current_player=1,game_winner=null,updated_at=now() where id=p_lobby_id and status='live' and winner_id is null;
 if not found then raise exception 'Cannot reset this lobby'; end if;
 delete from public.lobby_moves where lobby_id=p_lobby_id;
end; $$;
create or replace function public.admin_close_lobby(p_lobby_id uuid) returns void language plpgsql security definer set search_path=public as $$
begin
 if not public.is_crumbcup_admin() then raise exception 'Admin access required'; end if;
 update public.lobbies set status='closed',updated_at=now() where id=p_lobby_id and status in ('waiting','live');
 if not found then raise exception 'Lobby not found'; end if;
end; $$;
create or replace function public.make_lobby_move(p_lobby_id uuid,p_column integer) returns void language plpgsql security definer set search_path=public as $$
declare l public.lobbies%rowtype; piece integer; target_row integer:=-1; idx integer; r integer; c integer; dr integer; dc integer; n integer; won boolean:=false; b integer[]; redwins integer; yellowwins integer; rr integer; direction integer; sign_dir integer; step integer;
begin
 if auth.uid() is null then raise exception 'Sign in to play'; end if;
 if p_column<0 or p_column>6 then raise exception 'Invalid column'; end if;
 select * into l from public.lobbies where id=p_lobby_id for update;
 if not found or l.status<>'live' then raise exception 'Lobby is not live'; end if;
 if l.winner_id is not null or l.game_winner is not null then raise exception 'This game has ended'; end if;
 if auth.uid()=l.red_player_id then piece:=1; elsif auth.uid()=l.yellow_player_id then piece:=2; else raise exception 'You are not assigned to this lobby'; end if;
 if not exists(select 1 from public.profiles where id=auth.uid() and approved) then raise exception 'Your account is not approved'; end if;
 if piece<>l.current_player then raise exception 'It is not your turn'; end if;
 b:=l.board;
 for rr in reverse 5..0 loop
  idx:=rr*7+p_column+1;
  if b[idx]=0 then target_row:=rr; exit; end if;
 end loop;
 if target_row=-1 then raise exception 'That column is full'; end if;
 idx:=target_row*7+p_column+1; b[idx]:=piece;
 for direction in 1..4 loop
  if direction=1 then dr:=0;dc:=1; elsif direction=2 then dr:=1;dc:=0; elsif direction=3 then dr:=1;dc:=1; else dr:=1;dc:=-1; end if;
  n:=1;
  for sign_dir in -1..1 loop
   if sign_dir<>0 then
    for step in 1..3 loop
     r:=target_row+dr*step*sign_dir;c:=p_column+dc*step*sign_dir;
     if r<0 or r>5 or c<0 or c>6 then exit; end if;
     if b[r*7+c+1]=piece then n:=n+1; else exit; end if;
    end loop;
   end if;
  end loop;
  if n>=4 then won:=true;exit;end if;
 end loop;
 insert into public.lobby_moves(lobby_id,column_index,row_index,player_id,piece) values(p_lobby_id,p_column,target_row,auth.uid(),piece);
 if won then
  redwins:=l.red_game_wins+case when piece=1 then 1 else 0 end;
  yellowwins:=l.yellow_game_wins+case when piece=2 then 1 else 0 end;
  update public.lobbies set board=b,red_game_wins=redwins,yellow_game_wins=yellowwins,game_winner=piece,
   winner_id=case when redwins>=3 then l.red_player_id when yellowwins>=3 then l.yellow_player_id else null end,updated_at=now() where id=p_lobby_id;
 elsif array_position(b,0) is null then
  update public.lobbies set board=b,game_winner=0,updated_at=now() where id=p_lobby_id;
 else
  update public.lobbies set board=b,current_player=case when piece=1 then 2 else 1 end,updated_at=now() where id=p_lobby_id;
 end if;
end; $$;
revoke all on function public.admin_create_lobby(uuid,uuid),public.admin_start_lobby(uuid),public.admin_next_game(uuid),public.admin_reset_game(uuid),public.admin_close_lobby(uuid),public.make_lobby_move(uuid,integer) from public, anon;
grant execute on function public.admin_create_lobby(uuid,uuid),public.admin_start_lobby(uuid),public.admin_next_game(uuid),public.admin_reset_game(uuid),public.admin_close_lobby(uuid),public.make_lobby_move(uuid,integer) to authenticated;
do $$ begin alter publication supabase_realtime add table public.lobbies; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.lobby_moves; exception when duplicate_object then null; end $$;
