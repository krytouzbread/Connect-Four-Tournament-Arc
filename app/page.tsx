"use client";
import {useCallback,useEffect,useMemo,useState} from "react";
import type {Session} from "@supabase/supabase-js";
import {supabase} from "@/lib/supabase";
type Profile={id:string;display_name:string;approved:boolean;role:string};
type Lobby={id:string;status:string;red_player_id:string;yellow_player_id:string;board:number[];current_player:number;game_number:number;red_game_wins:number;yellow_game_wins:number;winner_id:string|null;game_winner:number|null};
const EMPTY=Array(42).fill(0);
export default function Home(){
 const [session,setSession]=useState<Session|null>(null),[profile,setProfile]=useState<Profile|null>(null),[lobby,setLobby]=useState<Lobby|null>(null),[players,setPlayers]=useState<Profile[]>([]),[approvedPlayers,setApprovedPlayers]=useState<Profile[]>([]);
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[displayName,setDisplayName]=useState(""),[mode,setMode]=useState<"signin"|"signup">("signin"),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[redId,setRedId]=useState(""),[yellowId,setYellowId]=useState("");
 const admin=profile?.role==="admin",approved=!!profile?.approved,red=lobby?.red_player_id===profile?.id,yellow=lobby?.yellow_player_id===profile?.id,piece=red?1:yellow?2:0,canMove=!!lobby&&lobby.status==="live"&&approved&&piece===lobby.current_player&&!lobby.game_winner&&!lobby.winner_id;
 const load=useCallback(async()=>{if(!supabase)return;const {data,error}=await supabase.from("lobbies").select("*").in("status",["waiting","live"]).order("created_at",{ascending:false}).limit(1).maybeSingle();if(error){setNotice(error.message);return;}setLobby(data as Lobby|null);if(data){const [a,b]=await Promise.all([supabase.from("profiles").select("id,display_name,approved,role").eq("id",data.red_player_id).maybeSingle(),supabase.from("profiles").select("id,display_name,approved,role").eq("id",data.yellow_player_id).maybeSingle()]);setPlayers([a.data,b.data].filter(Boolean) as Profile[]);}else setPlayers([]);},[]);
 const getProfile=useCallback(async(s:Session|null)=>{if(!supabase||!s){setProfile(null);return;}const {data}=await supabase.from("profiles").select("id,display_name,approved,role").eq("id",s.user.id).maybeSingle();setProfile(data as Profile|null);},[]);
 const getApproved=useCallback(async()=>{if(!supabase)return;const {data}=await supabase.from("profiles").select("id,display_name,approved,role").eq("approved",true).order("display_name");setApprovedPlayers((data||[]) as Profile[]);},[]);

useEffect(() => {
    if (!supabase) return;

    const client = supabase;

    client.auth.getSession().then(({ data }) => {
        setSession(data.session);
        getProfile(data.session);
    });

    const { data: auth } = client.auth.onAuthStateChange((_e, s) => {
        setSession(s);
        getProfile(s);
    });

    load();

    const channel = client
        .channel("crumb-cup")
        .on("postgres_changes", {
            event: "*",
            schema: "public",
            table: "lobbies"
        }, load)
        .on("postgres_changes", {
            event: "*",
            schema: "public",
            table: "lobby_moves"
        }, load)
        .subscribe();

    const timer = setInterval(load, 8000);

    return () => {
        auth.subscription.unsubscribe();
        client.removeChannel(channel);
        clearInterval(timer);
    };
}, [load, getProfile]);
useEffect(()=>{if(admin)getApproved();},[admin,getApproved]);
 async function auth(e:React.FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setNotice("");if(mode==="signup"){const {error}=await supabase.auth.signUp({email,password,options:{data:{display_name:displayName}}});setNotice(error?.message||"Account created. Your player access is pending admin approval.");}else{const {error}=await supabase.auth.signInWithPassword({email,password});setNotice(error?.message||"Signed in.");}setBusy(false);}
 async function rpc(name:string,args:Record<string,unknown>={}){if(!supabase)return;setBusy(true);const {error}=await supabase.rpc(name,args);setNotice(error?.message||"Action completed.");await load();setBusy(false);}
 async function move(col:number){if(!supabase||!lobby||!canMove)return;setBusy(true);const {error}=await supabase.rpc("make_lobby_move",{p_lobby_id:lobby.id,p_column:col});if(error)setNotice(error.message);await load();setBusy(false);}
 const names=useMemo(()=>({red:players.find(p=>p.id===lobby?.red_player_id)?.display_name||"Red player",yellow:players.find(p=>p.id===lobby?.yellow_player_id)?.display_name||"Yellow player"}),[players,lobby]);
 const board=lobby?.board||EMPTY;
 return <main className="shell">
  <header><a className="brand" href="#"><img src="/logo.png" className="site-logo" alt="Crumb Cup" /></a><nav><a href="#match">Live lobby</a><a href="#account">Contestant login</a>{session&&<button className="link" onClick={()=>supabase?.auth.signOut()}>Sign out</button>}</nav></header>
  <section className="hero"><div><p className="eyebrow">A LITTLE FRIENDLY COMPETITION</p><h1>Good games.<br/><em>Fresh crumbs.</em></h1><p className="lead">A cozy place to play, watch, and crown the Connect Four champion.</p><a className="button" href="#match">Watch the live lobby ↗</a></div><div className="hero-art"><div className="stamp"></div><span>BAKED FOR<br/>BATTLE</span></div></section>
  <section id="match" className="section"><div className="heading"><div><p className="eyebrow">THE MAIN EVENT</p><h2>Live lobby</h2></div><span className={lobby?.status==="live"?"live":"status"}>{lobby?.status==="live"?"● LIVE NOW":lobby?"WAITING ROOM":"NO ACTIVE LOBBY"}</span></div>
   {!lobby?<div className="empty"><div>✳</div><h3>No match is running right now</h3><p>Check back when the admin opens the next lobby.</p></div>:<div className="match"><div className="game"><div className="scores"><div><i className="red-dot"/><b>{names.red}</b><strong>{lobby.red_game_wins}</strong><small>RED</small></div><label>GAME {lobby.game_number}<small>BEST OF 5</small></label><div><i className="yellow-dot"/><b>{names.yellow}</b><strong>{lobby.yellow_game_wins}</strong><small>YELLOW</small></div></div>
    <p className="turn">{lobby.winner_id?(lobby.winner_id===lobby.red_player_id?names.red:names.yellow)+" won the match!":lobby.game_winner?"Game finished — waiting for admin to start next game":lobby.status==="waiting"?"Waiting for admin to start":lobby.current_player===1?names.red+"'s turn":names.yellow+"'s turn"}</p>
    <div className="board">{Array.from({length:42},(_,i)=><button key={i} disabled={!canMove||busy||board[i]!==0} onClick={()=>move(i%7)} className={board[i]===1?"red":board[i]===2?"yellow":""} aria-label={`Drop in column ${i%7+1}`}/>)}</div><div className="board-foot"><span>{canMove?"Your turn — choose a column.":"Spectator view · moves disabled"}</span><span>{board.filter((x:number)=>x!==0).length} pieces</span></div>
   </div><aside><div className="aside-card"><p className="eyebrow">MATCH DETAILS</p><h3>{names.red} <em>vs.</em> {names.yellow}</h3><p>Format <b>Best of 5</b></p><p>First to <b>3 wins</b></p><p>Access <b>Public</b></p></div><div className="aside-card"><p className="eyebrow">WATCH ALONG</p><h3>Cheer them on</h3><p>Watch here and join the conversation on Twitch.</p><a href="https://www.twitch.tv/" target="_blank" rel="noreferrer">Open Twitch ↗</a></div>
    {admin&&<div className="aside-card admin"><p className="eyebrow">ADMIN CONTROLS</p>{lobby.status==="waiting"&&<button className="button full" disabled={busy} onClick={()=>rpc("admin_start_lobby",{p_lobby_id:lobby.id})}>Start match</button>}{!!lobby.game_winner&&!lobby.winner_id&&<button className="button full" disabled={busy} onClick={()=>rpc("admin_next_game",{p_lobby_id:lobby.id})}>Start next game</button>}<button className="button full pale" disabled={busy} onClick={()=>rpc("admin_reset_game",{p_lobby_id:lobby.id})}>Reset current game</button><button className="button full pale" disabled={busy} onClick={()=>rpc("admin_close_lobby",{p_lobby_id:lobby.id})}>Close lobby</button></div>}
   </aside></div>}
  </section>
  {admin&&<section className="section admin-section"><div className="heading"><div><p className="eyebrow">ORGANIZER AREA</p><h2>Admin dashboard</h2></div><span className="status">ADMIN</span></div><div className="admin-grid"><div className="aside-card"><h3>Create the lobby</h3><p>Only one active lobby is allowed. Choose two approved contestants.</p><label>Red player<select value={redId} onChange={e=>setRedId(e.target.value)}><option value="">Choose contestant</option>{approvedPlayers.map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label><label>Yellow player<select value={yellowId} onChange={e=>setYellowId(e.target.value)}><option value="">Choose contestant</option>{approvedPlayers.filter(p=>p.id!==redId).map(p=><option key={p.id} value={p.id}>{p.display_name}</option>)}</select></label><button className="button full" disabled={busy||!!lobby||!redId||!yellowId} onClick={()=>rpc("admin_create_lobby",{p_red_player:redId,p_yellow_player:yellowId})}>Create lobby</button>{lobby&&<small>Close the current lobby before creating another.</small>}</div><div className="aside-card"><h3>Contestant approvals</h3><p>New accounts are pending by default. Approve them in Supabase → Table Editor → profiles by setting <code>approved</code> to true.</p><button className="link" onClick={getApproved}>Refresh approved players ↻</button></div></div></section>}
  <section id="account" className="section"><div className="heading"><div><p className="eyebrow">JOIN THE TOURNAMENT</p><h2>Contestant account</h2></div></div>{session&&profile?<div className="account"><div><h3>Welcome, {profile.display_name}</h3><p>{approved?"Your account is approved. You can play when assigned to a lobby.":"Your account is pending approval. You can still spectate public matches."}</p></div><span>{approved?"APPROVED":"PENDING"}</span></div>:<div className="auth"><h3>{mode==="signin"?"Welcome back":"Apply to compete"}</h3><p>Spectating is public. An account is only needed to play.</p><form onSubmit={auth}>{mode==="signup"&&<label>Tournament display name<input required value={displayName} onChange={e=>setDisplayName(e.target.value)}/></label>}<label>Email<input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" minLength={8} required value={password} onChange={e=>setPassword(e.target.value)}/></label><button className="button full" disabled={busy}>{mode==="signin"?"Sign in":"Create account"}</button></form><button className="link" onClick={()=>setMode(mode==="signin"?"signup":"signin")}>{mode==="signin"?"Need an account? Apply here.":"Already applied? Sign in."}</button></div>}</section>
  <section className="section how"><p className="eyebrow">SIMPLE BY DESIGN</p><h2>Play fair. Have fun.</h2><div className="steps"><div><b>01</b><h3>Apply</h3><p>Create an account. The organizer approves contestants.</p></div><div><b>02</b><h3>Get assigned</h3><p>The admin opens one lobby and assigns both players.</p></div><div><b>03</b><h3>Drop four</h3><p>Take turns dropping pieces. Four in a row wins the game.</p></div></div></section>
  <footer><b>CRUMB CUP</b><span>Made for good games and good crumbs.</span></footer>
  {notice&&<div className="toast" role="status">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
  {!supabase&&<div className="warning">Setup needed: add your Supabase URL and anon key to .env.local, then run supabase/schema.sql.</div>}
 </main>
}
