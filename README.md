# TOURNAMENNTTTTT ARRRRCCCCCCCCCCC

A first implementation of the Connect Four Tournament Arc site.

FULL DISCLOSURE, I VIBECODED THIS IM SORRY I HAD A FUNNY IDEA AND WANTED TO WORK ON IT ASAP

## Decisions implemented
- Public site and public spectator view; spectators do not need accounts.
- One active lobby at a time.
- Admin can create/close the lobby, start the match, reset a game, start the next game, and spectate the same public board.
- Approved contestants can play; new accounts are pending approval.
- Best-of-five scoring (first to three game wins).
- No website chat; spectators are directed to Twitch.

## Setup
1. Create a project at https://supabase.com/.
2. In Supabase -> SQL Editor -> New query, paste and run `supabase/schema.sql`.
3. Create your account using the website signup form after local setup.
4. In Supabase -> SQL Editor, grant your account admin access (replace the email):

```sql
update public.profiles p
set role='admin', approved=true
from auth.users u
where p.id=u.id and lower(u.email)=lower('YOUR_EMAIL_HERE');
```

5. Copy `.env.example` to `.env.local`.
6. In Supabase -> Project Settings -> API, copy the Project URL and anon/public key into `.env.local`.
   Never use the `service_role` key in the website.
7. Install Node.js 20.9+ then run:

```bash
npm install
npm run dev
```

8. Open http://localhost:3000.

## Approve contestants
New signups create a profile with `approved=false`. In Supabase -> Table Editor -> `profiles`, set `approved=true` for contestants you accept. Their display name can also be edited there.

## Admin usage
Once signed in as an admin, the admin dashboard appears. Select two approved players, create the lobby, then start the match. After a game ends, click **Start next game**. The first player to three game wins is the series winner. Close the lobby before creating another one.

## Current scope / next development
This is a connected starting version, not a deployed public site. Supabase must be configured and the SQL must be run first. It includes public live viewing, authenticated player turns, server-side move validation, a single active lobby, and basic best-of-five flow.

Still to add: full tournament bracket and match queue, application review UI, avatar uploads, configurable Twitch channel link, OBS overlay-only route, audit/history and richer admin recovery controls. Test thoroughly before using it for a prize tournament. Supabase SQL/RLS should be reviewed before production use.
