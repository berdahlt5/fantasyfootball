/* Fantasy Assistant · Trophy Case. All awards are calculated from Sleeper's public league history. */
(() => {
"use strict";
const API = "https://api.sleeper.app/v1";
const num = v => Number.isFinite(Number(v)) ? Number(v) : 0;
const points = (r,k) => num(r?.settings?.[k])+num(r?.settings?.[k+"_decimal"])/100;
const pct = v => (100*v).toFixed(1)+"%";
const fixed = (v,n=1) => num(v).toFixed(n);
const esc = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const arr = v => Array.isArray(v)?v:[];
const average = xs => xs.length?xs.reduce((s,x)=>s+x,0)/xs.length:0;
const titles = {
  champion:["League Champion",0,"gold"],
  runnerup:["Runner-up",1,"silver"],
  third:["Third Place",2,"bronze"],
  improved:["Most Improved",3,"glass"],
  tank:["Tank Commander",4,"bronze"],
  under:["Underperformer",5,"silver"],
  mvp:["Player MVP",6,"gold"],
  rookieMvp:["Rookie of the Year",6,"glass"],
  owner:["Owner of the Year",7,"gold"],
  record:["All-Time Record",8,"glass"],
  playoff:["Playoff Performance",9,"gold"],
  allPoints:["All-Time Points Leader",10,"glass"],
  playerPoints:["All-Time Player Points",6,"gold"],
  seasonPoints:["Most Points in a Single Season",10,"glass"],
  weekPoints:["Most Points in a Single Week",11,"glass"],
  trader:["Best Trader",12,"glass"],
  bestTrade:["Best Trade",12,"glass"],
  worstTrade:["Worst Trade",5,"silver"],
  bestPick:["Best Draft Pick",13,"glass"],
  worstPick:["Worst Draft Pick",5,"silver"],
  toilet:["Toilet Bowl",0,"bronze"],
  rookieClass:["Best Rookie Draft Class",13,"gold"],
  seasonDrafter:["Best Drafter",13,"glass"],
  drafter:["All-Time Best Drafter",13,"glass"]
};
const regularWeeks = l => Math.max(0,Math.min(18,num(l.settings?.playoff_week_start||15)-1));
const ownerKey = r => r.owner_id?String(r.owner_id):null;
const rosterIdentity = (r,users) => {
 const u=users.find(x=>String(x.user_id)===String(r.owner_id))||{};
 return {id:String(r.roster_id),owner:ownerKey(r),name:u.metadata?.team_name||u.display_name||("Team "+r.roster_id),manager:u.display_name||"",avatar:u.avatar||null,rosterPlayers:arr(r.players).map(String),w:num(r.settings?.wins),l:num(r.settings?.losses),t:num(r.settings?.ties),pf:points(r,"fpts"),max:points(r,"ppts")};
};
function bracketInfo(rows) {
 const complete=rows.find(b=>num(b.p)===1&&b.w!=null&&b.l!=null);
 const qualified=new Set(rows.flatMap(b=>[b.t1,b.t2,b.w,b.l]).filter(x=>x!=null).map(String));
 const placements=new Map(),podium=new Map();
 if(complete){
  for(const b of rows){
   if(b.p!=null&&b.w!=null&&b.l!=null){
    placements.set(String(b.w),num(b.p));placements.set(String(b.l),num(b.p)+1);
    if(num(b.p)<=3)podium.set(num(b.p),String(b.w));
    if(num(b.p)===1)podium.set(2,String(b.l));
   }
  }
  // Some brackets lack dedicated placement games. Use the tied finishing place of the elimination round.
  const rounds=Math.max(...rows.map(b=>num(b.r)));
  for(const b of rows){if(b.l!=null&&!placements.has(String(b.l))&&num(b.r)>0&&b.p==null)placements.set(String(b.l),2**Math.max(0,rounds-num(b.r))+1);}
 }
 return {champion:complete?String(complete.w):null,qualified,placements,podium};
}
function makeContext(league,rosters,users,bracket){
 const teams=rosters.map(r=>rosterIdentity(r,users));
 teams.forEach(t=>{t.games=t.w+t.l+t.t;t.winp=t.games?(t.w+t.t*.5)/t.games:0;t.eff=t.max>0?Math.min(1,t.pf/t.max):null});
 const br=bracketInfo(bracket),last=regularWeeks(league);
 const end=String(league.status||"").toLowerCase();
 const completed=last>0&&(end==="complete"||end==="post_season"||teams.some(t=>t.games>=last));
 const through=completed?last:Math.min(last,Math.max(0,...teams.map(t=>t.games)));
 const playoffCount=num(league.settings?.playoff_teams);
 const byId=new Map(teams.map(t=>[t.id,t]));
 return {league,teams,br,bracket:arr(bracket),last,through,regularComplete:completed,playoffCount,byId,matchups:new Map(),tx:new Map(),matchupsOK:false,txOK:false};
}
function toiletBowlTeam(c){
 const rows=arr(c.losersBracket);
 if(!rows.length||!c.regularComplete||!c.br.champion)return null;
 const setting=c.league.settings?.playoff_type;
 const lossPath=rows.filter(b=>b.t1_from?.l!=null&&b.t2_from?.l!=null);
 if(!(String(setting)==="1"||(setting==null&&lossPath.length)))return null;
 const last=Math.max(...rows.map(b=>num(b.r))),finals=rows.filter(b=>num(b.r)===last);
 const deepest=lossPath.filter(b=>num(b.r)===last),placed=finals.filter(b=>num(b.p)===c.teams.length-1);
 const match=deepest.length===1?deepest[0]:placed.length===1?placed[0]:finals.length===1?finals[0]:null;
 return match&&match.w!=null&&match.l!=null&&String(match.w)!==String(match.l)?c.byId.get(String(match.l))||null:null;
}
function toiletAwards(c){const team=toiletBowlTeam(c);return team?[award("toilet",team,"Toilet Bowl · last place","")]:[];}
function podiumAwards(c) {
 if(!c.br.champion)return [];
 const keys={1:"champion",2:"runnerup",3:"third"};
 return [...c.br.podium].filter(([p,id])=>keys[p]&&c.byId.has(id)).map(([p,id])=>award(keys[p],c.byId.get(id),p===1?"League champion":p===2?"Championship finalist":"Third-place finish",""));
}
function award(type,team,stat,detail,extra={}) {return {type,team,stat,detail,...extra};}
function bestBy(teams,score,ascending=false){
 const sorted=teams.filter(t=>Number.isFinite(score(t))).slice().sort((a,b)=>(ascending?1:-1)*(score(a)-score(b))||b.winp-a.winp||b.pf-a.pf||a.name.localeCompare(b.name));
 return sorted[0]||null;
}
function rankScore(values,value) {
 if(values.length<2)return .5;
 return (values.filter(x=>x<value).length+.5*(values.filter(x=>x===value).length-1))/(values.length-1);
}
function calculateMVP(c,players){
 if(!c.matchupsOK||!c.through)return null;
 const season=new Map();
 for(const [,week] of c.matchups){
  const seen=new Map();
  for(const m of week){
   for(const [id,score] of Object.entries(m.players_points||{})){
    if(id==="0"||!Number.isFinite(Number(score))||/^[A-Z]{2,3}$/.test(id))continue;
    if(!seen.has(id)||num(score)>seen.get(id).pts)seen.set(id,{pts:num(score),team:String(m.roster_id)});
   }
  }
  for(const [id,x] of seen){if(!season.has(id))season.set(id,{id,points:0,owners:new Map()});
   const p=season.get(id);p.points+=x.pts;p.owners.set(x.team,(p.owners.get(x.team)||0)+x.pts);}
 }
 let p=[...season.values()].sort((a,b)=>b.points-a.points||a.id.localeCompare(b.id))[0];
 if(!p||p.points<=0)return null;
 const teamId=[...p.owners].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0]?.[0], team=c.byId.get(teamId);
 if(!team)return null;
 const player=players?.[p.id]||{};
 return award("mvp",team,fixed(p.points)+" pts",team.name,{playerId:p.id,playerName:player.full_name||[player.first_name,player.last_name].filter(Boolean).join(" ")||"Player "+p.id});
}
// Identify NFL rookies, not simply players selected in a fantasy rookie draft.
// Historical draft snapshots are preferred to a current experience estimate.
function playerRookieYears(contexts,players={},currentSeason=0){
 const exact=new Map(),snapshot=new Map(),firstScored=new Map();
 const history=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season));
 const officialYear=p=>{
  for(const x of [p?.rookie_year,p?.metadata?.rookie_year,p?.draft_year,p?.metadata?.draft_year]){
   if(x!=null&&x!==""&&Number.isInteger(Number(x))&&Number(x)>=1980&&Number(x)<=2100)return Number(x);
  }
  return null;
 };
 const experience=p=>{const v=p?.years_exp??p?.metadata?.years_exp;return v!=null&&v!==""&&Number.isInteger(Number(v))&&Number(v)>=0?Number(v):null;};
 const earliest=(map,id,year)=>{if(!map.has(id)||map.get(id)>year)map.set(id,year);};
 for(const c of history){
  const year=num(c.league.season);if(!year)continue;
  for(const {draft,picks} of arr(c.drafts)){
   const type=String(draft.settings?.player_type??draft.metadata?.player_type??"").toLowerCase();
   const rookiesOnly=["1","rookie","rookies","rookies_only"].includes(type);
   for(const p of arr(picks)){
    if(!p.player_id||p.is_keeper)continue;const id=String(p.player_id),m=p.metadata||{},known=officialYear(m),exp=experience(m);
    if(known!=null)earliest(exact,id,known);
    else if(exp===0||rookiesOnly&&exp==null)earliest(exact,id,year);
    else if(exp!=null)earliest(snapshot,id,year-exp);
   }
  }
  for(const [week,rows] of c.matchups||[]){
   if(num(week)<1||num(week)>c.through)continue;
   for(const m of arr(rows))for(const [id,pts] of Object.entries(m.players_points||{})){
    if(id!=="0"&&pts!=null&&pts!==""&&Number.isFinite(Number(pts))&&Number(pts)!==0)earliest(firstScored,id,year);
   }
  }
 }
 const referenceYear=num(currentSeason)||num(history.at(-1)?.league.season);
 return id=>{
  const p=players[id]||{},official=officialYear(p),exp=experience(p);
  const year=official??exact.get(id)??snapshot.get(id)??(referenceYear&&exp!=null?referenceYear-exp:null);
  // A player with earlier recorded production cannot be a rookie again.
  if(year==null||year<1980||firstScored.has(id)&&firstScored.get(id)<year)return null;
  return year;
 };
}
function rookieOfYearAwards(c,players={},currentSeason=0,contexts=[c]){
 if(!c.regularComplete||!c.matchupsOK||!c.through||!Object.keys(players).length)return [];
 const rookieYear=playerRookieYears(contexts,players,currentSeason),year=num(c.league.season),season=new Map();
 for(const [week,rows] of c.matchups){
  if(num(week)<1||num(week)>c.through)continue;
  const seen=new Map();
  for(const m of arr(rows)){
   if(!c.byId.has(String(m.roster_id)))continue;
   for(const [index,rawId] of arr(m.starters).entries()){
    const id=String(rawId||"0");
    if(id==="0"||/^[A-Z]{2,3}$/.test(id)||rookieYear(id)!==year)continue;
    const raw=m.players_points?.[id]??arr(m.starters_points)[index];
    if(raw==null||raw===""||!Number.isFinite(Number(raw)))continue;
    const entry={pts:Number(raw),team:String(m.roster_id)};
    if(!seen.has(id)||entry.pts>seen.get(id).pts)seen.set(id,entry);
   }
  }
  for(const [id,x] of seen){
   const p=season.get(id)||{id,total:0,teams:new Map(),starts:0};
   const team=p.teams.get(x.team)||{points:0,starts:0};
   p.total+=x.pts;p.starts++;team.points+=x.pts;team.starts++;p.teams.set(x.team,team);season.set(id,p);
  }
 }
 const sorted=[...season.values()].filter(p=>p.total>0).sort((a,b)=>b.total-a.total||a.id.localeCompare(b.id));
 if(!sorted.length)return [];
 const cents=p=>Math.round(p.total*100),best=cents(sorted[0]);
 return sorted.filter(p=>cents(p)===best).flatMap(p=>{
  const [teamId,credit]=[...p.teams].sort((a,b)=>b[1].points-a[1].points||b[1].starts-a[1].starts||a[0].localeCompare(b[0]))[0];
  const team=c.byId.get(teamId);if(!team)return [];
  const detail=team.name+" · "+(p.teams.size>1?fixed(credit.points,2)+" pts for this team":p.starts+" fantasy start"+(p.starts===1?"":"s"))+" · Regular season final";
  return [award("rookieMvp",team,fixed(p.total,2)+" starter pts",detail,{playerId:p.id,playerName:playerName(p.id,players)})];
 });
}
function calculateTransactionImpact(c) {
 const ledger=new Map(c.teams.map(t=>[t.id,{trade:0,waiver:0,trades:0,adds:0}]));
 if(!c.matchupsOK||!c.txOK)return ledger;
 const slots=arr(c.league.roster_positions).filter(x=>x!=="BN"&&x!=="IR"&&x!=="TAXI");
 const baselines=new Map();
 for(const [w,rows] of c.matchups){
  const bySlot=new Map();
  for(const m of rows){
   arr(m.starters).forEach((pid,i)=>{
    if(!pid||pid==="0")return;
    let slot=slots[i]||"FLEX";
    const score=num(m.players_points?.[pid]??m.starters_points?.[i]);
    if(!bySlot.has(slot))bySlot.set(slot,[]);
    bySlot.get(slot).push(score);
   });
  }
  baselines.set(w,new Map([...bySlot].map(([k,v])=>[k,average(v)])));
 }
 // Gather completed transactions, deduplicating records returned on multiple legs.
 const unique=new Map();
 for(const [w,txs] of c.tx)for(const tx of txs)if(tx.status==="complete")unique.set(String(tx.transaction_id||w+":"+tx.created+":"+JSON.stringify(tx.adds||{})),{...tx,week:num(tx.leg)||w});
 // Track the points produced after the transaction, while the recipient still holds the player.
 const impact=(id,recipient,after,waiver=false)=>{
  let total=0;
  for(let w=after+1;w<=c.through;w++){
   const m=arr(c.matchups.get(w)).find(r=>String(r.roster_id)===recipient);
   if(!m||!arr(m.players).includes(id))break;
   const ix=arr(m.starters).indexOf(id);
   if(ix>=0){let pts=num(m.players_points?.[id]??m.starters_points?.[ix]);if(waiver)pts-=baselines.get(w)?.get(slots[ix]||"FLEX")||0;total+=pts;}
  }
  return total;
 };
 for(const tx of unique.values()){
  if(tx.week>=c.through)continue;
  const adds=Object.entries(tx.adds||{}),drops=tx.drops||{};
  for(const [id,raw] of adds){
   const recipient=String(raw),dest=ledger.get(recipient);
   if(!dest)continue;
   if(tx.type==="trade"){
    const source=ledger.get(String(drops[id]));
    const received=impact(id,recipient,tx.week);
    dest.trade+=received;dest.trades++;
    if(source){source.trade-=received;source.trades++;}
   }else if(tx.type==="waiver"||tx.type==="free_agent"){
    dest.waiver+=impact(id,recipient,tx.week,true);dest.adds++;
   }
  }
 }
 return ledger;
}
function ownerAward(c) {
 if(!c.matchupsOK||!c.txOK||!c.through)return null;
 const ledger=calculateTransactionImpact(c),tradeVals=[...ledger.values()].map(x=>x.trade),waiverVals=[...ledger.values()].map(x=>x.waiver);
 const bb=!!num(c.league.settings?.best_ball);
 let scored=c.teams.filter(t=>t.games>0).map(t=>{
  const m=ledger.get(t.id),rank=c.br.placements.get(t.id);
  const playoff=c.br.champion?(rank!=null?1-(rank-1)/Math.max(1,c.teams.length-1):0):null;
  const components=[[.30,t.winp],[.15,rankScore(tradeVals,m.trade)],[.15,rankScore(waiverVals,m.waiver)]];
  if(playoff!=null)components.push([.20,playoff]);
  if(!bb&&t.eff!=null)components.push([.20,t.eff]);
  const total=components.reduce((s,x)=>s+x[0]*x[1],0)/components.reduce((s,x)=>s+x[0],0);
  return {...t,score:total,trade:m.trade,waiver:m.waiver,hasImpact:m.trade>0||m.waiver>0};
 }).filter(t=>t.hasImpact).sort((a,b)=>b.score-a.score||b.winp-a.winp||b.pf-a.pf);
 const t=scored[0];
 if(!t)return null;
 return award("owner",t,fixed(t.score*100,1)+"/100 score",t.w+"–"+t.l+(t.eff!=null&&!bb?" · "+pct(t.eff)+" efficiency":""));
}
function regularAwards(c,prior,players){
 if(!c.through)return [];
 const result=[];
 const tank=c.regularComplete&&!num(c.league.settings?.best_ball)&&bestBy(c.teams.filter(t=>t.games&&t.eff!=null&&t.eff<.75),t=>t.eff,true);
 if(tank)result.push(award("tank",tank,pct(tank.eff)+" efficiency",""));
 if(c.regularComplete&&prior?.regularComplete){
  const previous=new Map(prior.teams.filter(t=>t.owner&&t.games).map(t=>[t.owner,t]));
  const candidates=c.teams.filter(t=>t.owner&&t.games&&previous.has(t.owner)).map(t=>({...t,prior:previous.get(t.owner),delta:t.winp-previous.get(t.owner).winp})).filter(t=>t.delta>0.000001);
  const top=bestBy(candidates,t=>t.delta);
  if(top)result.push(award("improved",top,"+"+fixed(top.delta*100)+" pp win rate",top.prior.w+"–"+top.prior.l+" → "+top.w+"–"+top.l));
 }
 if(c.regularComplete&&c.br.qualified.size&&c.playoffCount){
  const sorted=c.teams.slice().sort((a,b)=>b.pf-a.pf);
  const cutoff=sorted[Math.min(c.playoffCount,sorted.length)-1]?.pf;
  if(cutoff!=null)for(const t of sorted.filter(t=>!c.br.qualified.has(t.id)&&t.pf>=cutoff))result.push(award("under",t,"#"+(sorted.findIndex(s=>s.pf===t.pf)+1)+" in scoring","Missed playoffs"));
 }
 let mvp=calculateMVP(c,players);if(mvp)result.push(mvp);
 let owner=ownerAward(c);if(owner)result.push(owner);
 // The award display intentionally places the positives first and the statistical lowlights last.
 const order=["owner","mvp","improved","under","tank"];
 return result.sort((a,b)=>order.indexOf(a.type)-order.indexOf(b.type));
}
function leagueRecordRankings(contexts) {
 const seasonScores=[],weekScores=[],traders=new Map();
 const sorted=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season));
 for(const c of sorted){
  const year=num(c.league.season);
  if(c.regularComplete){
   for(const t of c.teams){
    if(t.games&&Number.isFinite(t.pf))seasonScores.push({...t,year,score:t.pf});
    if(t.owner&&traders.has(t.owner))Object.assign(traders.get(t.owner),{name:t.name,avatar:t.avatar,manager:t.manager});
   }
  }
  // Weekly records use official lineup totals, including commissioner score overrides, not Max PF.
  if(c.matchupsOK)for(const [week,rows] of c.matchups){
   if(week>c.through)continue;
   for(const m of rows){
    const t=c.byId.get(String(m.roster_id)),raw=m.custom_points??m.points;
    if(t&&raw!=null&&raw!==""&&Number.isFinite(Number(raw)))weekScores.push({...t,year,week,score:Number(raw)});
   }
  }
  if(!c.regularComplete||!c.matchupsOK||!c.txOK)continue;
  const ledger=calculateTransactionImpact(c);
  for(const t of c.teams){
   if(!t.owner)continue;
   const m=ledger.get(t.id);
   if(!m||!t.games)continue;
   const v=traders.get(t.owner)||{...t,score:0,seasons:0,eligibleSeasons:0};
   v.name=t.name;v.avatar=t.avatar;v.manager=t.manager;
   v.score+=m.trade;v.seasons+=m.trades>0?1:0;v.eligibleSeasons++;traders.set(t.owner,v);
  }
 }
 const scoreOrder=(a,b)=>b.score-a.score||a.year-b.year||(a.week||0)-(b.week||0)||a.name.localeCompare(b.name);
 return {
  seasonPoints:seasonScores.sort(scoreOrder),
  weekPoints:weekScores.sort(scoreOrder),
  trader:[...traders.values()].sort((a,b)=>b.score-a.score||b.seasons-a.seasons||a.name.localeCompare(b.name))
 };
}
function rookieSelections(c,players={}){
 const picks=[],seen=new Set();
 if(!c.draftsOK)return picks;
 for(const {draft,picks:pool} of arr(c.drafts)){
  if(!isRookieDraft(c,draft,pool))continue;
  for(const p of arr(pool)){
   const id=String(p.player_id||"0"),owner=String(p.picked_by||c.byId.get(String(p.roster_id))?.owner||"");
   if(!owner||!num(p.pick_no)||p.is_keeper||!isSkillPlayer(id,players,p.metadata)||seen.has(id))continue;
   const team=c.teams.find(t=>t.owner===owner);
   if(!team)continue;
   seen.add(id);picks.push({id,owner,team,year:num(c.league.season)});
  }
 }
 return picks;
}
function rookieClassRankings(c,players={}){
 if(!c.regularComplete||!c.matchupsOK||!c.draftsOK)return [];
 const scores=timelineSeasonScores(c),totals=new Map();
 for(const p of rookieSelections(c,players)){
  const points=scores.get(p.id)||0;
  const t=totals.get(p.owner)||{...p.team,score:0,picks:0,best:0};
  t.score+=points;t.picks++;t.best=Math.max(t.best,points);totals.set(p.owner,t);
 }
 return [...totals.values()].sort((a,b)=>b.score-a.score||b.score/b.picks-a.score/a.picks||b.best-a.best||a.name.localeCompare(b.name));
}
function rookieDrafterAwards(c,players={}){
 const top=rookieClassRankings(c,players).slice().sort((a,b)=>b.score/b.picks-a.score/a.picks||b.score-a.score||b.best-a.best||a.name.localeCompare(b.name))[0];
 return top&&top.score>0?[award("seasonDrafter",top,fixed(top.score/top.picks,1)+" pts / pick",top.picks+" rookie pick"+(top.picks===1?"":"s")+" · "+fixed(top.score,1)+" total pts · Regular season final")]:[];
}
function rookieCareerRankings(contexts,players={}){
 const history=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season)),totals=new Map(),claimed=new Set(),active=[];
 for(const c of history){
  if(!c.regularComplete)continue;
  // Credit the original rookie selection, even if the player is later traded.
  if(c.draftsOK)for(const p of rookieSelections(c,players)){
   if(claimed.has(p.id))continue;
   claimed.add(p.id);active.push(p);
   const t=totals.get(p.owner)||{...p.team,score:0,picks:0,classes:new Set()};
   t.picks++;t.classes.add(p.year);totals.set(p.owner,t);
  }
  if(c.matchupsOK){
   const scores=timelineSeasonScores(c);
   for(const p of active)totals.get(p.owner).score+=scores.get(p.id)||0;
  }
  for(const t of c.teams){const v=totals.get(t.owner);if(v)Object.assign(v,{name:t.name,manager:t.manager,avatar:t.avatar});}
 }
 return [...totals.values()].map(t=>({...t,totalPoints:t.score,score:t.score/t.picks,seasons:t.classes.size})).sort((a,b)=>b.score-a.score||b.totalPoints-a.totalPoints||a.name.localeCompare(b.name));
}
function rookieClassAwards(c,players){
 const top=rookieClassRankings(c,players)[0];
 return top&&top.score>0?[award("rookieClass",top,fixed(top.score,1)+" rookie pts",top.picks+" pick"+(top.picks===1?"":"s")+" · Regular season final")]:[];
}
function careerRankings(contexts,players={}) {
 const totals=new Map();
 for(const c of contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season))){
  if(!c.regularComplete)continue;
  for(const t of c.teams){
   if(!t.owner||!t.games)continue;
   if(!totals.has(t.owner))totals.set(t.owner,{...t,w:0,l:0,t:0,games:0,pointsFor:0,finishes:[],titles:0,seasons:0});
   const v=totals.get(t.owner);v.name=t.name;v.manager=t.manager;v.avatar=t.avatar;
   v.w+=t.w;v.l+=t.l;v.t+=t.t;v.games+=t.games;v.pointsFor+=t.pf;v.seasons++;
   const rank=c.br.placements.get(t.id);
   if(c.br.champion&&rank!=null){v.finishes.push(rank);if(rank===1)v.titles++;}
  }
 }
 const rows=[...totals.values()];
 const record=rows.slice().sort((a,b)=>(b.w+.5*b.t)/b.games-(a.w+.5*a.t)/a.games||b.w-a.w||b.games-a.games||a.name.localeCompare(b.name));
 const playoff=rows.filter(t=>t.finishes.length).sort((a,b)=>average(a.finishes)-average(b.finishes)||b.titles-a.titles||b.finishes.length-a.finishes.length||a.name.localeCompare(b.name));
 return {record,playoff,allPoints:rows.slice().sort((a,b)=>b.pointsFor-a.pointsFor||a.name.localeCompare(b.name)),playerPoints:allTimePlayerRankings(contexts,players),drafter:rookieCareerRankings(contexts,players),playoffUnranked:record.filter(t=>!t.finishes.length),...leagueRecordRankings(contexts)};
}
function careerLeaders(contexts,rankings=careerRankings(contexts)){
 return {record:rankings.record[0],playoff:rankings.playoff[0],allPoints:rankings.allPoints[0],playerPoints:rankings.playerPoints[0],seasonPoints:rankings.seasonPoints[0],weekPoints:rankings.weekPoints[0],trader:rankings.trader.find(t=>t.score>0),drafter:rankings.drafter.find(t=>t.score>0)};
}
function bestPerFranchise(rows){
 const seen=new Set();
 return rows.filter(t=>{const key=t.owner||t.year+":"+t.id;if(seen.has(key))return false;seen.add(key);return true;});
}
// Count each player's regular-season score once per week.
function allTimePlayerRankings(contexts,players={}){
 const totals=new Map(),identities=new Map();
 for(const c of contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season))){
  const year=num(c.league.season);
  for(const t of c.teams)identities.set(t.owner||year+":"+t.id,t);
  if(!c.regularComplete||!c.matchupsOK)continue;
  for(const [week,rows] of c.matchups){
   if(week>c.through)continue;
   const seen=new Map();
   for(const m of rows){
    const team=c.byId.get(String(m.roster_id));if(!team)continue;
    for(const [id,raw] of Object.entries(m.players_points||{})){
     if(id==="0"||/^[A-Z]{2,3}$/.test(id)||raw==null||raw===""||!Number.isFinite(Number(raw)))continue;
     if(!seen.has(id)||num(raw)>seen.get(id).pts)seen.set(id,{pts:num(raw),owner:team.owner||year+":"+team.id});
    }
   }
   for(const [id,x] of seen){
    const v=totals.get(id)||{playerId:id,score:0,owners:new Map(),years:new Set()};
    v.score+=x.pts;v.years.add(year);v.owners.set(x.owner,(v.owners.get(x.owner)||0)+x.pts);totals.set(id,v);
   }
  }
 }
 return [...totals.values()].filter(v=>v.score>0).map(v=>{
  const key=[...v.owners].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))[0][0],team=identities.get(key);
  return {...team,score:v.score,playerId:v.playerId,playerName:playerName(v.playerId,players),seasons:v.years.size,teamName:team?.name||"Unknown franchise"};
 }).sort((a,b)=>b.score-a.score||a.playerName.localeCompare(b.playerName));
}
const tierNames=["Hall of Fame","Pro Bowl","Average","Practice Squad","Pee Wee League"];
function franchiseTiers(contexts){
 const rows=new Map();
 for(const c of contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season))){
  for(const t of c.teams){
   if(!t.owner)continue;
   const v=rows.get(t.owner)||{...t,w:0,l:0,t:0,games:0,pf:0,post:[],titles:0,seasons:0,playoffAppearances:0,deepRuns:0};
   v.name=t.name;v.manager=t.manager;v.avatar=t.avatar;rows.set(t.owner,v);
   if(!c.regularComplete||!t.games)continue;
   v.w+=t.w;v.l+=t.l;v.t+=t.t;v.games+=t.games;v.pf+=t.pf;v.seasons++;
   if(c.br.qualified.has(t.id)||c.br.placements.has(t.id))v.playoffAppearances++;
   if(c.br.champion){const rank=c.br.placements.get(t.id);if(rank===1)v.titles++;if(rank!=null&&rank<=3)v.deepRuns++;v.post.push(rank!=null?1-(rank-1)/Math.max(1,c.teams.length-1):0);}
  }
 }
 const scored=[...rows.values()].map(t=>{
  const win=t.games?(t.w+.5*t.t)/t.games:0,score=t.post.length ? .65*win+.35*average(t.post) : win;
  const tier=!t.games?null:t.titles>=2||(t.titles>=1&&t.post.length>=3&&win>=.65&&t.post.filter(p=>p>0).length>=2)?0:t.titles>=1||(t.playoffAppearances>=2&&t.playoffAppearances/Math.max(1,t.seasons)>=2/3&&(win>=.55||t.deepRuns>=1))?1:score>=.43||win>=.43?2:score>=.30||win>=.30?3:4;
  return {...t,score,tier,careerWinRate:win};
 }).sort((a,b)=>(a.tier??5)-(b.tier??5)||b.playoffAppearances-a.playoffAppearances||b.careerWinRate-a.careerWinRate||b.titles-a.titles||b.score-a.score||b.pf-a.pf||a.name.localeCompare(b.name));
 return scored.map((t,i)=>({...t,rank:i+1}));
}
function franchiseDirections(contexts){
 const c=contexts.slice().sort((a,b)=>num(b.league.season)-num(a.league.season)).find(c=>c.through>0);
 const result=new Map();if(!c)return result;
 const teams=c.teams.filter(t=>t.owner&&t.games),pf=teams.slice().sort((a,b)=>b.pf-a.pf),record=teams.slice().sort((a,b)=>b.winp-a.winp||b.pf-a.pf),cut=c.playoffCount||Math.ceil(teams.length/2);
 for(const t of teams){
  const pfRank=pf.findIndex(x=>x.owner===t.owner)+1,winRank=record.findIndex(x=>x.owner===t.owner)+1,qualified=c.regularComplete&&c.br.qualified.has(t.id);
  const label=(pfRank<=cut&&(winRank<=cut||qualified))?"Contender":(qualified||pfRank<=cut||winRank<=cut||(pfRank<=cut+1&&winRank<=cut+1))?"Borderline Contender":"Rebuilding";
  result.set(t.owner,{label,year:num(c.league.season),pfRank,winRank,style:label==="Contender"?"green":label==="Rebuilding"?"warn":"glass"});
 }
 return result;
}
function playerName(id,players,metadata){
 const p=players?.[String(id)]||{};
 return p.full_name||[p.first_name||metadata?.first_name,p.last_name||metadata?.last_name].filter(Boolean).join(" ")||"Player "+id;
}
function playerPosition(id,players={},metadata={}){
 const p=players?.[String(id)]||{};
 return String(metadata?.position||p.position||arr(p.fantasy_positions)[0]||"").toUpperCase();
}
function isSkillPlayer(id,players={},metadata={}){
 const key=String(id),pos=playerPosition(key,players,metadata);
 return key!=="0"&&!/^[A-Z]{2,3}$/.test(key)&&!["K","PK","P","DEF","DST","D/ST"].includes(pos);
}
function isRookieDraft(c,draft,picks){
 const type=String(draft.settings?.player_type??draft.metadata?.player_type??"").toLowerCase();
 const explicit=type==="1"||type==="rookie"||type==="rookies"||type==="rookies_only";
 const rounds=num(draft.settings?.rounds)||Math.max(0,...arr(picks).map(p=>num(p.round)));
 if(explicit)return rounds<=10;
 if(type==="2"||type.includes("veteran"))return false;
 return num(c.league.settings?.type)===2&&!!c.league.previous_league_id&&String(c.league.previous_league_id)!=="0"&&rounds>0&&rounds<=10;
}
function median(values){
 const xs=values.slice().sort((a,b)=>a-b),i=Math.floor(xs.length/2);
 return xs.length?(xs.length%2?xs[i]:(xs[i-1]+xs[i])/2):0;
}
// Position-specific replacement floors and empirical draft-round return estimates.
// Use a lower-quartile score among the actual starters rather than assigning fixed dynasty pick prices.
function buildTradeModel(contexts,players={}){
 const floors=new Map(),seasonValues=new Map(),rounds=new Map();
 for(const c of contexts){
  const weeks=new Map(),values=new Map();floors.set(c,weeks);seasonValues.set(c,values);
  if(!c.matchupsOK)continue;
  for(const [w,rows] of c.matchups){
   if(w>c.through)continue;
   const groups=new Map(),starts=[];
   for(const m of arr(rows))for(const [i,raw] of arr(m.starters).entries()){
    const id=String(raw);if(!isSkillPlayer(id,players))continue;
    const pos=playerPosition(id,players),v=m.players_points?.[id]??m.starters_points?.[i];if(v==null||!Number.isFinite(Number(v)))continue;
    if(pos){if(!groups.has(pos))groups.set(pos,[]);groups.get(pos).push(num(v));}
    starts.push({id,pos,points:num(v),roster:String(m.roster_id)});
   }
   const floor=new Map([...groups].map(([pos,scores])=>[pos,Math.max(0,scores.sort((a,b)=>a-b)[Math.floor((scores.length-1)*.25)]||0)]));weeks.set(w,floor);
   for(const x of starts){
    const key=x.roster+":"+x.id;
    values.set(key,(values.get(key)||0)+Math.max(0,x.points-(floor.get(x.pos)||0)));
   }
  }
  if(!c.regularComplete||!c.draftsOK)continue;
  for(const {draft,picks} of arr(c.drafts)){
   if(String(draft.type).toLowerCase()==="auction"||(num(c.league.settings?.type)===2&&!isRookieDraft(c,draft,picks)))continue;
   for(const p of arr(picks)){
    if(!p.player_id||p.is_keeper||num(p.round)<=0||!isSkillPlayer(p.player_id,players,p.metadata))continue;
    const team=c.teams.find(t=>t.owner===String(p.picked_by))||c.byId.get(String(p.roster_id));if(!team)continue;
    const round=num(p.round);if(!rounds.has(round))rounds.set(round,[]);
    rounds.get(round).push(values.get(team.id+":"+p.player_id)||0);
   }
  }
 }
 return {floors,pickEstimates:new Map([...rounds].filter(([,v])=>v.length>=4).map(([round,v])=>[round,median(v)]))};
}
function uniqueTransactions(c){
 const map=new Map();
 for(const [w,rows] of (c.historyTx||c.tx))for(const tx of arr(rows)){
  if(tx.status!=="complete")continue;
  const key=String(tx.transaction_id||w+":"+tx.created+":"+JSON.stringify(tx.adds||{}));
  map.set(key,{...tx,week:tx.leg!=null&&Number.isFinite(Number(tx.leg))?Number(tx.leg):w});
 }return [...map.values()];
}
// Actual production after acquisition, while the receiving owner retains the asset.
// Stop on the first observed absence; do not award production after release or resale.
function heldProduction(contexts,owner,player,year,afterWeek,model=null,players={}){
 let score=0,weeks=0,value=0;
 for(const c of contexts){
  const y=num(c.league.season);if(y<year)continue;
  const start=y===year?afterWeek+1:1;
  if(start>c.through)continue;
  if(!c.matchupsOK)return null;
  const team=c.teams.find(t=>t.owner===owner);
  if(!team)return weeks?{score,weeks,value}:null;
  for(let w=start;w<=c.through;w++){
   const m=arr(c.matchups.get(w)).find(x=>String(x.roster_id)===team.id);
   if(!m||!Array.isArray(m.players))return null;
   weeks++;
   if(!m.players.map(String).includes(player))return {score,weeks,value};
   const i=arr(m.starters).map(String).indexOf(player);
   if(i>=0){
    const pts=num(m.players_points?.[player]??m.starters_points?.[i]);score+=pts;
    if(isSkillPlayer(player,players))value+=Math.max(0,pts-(model?.floors.get(c)?.get(w)?.get(playerPosition(player,players))||0));
   }
  }
 }
 return weeks?{score,weeks,value}:null;
}
function resolvePickAsset(contexts,pick,receiver){
 const year=num(pick.season),ctx=contexts.find(c=>num(c.league.season)===year);
 if(!ctx?.draftsOK)return null;
 const found=[];
 for(const entry of ctx.drafts){
  const slot=Object.entries(entry.draft.slot_to_roster_id||{}).find(([,roster])=>String(roster)===String(pick.roster_id))?.[0];
  if(!slot)continue;
  for(const p of entry.picks){
   if(num(p.round)!==num(pick.round)||String(p.draft_slot)!==slot||!p.player_id)continue;
   const selected=p.picked_by?String(p.picked_by):ctx.byId.get(String(p.roster_id))?.owner;
   if(selected===receiver)found.push({id:String(p.player_id),year,metadata:p.metadata});
  }
 }
 return found.length===1?found[0]:null;
}
function ownerTradeGrades(contexts,owner,players={},model=buildTradeModel(contexts,players)){
 const sorted=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season));
 const results=[],partial=[],reputationDeals=[];let excluded=0,total=0,seasons=0,draftDeals=0,receivedPicks=0,receivedPlayers=0;
 for(const c of sorted){
  const fromYear=num(c.league.season),team=c.teams.find(t=>t.owner===owner);if(!team||!c.historyTxOK)continue;seasons++;
  for(const tx of uniqueTransactions(c)){
   if(tx.type!=="trade")continue;
   const involved=arr(tx.roster_ids).map(String).includes(team.id)||Object.values(tx.adds||{}).map(String).includes(team.id)||Object.values(tx.drops||{}).map(String).includes(team.id)||arr(tx.draft_picks).some(p=>[p.owner_id,p.previous_owner_id].map(String).includes(team.id));
   if(!involved)continue;total++;
   receivedPlayers+=Object.values(tx.adds||{}).filter(id=>String(id)===team.id).length;receivedPicks+=arr(tx.draft_picks).filter(p=>String(p.owner_id)===team.id).length;
   const assets=[],adds=tx.adds||{},drops=tx.drops||{},got=[],sent=[];
   const afterWeek=transactionTiming(tx,fromYear).week;
   let invalid=false,score=0,skillScore=0,observed=0,observedIn=0,observedOut=0,hasPick=false,valueIn=0,valueOut=0,estimatedIn=0,estimatedOut=0,pendingIn=0,pendingOut=0,unknownIn=0,unknownOut=0;
   const list=(to,name)=>{(String(to)===team.id?got:sent).push(name);};
   for(const [id,dest] of Object.entries(adds)){
    const to=String(dest),from=String(drops[id]??"");
    if(to!==team.id&&from!==team.id)continue;
    const name=playerName(id,players);list(to,name);
    if(!from||to===from){invalid=true;continue;}
    assets.push({id:String(id),to,from,year:fromYear,week:afterWeek});
   }
   for(const [id,from] of Object.entries(drops))if(String(from)===team.id&&adds[id]==null){invalid=true;sent.push(playerName(id,players));}
   for(const pick of arr(tx.draft_picks)){
    const to=String(pick.owner_id),from=String(pick.previous_owner_id);
    if(to!==team.id&&from!==team.id)continue;
    hasPick=true;
    const recipient=c.byId.get(to)?.owner,resolved=recipient?resolvePickAsset(sorted,pick,recipient):null;
    const label=pick.season+" R"+pick.round+" pick";
    if(!resolved){
     invalid=true;list(to,label);
     const estimate=model.pickEstimates.get(num(pick.round));
     if(to===team.id){pendingIn++;if(estimate!=null)estimatedIn+=estimate;else unknownIn++;}
     else{pendingOut++;if(estimate!=null)estimatedOut+=estimate;else unknownOut++;}
     continue;
    }
    list(to,playerName(resolved.id,players,resolved.metadata)+" ("+label+")");
    assets.push({id:resolved.id,to,from,year:resolved.year,week:resolved.year===fromYear?afterWeek:0});
   }
   if(hasPick)draftDeals++;
   for(const fee of arr(tx.waiver_budget))if([fee.sender,fee.receiver].map(String).includes(team.id)&&num(fee.amount)!==0){invalid=true;list(fee.receiver,"$"+num(fee.amount)+" FAAB");}
   for(const a of assets){
    const recipient=c.byId.get(a.to)?.owner;
    const prod=recipient?heldProduction(sorted,recipient,a.id,a.year,a.week,model,players):null;
    if(!prod){invalid=true;continue;}
    observed++;
    if(isSkillPlayer(a.id,players)){skillScore+=(a.to===team.id?1:-1)*prod.score;if(a.to===team.id){observedIn++;valueIn+=prod.value;}else{observedOut++;valueOut+=prod.value;}}
    score+=(a.to===team.id?1:-1)*prod.score;
   }
   if(!got.length||!sent.length){excluded++;continue;}
   const record={score,skillScore,year:fromYear,week:tx.week,got,sent,id:tx.transaction_id||"",partial:invalid,observedIn,observedOut,valueIn,valueOut,estimatedIn,estimatedOut,pendingIn,pendingOut,unknownIn,unknownOut};
   reputationDeals.push(record);
   if(!assets.length||!observed){excluded++;continue;}
   if(invalid){excluded++;partial.push(record);}
   else results.push(record);
  }
 }
 const order=(a,b)=>b.score-a.score||a.year-b.year||a.week-b.week||String(a.id).localeCompare(String(b.id));
 results.sort(order);partial.sort(order);
 // Show incomplete deals only as explicitly provisional player-return highlights.
 const best=results[0]?.score>0?results[0]:null,worst=results.at(-1)?.score<0?results.at(-1):null;
 const fallbackBest=partial[0]?.score>0?partial[0]:null,fallbackWorst=partial.at(-1)?.score<0?partial.at(-1):null;
 const displayBest=best||fallbackBest||(!results.length&&partial.length>1?partial[0]:null);
 const displayWorst=worst||fallbackWorst||(!results.length&&partial.length>1&&partial.at(-1)!==displayBest?partial.at(-1):null);
 return {best,worst,displayBest,displayWorst,results,partial,reputationDeals,graded:results.length,total,excluded,seasons,draftDeals,receivedPicks,receivedPlayers,wins:results.filter(r=>r.score>0).length,losses:results.filter(r=>r.score<0).length,net:results.reduce((sum,r)=>sum+r.score,0)};
}
// Grade a single transaction by positional value above replacement; unresolved picks use
// observed same-round history if available. Estimates are explicitly provisional.
function classifyTrade(r){
 if(!("valueIn" in r)){
  const score=num(r.score);
  if(r.partial&&!(r.observedIn>0&&r.observedOut>0))return "pending";
  return score>=15?"win":score<=-15?"loss":"even";
 }
 const hasIn=r.observedIn>0||r.pendingIn>r.unknownIn,hasOut=r.observedOut>0||r.pendingOut>r.unknownOut;
 if(!hasIn||!hasOut)return "pending";
 const got=r.valueIn+r.estimatedIn,sent=r.valueOut+r.estimatedOut,net=got-sent,scale=got+sent;
 // A pick with no empirical comparable may overturn a player-only result.
 if(r.unknownIn||r.unknownOut){
  if((net>0&&r.unknownOut>0)||(net<0&&r.unknownIn>0)){
   if(Math.abs(net)<50||Math.abs(net)/Math.max(1,scale)<.50)return "pending";
  }else if(Math.abs(net)<15)return "pending";
 }
 return net>=15&&net/Math.max(1,scale)>=.15?"win":net<=-15&&-net/Math.max(1,scale)>=.15?"loss":"even";
}
function tradeReputation(stats,leagueMedianRate=null){
 if(!stats.seasons)return {label:"—",style:"neutral",note:"Trade history unavailable"};
 const deals=Array.isArray(stats.reputationDeals)?stats.reputationDeals:[...arr(stats.results).map(r=>({...r,partial:false})),...arr(stats.partial).map(r=>({...r,partial:true}))];
 let win=0,even=0,loss=0,pending=0,provisional=0;
 for(const r of deals){
  const result=classifyTrade(r);
  if(result==="win")win++;else if(result==="loss")loss++;else if(result==="even")even++;else pending++;
  if(result!=="pending"&&r.partial)provisional++;
 }
 pending+=Math.max(0,stats.total-deals.length);
 const rate=stats.total/stats.seasons,leagueRate=leagueMedianRate==null?2:leagueMedianRate;
 const label=win>=2&&win>=even&&win>loss?"Master Fleecer":loss>=2&&loss>=even&&loss>win?"Fleece Magnet":(!stats.total||(rate<=1&&rate<Math.max(.75,leagueRate*.65)))?"Stingy":"Average";
 const tally=win+" W · "+even+" N · "+loss+" L";
 const info=[tally,pending?pending+" pending":"",provisional?provisional+" provisional":""].filter(Boolean).join(" · ");
 return {label,style:label==="Master Fleecer"?"gold":label==="Fleece Magnet"?"warn":label==="Stingy"?"neutral":"glass",note:label==="Stingy"?("Below league trade activity · "+info):info,win,even,loss,pending,provisional};
}
function tradePreference(stats){
 const n=stats.receivedPicks+stats.receivedPlayers;if(!n)return "—";
 const share=stats.receivedPicks/n;return share>=.60?"Picks":share<=.40?"Players":"Mixed";
}
function ownerDraftGrades(contexts,owner,players){
 const sorted=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season)),results=[];
 let eligible=0;
 for(const c of sorted){
  if(!c.regularComplete||!c.draftsOK)continue;
  const year=num(c.league.season),window=sorted.filter(x=>num(x.league.season)>=year&&x.regularComplete);
  if(!window.length||window.some(x=>!x.matchupsOK))continue;
  // Accumulate each player's actual rostered points once per week, regardless of later trades.
  const scores=new Map();
  for(const x of window)for(const [,rows] of x.matchups){
   const seen=new Map();
   for(const m of rows)for(const [id,raw] of Object.entries(m.players_points||{}))if(id!=="0"&&Number.isFinite(Number(raw))&&!seen.has(id))seen.set(id,num(raw));
   for(const [id,pts] of seen)scores.set(id,(scores.get(id)||0)+pts);
  }
  for(const {draft,picks} of c.drafts){
   if(String(draft.type).toLowerCase()==="auction"||!isRookieDraft(c,draft,picks))continue;
   const pool=picks.filter(p=>p.player_id&&num(p.pick_no)>0&&!p.is_keeper).sort((a,b)=>num(a.pick_no)-num(b.pick_no));
   for(const p of pool){
    const picker=p.picked_by?String(p.picked_by):c.byId.get(String(p.roster_id))?.owner;
    if(picker!==owner)continue;
    const nearest=pool.filter(q=>q!==p).sort((a,b)=>Math.abs(num(a.pick_no)-num(p.pick_no))-Math.abs(num(b.pick_no)-num(p.pick_no))||num(a.pick_no)-num(b.pick_no)).slice(0,6);
    if(nearest.length<2)continue;
    const value=(scores.get(String(p.player_id))||0)/window.length;
    const baseline=average(nearest.map(q=>(scores.get(String(q.player_id))||0)/window.length));
    const score=value-baseline;
    eligible++;
    results.push({score,year,pick:num(p.pick_no),round:num(p.round),slot:num(p.draft_slot),playerId:String(p.player_id),name:playerName(p.player_id,players,p.metadata),value,baseline});
   }
  }
 }
 results.sort((a,b)=>b.score-a.score||a.year-b.year||a.pick-b.pick);
 return {best:results[0]?.score>0?results[0]:null,worst:results.at(-1)?.score<0?results.at(-1):null,graded:eligible};
}
// Historical league groups are rooted using Sleeper's previous_league_id, never by matching a name.
function groupLeagues(leagues) {
 const map=new Map(leagues.map(l=>[String(l.league_id),l])),groups=new Map();
 const root=l=>{let current=l,seen=new Set();while(current.previous_league_id&&String(current.previous_league_id)!=="0"&&!seen.has(String(current.league_id))){seen.add(String(current.league_id));let p=map.get(String(current.previous_league_id));if(!p)return String(current.previous_league_id);current=p;}return String(current.league_id)};
 for(const l of map.values()){const key=root(l);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(l);}
 return [...groups].map(([id,ls])=>{ls.sort((a,b)=>num(b.season)-num(a.season));return {id,name:ls[0].name||"League "+id,seasons:ls}}).sort((a,b)=>num(b.seasons[0].season)-num(a.seasons[0].season)||a.name.localeCompare(b.name));
}
// The complete audit log is separate from the curated franchise timeline.
function franchiseTransactions(contexts,owner,players={}){
 const rows=[],keySet=new Set();
 for(const c of contexts){
  const year=num(c.league.season),team=c.teams.find(t=>t.owner===owner);
  if(!team)continue;
  const pickName=p=>[p.season,"Round "+p.round, c.byId.get(String(p.roster_id))?.name?"("+c.byId.get(String(p.roster_id)).name+" pick)":"pick"].filter(Boolean).join(" ");
  for(const tx of uniqueTransactions(c)){
   if(!["trade","waiver","free_agent"].includes(tx.type))continue;
   const received=Object.entries(tx.adds||{}).filter(([,dest])=>String(dest)===team.id).map(([id])=>playerName(id,players));
   const sent=Object.entries(tx.drops||{}).filter(([,dest])=>String(dest)===team.id).map(([id])=>playerName(id,players));
   const trade=tx.type==="trade";
   if(trade){
    for(const p of arr(tx.draft_picks)){
     if(String(p.owner_id)===team.id)received.push(pickName(p));
     if(String(p.previous_owner_id)===team.id)sent.push(pickName(p));
    }
    for(const a of arr(tx.waiver_budget)){
     if(String(a.receiver)===team.id)received.push("$"+num(a.amount)+" FAAB");
     if(String(a.sender)===team.id)sent.push("$"+num(a.amount)+" FAAB");
    }
   }
   if(!received.length&&!sent.length)continue;
   const key="tx:"+String(tx.transaction_id||year+":"+tx.type+":"+tx.created+":"+JSON.stringify(tx.adds||{})+":"+JSON.stringify(tx.drops||{}));
   if(keySet.has(key))continue;keySet.add(key);
   const timing=transactionTiming(tx,year);
   const cost=tx.settings?.waiver_bid;
   const partners=trade?arr(tx.roster_ids).map(id=>c.byId.get(String(id))).filter(t=>t&&t.id!==team.id).map(t=>t.name):[];
   rows.push({key,year,...timing,type:trade?"trade":"waiver",label:trade?"Trade":tx.type==="waiver"?"Waiver":"Free agent",received,sent,partners,cost:!trade&&cost!=null&&Number.isFinite(Number(cost))?num(cost):null});
  }
  for(const {draft,picks} of arr(c.drafts)){
   const rookie=isRookieDraft(c,draft,picks);
   const label=rookie?"Rookie draft":!c.league.previous_league_id||String(c.league.previous_league_id)==="0"?"Startup draft":"Supplemental draft";
   const timestamp=eventTimestamp(draft.start_time)||eventTimestamp(draft.last_picked);
   for(const p of arr(picks)){
    const picker=String(p.picked_by||c.byId.get(String(p.roster_id))?.owner||"");
    if(picker!==owner||!p.player_id||!num(p.pick_no)||p.is_keeper)continue;
    const key="draft:"+String(draft.draft_id||year+":"+timestamp)+":"+p.pick_no;
    if(keySet.has(key))continue;keySet.add(key);
    rows.push({key,year,type:"draft",label,received:[playerName(String(p.player_id),players,p.metadata)],sent:[],timestamp,order:-.5,pick:num(p.pick_no),round:num(p.round),pickDetail:"Round "+p.round+" · Pick "+p.pick_no,date:dateLabel(timestamp)});
   }
  }
 }
 return rows.sort((a,b)=>b.year-a.year||b.order-a.order||b.timestamp-a.timestamp||(b.pick||0)-(a.pick||0)||a.key.localeCompare(b.key));
}
function franchiseSeasonHistory(contexts,owner){
 return contexts.slice().sort((a,b)=>num(b.league.season)-num(a.league.season)).flatMap(c=>{
  const team=c.teams.find(t=>t.owner===owner);if(!team)return [];
  const rank=c.br.placements.get(team.id),qualified=c.br.qualified.has(team.id);
  const eliminated=arr(c.bracket).find(m=>String(m.l)===team.id&&m.w!=null&&(num(m.p)===1||m.p==null));
  let finish;
  if(!c.regularComplete)finish=team.games?"Regular season in progress":"Season not started";
  else if(rank!=null&&c.br.champion)finish=rank===1?"Champion":rank===2?"Runner-up":"#"+rank+" playoff finish";
  else if(eliminated)finish=num(eliminated.p)===1?"Runner-up":"Eliminated · Round "+num(eliminated.r);
  else if(qualified)finish=c.br.champion?"Playoff finish unavailable":"Playoffs · in progress";
  else if(c.br.qualified.size)finish="Missed playoffs";
  else finish="Playoff result unavailable";
  const toilet=toiletBowlTeam(c);if(toilet?.id===team.id)finish="Toilet Bowl · last place";
  return [{year:num(c.league.season),team,finish,rank,complete:c.regularComplete,qualified}];
 });
}
// Rivalries are owner-to-owner within one league lineage. The regular-season
// result comes from official matchup scores; postseason results use the bracket.
function franchiseRivalries(contexts){
 const history=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season));
 const latest=history.at(-1),active=new Map(arr(latest?.teams).filter(t=>t.owner).map(t=>[t.owner,t]));
 const pairs=new Map();
 const scoreOf=m=>{const raw=m?.custom_points??m?.points;return raw==null||raw===""||!Number.isFinite(Number(raw))?null:Number(raw);};
 const add=(c,a,b,{kind,winner,pointsA=null,pointsB=null,weight,week=null,round=null,lastWeek=null})=>{
  if(!a?.owner||!b?.owner||a.owner===b.owner)return;
  const ids=[a.owner,b.owner].sort(),key=JSON.stringify(ids),year=num(c.league.season);
  let x=pairs.get(key);
  if(!x){x={ids,games:0,regular:0,playoff:0,finals:0,close:0,veryClose:0,base:0,ties:0,meetings:[],wins:new Map(ids.map(id=>[id,0])),regularWins:new Map(ids.map(id=>[id,0])),playoffWins:new Map(ids.map(id=>[id,0])),regularTies:0,latest:0,years:new Set()};pairs.set(key,x);}
  x.games++;x.base+=weight;x.latest=Math.max(x.latest,year);x.years.add(year);
  if(kind==="regular")x.regular++;else{x.playoff++;if(kind==="championship")x.finals++;}
  if(pointsA!==null&&pointsB!==null){const margin=Math.abs(pointsA-pointsB);if(margin<=10)x.close++;if(margin<=5)x.veryClose++;}
  x.meetings.push({year,kind,winner,week,lastWeek,round,points:{[a.owner]:pointsA,[b.owner]:pointsB}});
  if(winner){x.wins.set(winner,x.wins.get(winner)+1);const ledger=kind==="regular"?x.regularWins:x.playoffWins;ledger.set(winner,ledger.get(winner)+1);}
  else {x.ties++;if(kind==="regular")x.regularTies++;}
 };
 for(const c of history){
  // Only completed regular-season weeks, and only one official two-team game per week.
  for(const [week,rows] of (c.matchups||[])){
   if(num(week)<1||num(week)>c.through)continue;
   const groups=new Map();
   for(const m of arr(rows)){if(m.matchup_id==null||String(m.matchup_id)==="0")continue;const key=String(m.matchup_id),group=groups.get(key)||new Map();group.set(String(m.roster_id),m);groups.set(key,group);}
   for(const match of groups.values()){
    const ms=[...match.values()];if(ms.length!==2)continue;
    const [m,n]=ms,a=c.byId.get(String(m.roster_id)),b=c.byId.get(String(n.roster_id)),pa=scoreOf(m),pb=scoreOf(n);
    if(pa===null||pb===null||!a?.owner||!b?.owner)continue;
    add(c,a,b,{kind:"regular",winner:pa===pb?null:pa>pb?a.owner:b.owner,pointsA:pa,pointsB:pb,weight:1,week:num(week)});
   }
  }
  // Only the championship (winners) bracket, not Toilet Bowl/consolation games;
  // multi-week playoff rounds count once using the recorded winner and loser.
  const seen=new Set();
  for(const m of arr(c.bracket)){
   if(m.w==null||m.l==null||String(m.w)===String(m.l))continue;
   const a=c.byId.get(String(m.w)),b=c.byId.get(String(m.l));
   if(!a?.owner||!b?.owner)continue;
   const key=JSON.stringify([m.r,m.m,m.p,...[String(m.w),String(m.l)].sort()]);
   if(seen.has(key))continue;seen.add(key);
   let pa=0,pb=0,observed=0;const playedWeeks=[];
   for(const [week,rows] of (c.postMatchups||[])){
    if(num(week)<=c.last)continue;
    const ma=arr(rows).find(r=>String(r.roster_id)===a.id),mb=arr(rows).find(r=>String(r.roster_id)===b.id);
    if(!ma||!mb||ma.matchup_id==null||String(ma.matchup_id)!==String(mb.matchup_id))continue;
    const sa=scoreOf(ma),sb=scoreOf(mb);if(sa===null||sb===null||(!sa&&!sb))continue;
    pa+=sa;pb+=sb;observed++;playedWeeks.push(num(week));
   }
   const title=num(m.p)===1,placement=m.p!=null&&num(m.p)>1;
   add(c,a,b,{kind:title?"championship":"playoff",winner:a.owner,pointsA:observed?pa:null,pointsB:observed?pb:null,weight:title?6:placement?2:4,week:playedWeeks.length?Math.min(...playedWeeks):null,lastWeek:playedWeeks.length?Math.max(...playedWeeks):null,round:num(m.r)||null});
  }
 }
 const results=new Map();
 for(const x of pairs.values()){
  if(x.games<2&&!x.playoff)continue;
  // A split series matters, but does not outweigh repeated playoff matchups.
  const balance=x.games>=2?(2*Math.min(...x.wins.values())+x.ties)/x.games:0;
  const score=x.base+x.close+x.veryClose+2*balance+Math.min(2,Math.max(0,x.years.size-1));
  if(score<5)continue;
  for(const owner of x.ids){
   const other=x.ids.find(id=>id!==owner),team=active.get(other);if(!team)continue;
   const rec={team,score,games:x.games,regular:x.regular,playoff:x.playoff,finals:x.finals,close:x.close,w:x.wins.get(owner),l:x.wins.get(other),t:x.ties,regularW:x.regularWins.get(owner),regularL:x.regularWins.get(other),regularT:x.regularTies,playoffW:x.playoffWins.get(owner),playoffL:x.playoffWins.get(other),years:x.years.size,latest:x.latest,meetings:x.meetings.map(m=>({year:m.year,kind:m.kind,week:m.week,lastWeek:m.lastWeek,round:m.round,result:m.winner===null?"T":m.winner===owner?"W":"L",pointsFor:m.points[owner],pointsAgainst:m.points[other]})).sort((a,b)=>b.year-a.year||(a.kind==="regular"?1:0)-(b.kind==="regular"?1:0)||(b.week||0)-(a.week||0)||(b.round||0)-(a.round||0))};
   if(!results.has(owner))results.set(owner,[]);results.get(owner).push(rec);
  }
 }
 for(const [owner,list] of results)results.set(owner,list.sort((a,b)=>b.score-a.score||b.playoff-a.playoff||b.finals-a.finals||b.close-a.close||b.games-a.games||b.latest-a.latest||a.team.name.localeCompare(b.team.name)));
 return results;
}
const Core={rookieDrafterAwards,rookieOfYearAwards,playerRookieYears,franchiseRivalries,franchiseTransactions,franchiseSeasonHistory,rookieSelections,rookieClassRankings,rookieCareerRankings,rookieClassAwards,makeContext,regularAwards,podiumAwards,careerLeaders,careerRankings,bestPerFranchise,franchiseTiers,franchiseDirections,franchiseTimeline,allTimePlayerRankings,ownerTradeGrades,tradeReputation,classifyTrade,buildTradeModel,isRookieDraft,isSkillPlayer,tradePreference,ownerDraftGrades,heldProduction,calculateTransactionImpact,groupLeagues,bracketInfo};
if(typeof module!=="undefined"&&module.exports)module.exports=Core;
if(typeof document==="undefined")return;
const $=id=>document.getElementById(id),form=$("trophyForm"),username=$("trophyUsername"),select=$("trophyLeague"),content=$("trophyContent"),progress=$("trophyProgress"),status=$("trophyStatus"),error=$("trophyError");
const ownerSelect=$("trophyOwner");
const flippedCards=new Set();
const profileView={type:"all",year:"all",limit:30,open:true};
const state={mode:document.body.dataset.clubhousePage==="profile"?"profile":document.body.dataset.clubhousePage==="suite"?"suite":"league",ownerId:null,requestedOwner:null,user:null,groups:[],groupId:null,contexts:new Map(),jobs:new Map(),errors:new Map(),players:{},generation:0,loading:false,discoveryWarnings:0,playerSeason:0};
let pending=[],active=0;
function queued(task){return new Promise((resolve,reject)=>{pending.push({task,resolve,reject});pump();})}
function pump(){while(active<8&&pending.length){const item=pending.shift();active++;Promise.resolve().then(item.task).then(item.resolve,item.reject).finally(()=>{active--;pump()});}}
const cache=new Map();
function get(path){
 const url=API+path;
 if(cache.has(url))return cache.get(url);
 const promise=queued(async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),16000);try{const r=await fetch(url,{signal:controller.signal});if(!r.ok)throw Error("Sleeper "+r.status+" ("+path+")");return await r.json();}finally{clearTimeout(timer)}});
 cache.set(url,promise);promise.catch(()=>cache.delete(url));return promise;
}
async function optional(path){try{return await get(path)}catch(e){return null}}
const pathFor=(l,x)=>"/league/"+encodeURIComponent(l.league_id)+"/"+x;
function currentContexts(g){return g.seasons.map(l=>state.contexts.get(String(l.league_id))).filter(Boolean);}
function isCurrent(gen){return state.generation===gen;}
function message(text){progress.textContent=text;progress.hidden=!text}
function setError(text){error.textContent=text;error.hidden=!text}
function avatar(t,playerId){
 let url=playerId?"https://sleepercdn.com/content/nfl/players/thumb/"+encodeURIComponent(playerId)+".jpg":t?.avatar?"https://sleepercdn.com/avatars/thumbs/"+encodeURIComponent(t.avatar):"";
 let initial=playerId?"P":String(t?.name||"?").trim().charAt(0).toUpperCase();
 return '<span class="tc-avatar">'+(url?'<img src="'+esc(url)+'" alt="" loading="lazy" data-fallback="'+esc(initial)+'">':esc(initial))+"</span>";
}
function icon(type){
 if(type==="rookieClass"||type==="drafter"||type==="seasonDrafter")return '<span class="tc-icon tc-draft-icon '+(type==="rookieClass"?"gold":"glass")+'" aria-hidden="true"><img src="./rookie-draft.svg" alt=""></span>';
 if(type==="toilet")return '<span class="tc-icon tc-toilet-icon" aria-hidden="true"><img src="./toilet-bowl.svg" alt=""></span>';
 const [,index,style]=titles[type];
 return '<span class="tc-icon '+style+'" aria-hidden="true"><span class="tc-art" style="--art-x:'+((index%4)*100/3)+'%;--art-y:'+(Math.floor(index/4)*100/3)+'%"></span></span>';
}
function winnerMarkup(a){
 const name=a.playerName||a.team.name;
 return '<div class="tc-winner">'+avatar(a.team,a.playerId)+'<strong>'+esc(name)+'</strong></div><div class="tc-award-stat">'+esc(a.stat)+'</div>'+(a.detail?'<div class="tc-award-detail">'+esc(a.detail)+'</div>':'');
}
function cardMarkup(awards){
 return '<article class="tc-award"><div class="tc-award-head">'+icon(awards[0].type)+'<div class="tc-award-name">'+esc(titles[awards[0].type][0])+'</div></div><div class="tc-award-winners">'+awards.map(a=>'<div>'+winnerMarkup(a)+'</div>').join("")+'</div></article>';
}
function groupedCards(awards){
 const groups=new Map();for(const a of awards){if(!groups.has(a.type))groups.set(a.type,[]);groups.get(a.type).push(a);}
 return [...groups.values()].map(cardMarkup).join("");
}
function awardsFor(c,g) {
 const prev=g.seasons.find(l=>num(l.season)===num(c.league.season)-1);
 return [...regularAwards(c,prev?state.contexts.get(String(prev.league_id)):null,state.players),...rookieOfYearAwards(c,state.players,state.playerSeason,currentContexts(g)),...rookieClassAwards(c,state.players),...rookieDrafterAwards(c,state.players),...toiletAwards(c)];
}
const leaderLabels={record:"Best all-time record",playoff:"Best average playoff finish",allPoints:titles.allPoints[0],playerPoints:titles.playerPoints[0],seasonPoints:titles.seasonPoints[0],weekPoints:titles.weekPoints[0],trader:titles.trader[0],drafter:titles.drafter[0]};
const leaderTypes=Object.keys(leaderLabels);
const leaderNotes={
 record:"Career regular-season win percentage; ties are half a win.",
 playoff:"Average finish across completed playoff appearances. Teams without a completed appearance are unranked.",
 allPoints:"Cumulative actual lineup points across completed regular seasons.",
 playerPoints:"Cumulative rostered player points (including bench points), counted once per week in completed regular seasons. The credited franchise rostered the most of those points.",
 seasonPoints:"Actual regular-season points for, from completed regular seasons.",
 weekPoints:"Actual lineup points in a played regular-season week.",
 drafter:"Career regular-season fantasy points of original rookie selections divided by the number of rookie picks made. Includes recorded bench points and production after trades. Startup drafts excluded; repeated picks of the same player are credited once. Ties favor total points.",
 trader:"Cumulative net starter points gained through trades, across completed regular seasons with usable transaction history. Future pick value is not included."
};
function leaderDetails(type,t){
 if(type==="record")return {stat:pct((t.w+.5*t.t)/t.games),note:t.w+"–"+t.l+(t.t?"–"+t.t:"")+" · "+t.seasons+" season"+(t.seasons===1?"":"s"),unit:"Win rate"};
 if(type==="playoff"){
  if(!t.finishes.length)return {stat:"—",note:"No completed playoff appearance",unit:"Avg. place"};
  return {stat:fixed(average(t.finishes),2),note:t.finishes.length+" playoff appearance"+(t.finishes.length===1?"":"s")+" · "+t.titles+" title"+(t.titles===1?"":"s"),unit:"Avg. place"};
 }
 return extraLeaderDetails(type,t);
}
function extraLeaderDetails(type,t){
 if(type==="drafter")return {stat:fixed(t.score,1),note:t.picks+" rookie pick"+(t.picks===1?"":"s")+" · "+fixed(t.totalPoints,1)+" total pts",unit:"Career pts / pick"};
 if(type==="allPoints")return {stat:fixed(t.pointsFor,2),note:t.seasons+" completed season"+(t.seasons===1?"":"s"),unit:"Fantasy pts"};
 if(type==="playerPoints")return {stat:fixed(t.score,2),note:t.teamName+" · "+t.seasons+" season"+(t.seasons===1?"":"s"),unit:"Fantasy pts"};
 if(type==="seasonPoints")return {stat:fixed(t.score,2),note:String(t.year)+" regular season",unit:"Fantasy pts"};
 if(type==="weekPoints")return {stat:fixed(t.score,2),note:t.year+" · Week "+t.week,unit:"Fantasy pts"};
 return {stat:(t.score>0?"+":"")+fixed(t.score,1),note:t.seasons?t.seasons+" season"+(t.seasons===1?"":"s")+" with trades":"No graded trades",unit:"Net starter pts"};
}
function leaderMarkup(type,t){
 const label=leaderLabels[type],details=t?leaderDetails(type,t):null;
 const missing=type==="trader"?"No positive trade impact recorded":"Not available yet";
 return '<button type="button" class="tc-leader tc-glass tc-leader-button" data-leader="'+type+'" aria-haspopup="dialog" aria-label="View '+esc(label)+' rankings">'+icon(type)+'<span class="tc-leader-copy"><span class="tc-kicker">'+esc(label)+'</span><span class="tc-leader-name">'+esc((type==="playerPoints"?t?.playerName:t?.name)||missing)+'</span>'+(details?'<span class="tc-sub">'+esc(details.note)+'</span>':'')+'</span>'+(details?'<span class="tc-leader-stat">'+esc(details.stat)+'<small>'+esc(details.unit)+'</small></span>':'')+'<span class="tc-rank-cue">View rankings <span aria-hidden="true">›</span></span></button>';
}
const dialog=$("trophyRankDialog"),rankTitle=$("trophyRankTitle"),rankLeague=$("trophyRankLeague"),rankNotes=$("trophyRankNotes"),rankList=$("trophyRankList"),rankSwitch=$("trophyRankSwitch"),rankSummary=$("trophyRankSummary");
let rankingSelection=null;
function rankingsHtml(type,rows,unranked){
 const entry=(t,i,unranked=false)=>{
  const d=leaderDetails(type,t);
  return '<tr'+(!unranked&&i===0?' class="tc-rank-first"':'')+'><td class="tc-rank-position">'+(unranked?"—":i+1)+'</td><td><div class="tc-rank-team">'+avatar(t,type==="playerPoints"?t.playerId:null)+'<div><strong>'+esc(type==="playerPoints"?t.playerName:t.name)+'</strong><span>'+esc(d.note)+'</span></div></div></td><td class="tc-rank-value">'+esc(d.stat)+'<small>'+esc(d.unit)+'</small></td></tr>';
 };
 return '<table class="tc-rank-table"><thead><tr><th scope="col">Rank</th><th scope="col">'+(type==="playerPoints"?"Player / franchise":"Team / owner")+'</th><th scope="col">Result</th></tr></thead><tbody>'+rows.map((t,i)=>entry(t,i)).join("")+unranked.map(t=>entry(t,0,true)).join("")+'</tbody></table>';
}
function renderRankDialog(){
 if(!rankingSelection||!dialog.open)return;
 const g=state.groups.find(g=>g.id===rankingSelection.groupId);
 if(!g)return;
 const type=rankingSelection.type,contexts=currentContexts(g),rankings=careerRankings(contexts,state.players),scoring=type==="seasonPoints"||type==="weekPoints";
 const all=rankings[type],rows=scoring&&!rankingSelection.all?bestPerFranchise(all):all,unranked=type==="playoff"?rankings.playoffUnranked:[];
 rankTitle.textContent=leaderLabels[type];
 rankLeague.textContent=g.name;
 rankNotes.textContent=leaderNotes[type];
 rankSwitch.hidden=!scoring;
 [...rankSwitch.querySelectorAll("button")].forEach(b=>b.setAttribute("aria-pressed",String((b.dataset.scope==="all")===rankingSelection.all)));
 const incomplete=g.seasons.some(l=>!state.contexts.has(String(l.league_id)))||contexts.some(c=>c.through&&(!c.matchupsOK||(c.regularComplete&&(!c.txOK||!c.draftsOK))));
 rankSummary.textContent=rows.length+" "+(type==="playerPoints"?"ranked players":scoring&&rankingSelection.all?"recorded results":"ranked franchises")+(unranked.length?" · "+unranked.length+" unranked":"")+(incomplete?" · Available history only":"");
 let scroll=rankList.scrollTop;
 rankList.innerHTML=rows.length||unranked.length?rankingsHtml(type,rows,unranked):'<div class="tc-empty">No ranking data available yet.</div>';
 rankList.scrollTop=scroll;
}
function openRankDialog(type){
 if(!leaderTypes.includes(type)||!state.groupId)return;
 rankingSelection={type,groupId:state.groupId,all:false};
 dialog.showModal();
 renderRankDialog();rankList.scrollTop=0;$("trophyRankClose").focus();
}
function seasonMarkup(c,g){
 const champ=c.byId.get(c.br.champion),year=esc(c.league.season),awards=awardsFor(c,g),final=!!champ;
 let podium=podiumAwards(c).filter(a=>a.type!=="champion");
 let banner='<div class="tc-banner'+(final?'':' pending')+'"><div><div class="tc-yearline"><span class="tc-yearnum">'+year+'</span><span>'+esc(c.league.name||g.name)+'</span></div><div class="tc-champion">'+(champ?avatar(champ):'')+'<div><h3>'+esc(champ?.name||"Champion to be crowned")+'</h3><div class="tc-champion-meta">'+(champ?'League Champion · '+esc(champ.manager||champ.name)+' · '+champ.w+'–'+champ.l+(champ.t?'–'+champ.t:''):c.league.status==="complete"?"Championship result unavailable":"Season in progress")+'</div></div></div>'+(podium.length?'<div class="tc-podium">'+podium.map(a=>'<span class="tc-podium-item">'+icon(a.type)+esc(titles[a.type][0])+': <strong>'+esc(a.team.name)+'</strong></span>').join('')+'</div>':'')+'</div><div class="tc-trophy" aria-hidden="true">'+icon("champion")+'</div></div>';
 const omissions=[];
 if(c.through&&!c.matchupsOK)omissions.push("Weekly matchup data unavailable; Player MVP and Owner of the Year withheld.");
 if(c.through&&!c.txOK)omissions.push("Transaction history incomplete; Owner of the Year withheld.");
 return '<article class="tc-year tc-glass">'+banner+'<div class="tc-year-body"><div class="tc-year-meta"><h3>Season awards</h3><span>'+(!c.through?"No games recorded":final?"Final · "+c.through+" regular-season weeks":"Provisional · "+c.through+" regular-season weeks")+'</span></div>'+(awards.length?'<div class="tc-awards">'+groupedCards(awards)+'</div>':'<div class="tc-empty">No awards available for this season yet.</div>')+(omissions.length?'<div class="tc-sub">'+esc(omissions.join(" "))+'</div>':'')+'</div></article>';
}
function leagueMarkup(g){
 const contexts=currentContexts(g),leaders=careerLeaders(contexts,careerRankings(contexts,state.players));
 const incomplete=g.seasons.some(l=>!state.contexts.has(String(l.league_id)))||contexts.some(c=>c.through&&(!c.matchupsOK||(c.regularComplete&&(!c.txOK||!c.draftsOK))));
 return '<section class="tc-section"><div class="tc-heading"><div><h2>Franchise leaders</h2><p>'+esc(g.name)+' · '+contexts.filter(c=>c.regularComplete).length+' completed regular season(s) loaded</p></div></div><div class="tc-leaders tc-record-leaders tc-career-leaders">'+["record","allPoints","playoff","drafter"].map(type=>leaderMarkup(type,leaders[type])).join("")+'</div><div class="tc-leaders tc-record-leaders tc-scoring-leaders">'+["playerPoints","seasonPoints","weekPoints","trader"].map(type=>leaderMarkup(type,leaders[type])).join("")+'</div>'+(incomplete?'<p class="tc-sub">Records reflect available history; weekly or trade data may still be loading or incomplete.</p>':'')+'</section><section class="tc-section"><div class="tc-heading"><div><h2>League champions &amp; awards</h2><p>Newest season first</p></div></div><div class="tc-years">'+g.seasons.map(l=>{let ctx=state.contexts.get(String(l.league_id));return ctx?seasonMarkup(ctx,g):'<div class="tc-empty">'+esc(l.season)+' · '+(state.errors.has(String(l.league_id))?"History unavailable. Reload to retry.":"Loading season…")+'</div>'}).join("")+'</div></section>';
}
function repBadge(reputation){return '<span class="tc-reputation tc-rep-'+reputation.style+'">'+esc(reputation.label)+'</span>';}
// A timeline is ordered by fantasy season, then by NFL week / offseason date.
function eventTimestamp(value){
 const n=Number(value);if(!Number.isFinite(n)||n<=0)return 0;
 return n<1e12?n*1000:n;
}
function dateLabel(timestamp){
 return timestamp?new Intl.DateTimeFormat("en-US",{month:"short",day:"numeric",year:"numeric",timeZone:"America/New_York"}).format(new Date(timestamp)):"";
}
function transactionTiming(tx,year){
 const timestamp=eventTimestamp(tx.status_updated)||eventTimestamp(tx.created);
 const date=timestamp?new Date(timestamp):null;
 const off=tx.week<=0||(date&&date.getUTCFullYear()===year&&date.getUTCMonth()<=7);
 const week=off?0:Math.max(1,num(tx.week));
 return {order:week?week+.1:-.5,timestamp,label:[dateLabel(timestamp),week?"Week "+week:"Offseason"].filter(Boolean).join(" · "),week};
}
function timelineSeasonScores(c){
 const scores=new Map();
 if(!c.matchupsOK)return scores;
 for(const [week,rows] of c.matchups){
  if(week>c.through)continue;
  const seen=new Map();
  for(const m of arr(rows))for(const [id,raw] of Object.entries(m.players_points||{})){
   if(id==="0"||/^[A-Z]{2,3}$/.test(id)||raw==null||!Number.isFinite(Number(raw)))continue;
   if(!seen.has(id)||num(raw)>seen.get(id))seen.set(id,num(raw));
  }
  for(const [id,value] of seen)scores.set(id,(scores.get(id)||0)+value);
 }
 return scores;
}
function pickupProduction(contexts,owner,id,year,afterWeek){
 let points=0,starterPoints=0,starts=0,peak=0,observed=0;
 const bySeason=[];
 seasonLoop:for(const c of contexts){
  const y=num(c.league.season);if(y<year)continue;
  const first=y===year?Math.max(1,afterWeek+1):1;if(first>c.through)continue;
  if(!c.matchupsOK)break;
  const team=c.teams.find(t=>t.owner===owner);if(!team)break;
  const season={year:y,points:0,starterPoints:0,starts:0,peak:0,observed:0};bySeason.push(season);
  for(let w=first;w<=c.through;w++){
   const match=arr(c.matchups.get(w)).find(m=>String(m.roster_id)===team.id);
   if(!match||!arr(match.players).map(String).includes(id))break seasonLoop;
   const value=match.players_points?.[id];if(value==null||!Number.isFinite(Number(value)))continue;
   const pts=num(value),started=arr(match.starters).map(String).includes(id);
   observed++;season.observed++;points+=pts;season.points+=pts;
   if(started){starts++;season.starts++;starterPoints+=pts;season.starterPoints+=pts;peak=Math.max(peak,pts);season.peak=Math.max(season.peak,pts);}
  }
 }
 return {points,starterPoints,starts,peak,observed,bySeason:bySeason.filter(s=>s.observed)};
}
function sortTimelineEvents(a,b){return a.order-b.order||((a.timestamp||0)&&(b.timestamp||0)?a.timestamp-b.timestamp:0)||(a.sequence??0)-(b.sequence??0);}
function franchiseTimeline(contexts,owner,players={}){
 const history=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season)),grades=ownerTradeGrades(history,owner,players),seasons=[];
 for(let i=0;i<history.length;i++){
  const c=history[i],year=num(c.league.season),team=c.teams.find(t=>t.owner===owner);if(!team)continue;
  const prior=history[i-1],wasHere=prior?.teams.some(t=>t.owner===owner),events=[];
  const add=(kind,title,detail,timing={})=>events.push({kind,title,detail,order:timing.order??-2,timestamp:timing.timestamp||0,label:timing.label||"",sequence:timing.sequence??events.length,sentiment:timing.sentiment||"neutral"});
  if(!wasHere){
   const adjacent=prior&&num(prior.league.season)===year-1&&String(c.league.previous_league_id)===String(prior.league.league_id);
   const former=adjacent?prior.teams.find(t=>t.id===team.id&&t.owner&&t.owner!==owner):null;
   const oldPlayers=new Set(former?.rosterPlayers||[]),overlap=(team.rosterPlayers||[]).filter(id=>oldPlayers.has(id)).length;
   const sameRoster=former&&overlap>=4&&overlap>=.35*Math.min(oldPlayers.size,team.rosterPlayers.length);
   if(sameRoster)add("ownership","Likely franchise takeover","Previous season's roster was managed by "+former.name+". Roster continuity suggests a takeover.");
   else if(!prior&&!c.league.previous_league_id)add("ownership","League's first season","Recorded as an owner in the inaugural league season.");
   else add("ownership","Owner first recorded",adjacent?"Newly recorded in this season; exact takeover date unavailable.":"First available appearance in league history.");
  }
  // Rookie/supplemental drafts only, grouped as a single milestone with every skill-player pick.
  const seasonScores=timelineSeasonScores(c);
  for(const {draft,picks} of arr(c.drafts)){
   if(!isRookieDraft(c,draft,picks))continue;
   const pool=arr(picks).filter(p=>p.player_id&&num(p.pick_no)>0&&!p.is_keeper&&isSkillPlayer(p.player_id,players,p.metadata));
   const selected=pool.filter(p=>(p.picked_by?String(p.picked_by):c.byId.get(String(p.roster_id))?.owner)===owner).sort((a,b)=>num(a.pick_no)-num(b.pick_no));
   if(!selected.length)continue;
   const sortedScores=pool.map(p=>seasonScores.get(String(p.player_id))||0).sort((a,b)=>b-a);
   const threshold=Math.max(50,sortedScores[Math.max(0,Math.ceil(sortedScores.length*.25)-1)]||0);
   const timestamp=eventTimestamp(draft.start_time)||eventTimestamp(draft.last_picked);
   const details=selected.map(p=>"R"+p.round+" · Pick "+p.pick_no+" — "+playerName(p.player_id,players,p.metadata)).join("\n");
   add("draft","Rookie draft · "+selected.length+" pick"+(selected.length===1?"":"s"),details,{order:-.5,timestamp,label:[dateLabel(timestamp),"Draft"].filter(Boolean).join(" · "),sentiment:c.matchupsOK&&selected.some(p=>(seasonScores.get(String(p.player_id))||0)>=threshold)?"positive":"neutral"});
  }
  // Rank notable transactions for display, then restore their chronological sequence.
  const transactions=uniqueTransactions(c).map((tx,sequence)=>({...tx,timing:{...transactionTiming(tx,year),sequence}})).sort((a,b)=>sortTimelineEvents(a.timing,b.timing));
  const trades=[];
  for(const tx of transactions){
   if(tx.type!=="trade")continue;
   const got=[],sent=[];let first=false;
   for(const [id,dest] of Object.entries(tx.adds||{})){if(!isSkillPlayer(id,players))continue;if(String(dest)===team.id)got.push(playerName(id,players));else if(String(tx.drops?.[id])===team.id)sent.push(playerName(id,players));}
   for(const pick of arr(tx.draft_picks)){
    const name=pick.season+" R"+pick.round+" pick";
    if(String(pick.owner_id)===team.id){got.push(name);if(num(pick.round)===1)first=true;}
    if(String(pick.previous_owner_id)===team.id){sent.push(name);if(num(pick.round)===1)first=true;}
   }
   if(!got.length||!sent.length)continue;
   const grade=grades.results.find(r=>r.year===year&&r.id===tx.transaction_id),partial=grades.partial.find(r=>r.year===year&&r.id===tx.transaction_id);
   const magnitude=Math.abs((grade||partial)?.skillScore||0);
   if(first||got.length+sent.length>=4||magnitude>=25)trades.push({tx,got,sent,grade,partial,first,priority:(first?100:0)+magnitude+got.length+sent.length});
  }
  const majorTrades=trades.sort((a,b)=>b.priority-a.priority).slice(0,3);
  for(const x of majorTrades){
   const impact=x.grade?" · "+(x.grade.skillScore>=0?"+":"")+fixed(x.grade.skillScore)+" net starter pts":x.partial?" · "+(x.partial.skillScore>=0?"+":"")+fixed(x.partial.skillScore)+" observed player pts (partial grade)":"";
   add("trade","Major trade","Received "+x.got.join(", ")+" · Sent "+x.sent.join(", ")+impact,{...x.tx.timing,sentiment:x.grade?x.grade.skillScore>0?"positive":x.grade.skillScore<0?"negative":"neutral":"neutral"});
  }
  const pickups=[];
  for(let k=0;k<transactions.length;k++){
   const tx=transactions[k];if(tx.type!=="waiver"&&tx.type!=="free_agent")continue;
   for(const [id,dest] of Object.entries(tx.adds||{})){
    if(String(dest)!==team.id||!isSkillPlayer(id,players))continue;
    const production=pickupProduction(history,owner,id,year,tx.timing.week);
    // A pickup later included in a major trade counts even if it never started.
    const nextMove=transactions.slice(k+1).find(t=>String(t.drops?.[id])===team.id||String(t.adds?.[id])===team.id);
    const trade=nextMove?.type==="trade"&&String(nextMove.drops?.[id])===team.id?trades.find(x=>x.tx===nextMove):null;
    const linked=!!trade&&majorTrades.includes(trade)&&(trade.first||Math.abs((trade.grade||trade.partial)?.skillScore||0)>=100);
    const laterBreakout=production.bySeason.some(s=>s.year>year&&s.starterPoints>=100&&s.starts>=5);
    const impactful=(production.starterPoints>=100&&production.starts>=5)||(production.starterPoints>=85&&production.starts>=4&&production.peak>=30)||laterBreakout;
    if(!linked&&!impactful)continue;
    const faab=tx.settings?.waiver_bid;const cost=faab!=null&&Number.isFinite(Number(faab))?"$"+num(faab)+" FAAB":"";
    const stats=production.bySeason.length>1?production.bySeason.map(s=>s.year+": "+fixed(s.starterPoints)+" starter pts, "+s.starts+" starts"):production.observed?[fixed(production.starterPoints)+" starter pts",production.starts+" start"+(production.starts===1?"":"s")]:[];
    const detail=[cost,...stats,linked?"Later included in a major trade":""].filter(Boolean).join(" · ");
    pickups.push({tx,id,detail,trade,linked,laterBreakout,production,sentiment:impactful?"positive":"neutral",priority:(linked?1000:0)+(laterBreakout?500:0)+production.starterPoints+production.peak+10*production.starts});
   }
  }
  // Normally one acquisition milestone. A second is reserved for exceptionally productive
  // pickups or a player subsequently used in another displayed major trade.
  const ranked=pickups.sort((a,b)=>b.priority-a.priority);
  const retained=ranked.length?[ranked[0]]:[];
  const exceptional=ranked.slice(1).find(x=>x.id!==ranked[0]?.id&&(x.linked||x.laterBreakout||(x.production.starterPoints>=120&&x.production.starts>=6)));
  if(exceptional)retained.push(exceptional);
  for(const x of retained)add("waiver",(x.tx.type==="waiver"?"Waiver pickup: ":"Free-agent pickup: ")+playerName(x.id,players),x.detail,{...x.tx.timing,sentiment:x.sentiment});
  if(team.games){
   const scoringRank=c.teams.slice().sort((a,b)=>b.pf-a.pf).findIndex(t=>t.id===team.id)+1;
   add("season",c.regularComplete?"Regular season finish":"Season to date",team.w+"–"+team.l+(team.t?"–"+team.t:"")+" · #"+scoringRank+" in scoring",{order:c.regularComplete?c.last+.8:c.through+.8,label:"Week "+(c.regularComplete?c.last:c.through),sentiment:c.regularComplete?(team.winp>.5?"positive":team.winp<.5?"negative":"neutral"):"neutral"});
  }
  if(c.regularComplete&&c.br.qualified.size)add("playoff",c.br.qualified.has(team.id)?"Playoff berth":"Missed playoffs","",{order:c.last+.9,label:"End of regular season",sentiment:c.br.qualified.has(team.id)?"positive":"negative"});
  for(const match of c.bracket||[]){
   if(String(match.l)!==team.id||match.w==null)continue;
   const opponent=c.byId.get(String(match.w));if(!opponent)continue;
   let own=0,other=0,n=0,lastWeek=0;
   for(const [week,rows] of (c.postMatchups||[])){
    const a=rows.find(m=>String(m.roster_id)===team.id),b=rows.find(m=>String(m.roster_id)===opponent.id);
    if(!a||!b||a.matchup_id==null||a.matchup_id!==b.matchup_id)continue;
    const pa=a.custom_points??a.points,pb=b.custom_points??b.points;
    if(pa==null||pb==null||!Number.isFinite(Number(pa))||!Number.isFinite(Number(pb))||(!num(pa)&&!num(pb)))continue;
    own+=num(pa);other+=num(pb);n++;lastWeek=Math.max(lastWeek,week);
   }
   const close=n&&other>own&&other-own<=5,label=close?"Heartbreaking playoff loss":num(match.p)===1?"Championship loss":num(match.p)===3?"Third-place game loss":"Playoff loss";
   const detail="Lost to "+opponent.name+(n&&other>own?" by "+fixed(other-own,2)+" pts ("+fixed(own,2)+"–"+fixed(other,2)+").":" · score unavailable");
   add(close?"heartbreak":"playoff",label,detail,{order:lastWeek?lastWeek+.75:c.last+Math.max(1,num(match.r))+.75,label:lastWeek?"Week "+lastWeek:"Postseason"+(num(match.r)?" · Round "+match.r:""),sentiment:"negative"});
  }
  const finish=c.br.placements.get(team.id);
  if(c.br.champion&&finish!=null){
   const finalMatch=arr(c.bracket).find(m=>num(m.p)===1&&m.w!=null&&m.l!=null);
   let finalWeek=0;
   for(const [week,rows] of (c.postMatchups||[])){
    const a=rows.find(m=>String(m.roster_id)===String(finalMatch?.w)),b=rows.find(m=>String(m.roster_id)===String(finalMatch?.l));
    if(a&&b&&a.matchup_id!=null&&a.matchup_id===b.matchup_id&&(num(a.custom_points??a.points)||num(b.custom_points??b.points)))finalWeek=Math.max(finalWeek,week);
   }
   add(finish===1?"title":"playoff",finish===1?"League champion":finish===2?"Championship finalist":"Playoff finish: #"+finish,"",{order:finalWeek?finalWeek+.9:19,label:finalWeek?"Week "+finalWeek:"Postseason",sentiment:finish<=3?"positive":"neutral"});
  }
  if(events.length)seasons.push({year,events:events.sort(sortTimelineEvents)});
 }
 return seasons;
}
const timelineDialog=$("franchiseTimelineDialog");
let timelineOwner=null;
function showTimeline(){
 if(!timelineDialog||!timelineDialog.open||!timelineOwner)return;
 const g=state.groups.find(g=>g.id===state.groupId),contexts=currentContexts(g),name=contexts.map(c=>c.teams.find(t=>t.owner===timelineOwner)).find(Boolean)?.name||"Franchise";
 $("franchiseTimelineTitle").textContent=name;
 $("franchiseTimelineLeague").textContent=g.name+" · Franchise timeline";
 const years=franchiseTimeline(contexts,timelineOwner,state.players);
 $("franchiseTimelineContent").innerHTML=timelineMarkup(years);
}
function timelineMarkup(years){return years.length?years.map(y=>'<section class="tc-timeline-year"><h3>'+y.year+'</h3><div class="tc-timeline-events">'+y.events.map(e=>'<article class="tc-timeline-event tc-event-'+e.kind+' tc-sentiment-'+e.sentiment+'"><span class="tc-event-mark" role="img" aria-label="'+e.sentiment+' event" title="'+e.sentiment.charAt(0).toUpperCase()+e.sentiment.slice(1)+'"></span><div>'+(e.label?'<span class="tc-event-time">'+esc(e.label)+'</span>':'')+'<strong>'+esc(e.title)+'</strong>'+(e.detail?'<p>'+esc(e.detail)+'</p>':'')+'</div></article>').join("")+'</div></section>').join(""):'<p class="tc-empty">No franchise history available yet.</p>';}
function franchiseFaces(contexts,players={}){
 const latest=contexts.slice().sort((a,b)=>num(b.league.season)-num(a.league.season))[0];
 const roster=new Map(arr(latest?.teams).filter(t=>t.owner).map(t=>[t.owner,new Set(arr(t.rosterPlayers).map(String))]));
 const totals=new Map([...roster.keys()].map(id=>[id,new Map()]));
 for(const c of contexts){
  if(!c.matchupsOK)continue;
  for(const [week,rows] of c.matchups){
   if(week<1||week>c.through)continue;
   const seen=new Set();
   for(const m of arr(rows)){
    const owner=c.byId.get(String(m.roster_id))?.owner,eligible=roster.get(owner),table=totals.get(owner);
    if(!eligible||!table)continue;
    for(const [i,pid] of arr(m.starters).entries()){
     const id=String(pid),key=owner+":"+id,raw=m.players_points?.[id]??m.starters_points?.[i];
     if(!eligible.has(id)||!isSkillPlayer(id,players)||seen.has(key)||raw==null||raw===""||!Number.isFinite(Number(raw)))continue;
     seen.add(key);const v=table.get(id)||{id,points:0,starts:0};
     v.points+=Number(raw);v.starts++;table.set(id,v);
    }
   }
  }
 }
 const result=new Map();
 for(const [owner,table] of totals){
  const leader=[...table.values()].filter(p=>p.points>0&&p.starts>0).sort((a,b)=>b.points-a.points||b.points/b.starts-a.points/a.starts||a.id.localeCompare(b.id))[0];
  if(leader)result.set(owner,{...leader,ppg:leader.points/leader.starts});
 }
 return result;
}
function franchiseFaceMarkup(face,players,complete){
 const label='<span class="tc-kicker">Face of the Franchise</span>';
 if(!complete||!face)return '<div class="tc-franchise-face tc-franchise-face-empty">'+label+'<small>'+(complete?'No scoring history yet':'Waiting for complete history')+'</small></div>';
 return '<div class="tc-franchise-face" title="'+esc(fixed(face.points,1)+' career starter points · '+face.starts+' starts')+'">'+avatar({},face.id)+'<div class="tc-franchise-face-copy">'+label+'<strong>'+esc(playerName(face.id,players))+'</strong><small>'+fixed(face.ppg,1)+' PPG · '+fixed(face.points,1)+' career pts</small></div></div>';
}
function rivalMarkup(rival,g,complete,detail=false){
 const label='<span class="tc-kicker">Primary rival</span>';
 if(!rival)return '<div class="tc-franchise-rival tc-rival-empty">'+label+'<small>'+(complete?'No established rivalry yet':'Waiting for matchup history')+'</small></div>';
 const href="./franchise-profile.html?"+new URLSearchParams({league:g.id,owner:rival.team.owner,username:username.value});
 const record=(w,l,t=0)=>w+"–"+l+(t?"–"+t:"");
 const summary=record(rival.w,rival.l,rival.t)+" H2H · "+rival.playoff+" playoff meeting"+(rival.playoff===1?"":"s");
 const extra=detail?'<small>Regular season '+record(rival.regularW,rival.regularL,rival.regularT)+' · Playoffs '+record(rival.playoffW,rival.playoffL)+' · '+rival.close+' close game'+(rival.close===1?"":"s")+'</small>':'';
 return '<a class="tc-franchise-rival" href="'+esc(href)+'" aria-label="View rival franchise '+esc(rival.team.name)+'" title="'+esc(summary+" · "+rival.close+" games decided by 10 points or fewer")+'">'+avatar(rival.team)+'<div class="tc-rival-copy">'+label+'<strong>'+esc(rival.team.name)+'</strong><small>'+esc(summary)+(complete?'':' · Partial history')+'</small>'+extra+'</div><span class="tc-rival-arrow" aria-hidden="true">›</span></a>';
}
function profileRivalriesMarkup(rivals,g,complete){
 const metric=(label,value)=>'<div class="tc-rival-metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
 const record=(w,l,t=0)=>w+"–"+l+(t?"–"+t:"");
 const content=complete&&rivals.length?rivals.slice(0,3).map((r,i)=>{
  const href="./franchise-profile.html?"+new URLSearchParams({league:g.id,owner:r.team.owner,username:username.value});
  const rows=r.meetings.map(m=>{
   const stage=m.kind==="regular"?"Week "+m.week:m.kind==="championship"?"Championship":"Playoffs"+(m.round?" · Round "+m.round:"");
   const points=m.pointsFor!=null&&m.pointsAgainst!=null?fixed(m.pointsFor,2)+" – "+fixed(m.pointsAgainst,2):"—";
   return '<tr><td>'+m.year+'</td><td>'+esc(stage)+'</td><td><span class="tc-rival-result '+(m.result==="W"?"positive":m.result==="L"?"negative":"neutral")+'">'+m.result+'</span></td><td>'+esc(points)+'</td></tr>';
  }).join("");
  return '<article class="tc-rival-profile tc-glass"><a class="tc-rival-profile-head" href="'+esc(href)+'">'+avatar(r.team)+'<div><span class="tc-kicker">'+(i===0?"Primary rival":"Rival")+'</span><strong>'+esc(r.team.name)+'</strong></div><span class="tc-rival-arrow" aria-hidden="true">›</span></a><div class="tc-rival-metrics">'+metric("All-time H2H",record(r.w,r.l,r.t))+metric("Regular season",record(r.regularW,r.regularL,r.regularT))+metric("Playoffs",record(r.playoffW,r.playoffL))+metric("Close games",r.close)+'</div><details class="tc-rival-history"><summary>Matchup history <span>'+r.games+' game'+(r.games===1?"":"s")+'</span></summary><div class="tc-rival-table-wrap"><table class="tc-rival-table"><thead><tr><th>Season</th><th>Matchup</th><th>Result</th><th>Score</th></tr></thead><tbody>'+rows+'</tbody></table></div></details></article>';
 }).join(""):'<div class="tc-empty">'+(complete?"No established rivalries yet.":"Waiting for matchup history.")+'</div>';
 return '<section id="profileRivalries" class="tc-section"><div class="tc-heading"><h2>Franchise rivalries</h2></div><div class="tc-rival-profile-grid">'+content+'</div></section>';
}
function suiteMarkup(g){
 if(!g)return '<div class="tc-empty">No league selected.</div>';
 const contexts=currentContexts(g),rows=franchiseTiers(contexts),directions=franchiseDirections(contexts);
 const latest=contexts.slice().sort((a,b)=>num(b.league.season)-num(a.league.season))[0];
 const currentOwners=new Set(latest?.teams.map(t=>t.owner).filter(Boolean)||[]);
 const faceComplete=g.seasons.every(l=>state.contexts.has(String(l.league_id)))&&contexts.every(c=>!c.through||c.matchupsOK)&&Object.keys(state.players).length>0;
 const faces=faceComplete?franchiseFaces(contexts,state.players):new Map();
 const rivals=franchiseRivalries(contexts),rivalComplete=g.seasons.every(l=>state.contexts.has(String(l.league_id)))&&contexts.every(c=>!c.through||c.matchupsOK);
 const ranks=careerRankings(contexts,state.players).allPoints;
 const activeRows=rows.filter(t=>currentOwners.has(t.owner)),tradeModel=buildTradeModel(contexts,state.players);
 const tradeStats=new Map(activeRows.map(t=>[t.owner,ownerTradeGrades(contexts,t.owner,state.players,tradeModel)]));
 const leagueMedian=median([...tradeStats.values()].filter(t=>t.seasons).map(t=>t.total/t.seasons));
 const cards=activeRows.map(t=>{
  const trade=tradeStats.get(t.owner),rep=tradeReputation(trade,leagueMedian),preference=tradePreference(trade),direction=directions.get(t.owner),rank=ranks.findIndex(x=>x.owner===t.owner)+1;
  const link="./trophy-case.html?"+new URLSearchParams({view:"owner",league:g.id,owner:t.owner,username:username.value}).toString();
  const profileLink="./franchise-profile.html?"+new URLSearchParams({league:g.id,owner:t.owner,username:username.value}).toString();
  const metric=(label,value)=>'<div class="tc-suite-metric"><span>'+label+'</span><strong>'+value+'</strong></div>';
  const flipped=flippedCards.has(g.id+":"+t.owner),completed=contexts.filter(c=>c.regularComplete).map(c=>({year:num(c.league.season),team:c.teams.find(x=>x.owner===t.owner)})).filter(x=>x.team?.games);
  const best=completed.slice().sort((a,b)=>b.team.winp-a.team.winp||b.team.pf-a.team.pf)[0];
  const maxTotal=completed.reduce((sum,x)=>sum+x.team.max,0),actualTotal=completed.reduce((sum,x)=>sum+x.team.pf,0);
  const efficiency=maxTotal>0&&completed.every(x=>x.team.max>0)?pct(Math.min(1,actualTotal/maxTotal)):"—";
  const career=completed.filter(x=>contexts.find(c=>num(c.league.season)===x.year)?.br.champion).map(x=>contexts.find(c=>num(c.league.season)===x.year)?.br.placements.get(x.team.id)).filter(x=>x!=null);
  const tier='<div class="tc-suite-tier tier-'+(t.tier??"none")+'"><span>Franchise tier</span><strong>'+esc(t.tier==null?"Unranked":tierNames[t.tier])+'</strong></div>';
  const front='<div class="tc-card-face tc-card-front" aria-hidden="'+flipped+'"'+(flipped?' inert':'')+'><div class="tc-card-hero"><div class="tc-card-eyebrow">'+esc(g.name)+'<span>FRANCHISE</span></div><div class="tc-card-portrait">'+avatar(t)+'</div><div class="tc-card-name"><h3>'+esc(t.name)+'</h3>'+(t.manager&&t.manager!==t.name?'<span>'+esc(t.manager)+'</span>':'')+'</div></div>'+tier+'<div class="tc-suite-metrics">'+metric("All-time record",t.games?t.w+"–"+t.l+(t.t?"–"+t.t:""):"—")+metric("Points rank",rank?"#"+rank:"—")+metric("Playoff appearances",t.playoffAppearances)+metric("Championships",t.titles)+'</div>'+franchiseFaceMarkup(faces.get(t.owner),state.players,faceComplete)+rivalMarkup(rivalComplete?rivals.get(t.owner)?.[0]:null,g,rivalComplete)+'<div class="tc-card-direction"><span class="tc-kicker">Franchise direction</span>'+repBadge(direction||{label:"—",style:"neutral"})+'</div></div>';
  const back='<div class="tc-card-face tc-card-back" aria-hidden="'+!flipped+'"'+(!flipped?' inert':'')+'><div class="tc-card-back-head">'+avatar(t)+'<div><h3>'+esc(t.name)+'</h3><span class="tc-kicker">Career stats</span></div></div><div class="tc-suite-metrics">'+metric("Win percentage",t.games?pct((t.w+.5*t.t)/t.games):"—")+metric("Career points",t.games?fixed(t.pf,1):"—")+metric("Starter efficiency",efficiency)+metric("Avg. playoff finish",career.length?fixed(average(career),1):"—")+metric("Best season",best?best.team.w+"–"+best.team.l+" ("+best.year+")":"—")+metric("Trades completed",trade.seasons?trade.total:"—")+'</div><div class="tc-suite-detail"><div><span class="tc-kicker">Trade reputation</span>'+repBadge(rep)+'<p class="tc-sub">Preference: '+esc(preference)+'</p>'+(rep.note?'<p class="tc-sub tc-rep-note">'+esc(rep.note)+'</p>':'')+'</div><div><span class="tc-kicker">Franchise direction</span>'+repBadge(direction||{label:"—",style:"neutral"})+(direction?'<p class="tc-sub">'+direction.year+' · #'+direction.pfRank+' scoring</p>':'')+'</div></div></div>';
  return '<article class="tc-suite-card tc-glass tc-sports-card'+(flipped?' is-flipped':'')+'" data-franchise="'+esc(t.owner)+'"><div class="tc-card-perspective"><div class="tc-card-rotator">'+front+back+'</div></div><button type="button" class="tc-card-flip" data-flip="'+esc(t.owner)+'" aria-pressed="'+flipped+'"><span aria-hidden="true" class="tc-flip-mark">↻</span> <span class="tc-flip-label">'+(flipped?"Show front":"Flip for stats")+'</span></button><div class="tc-card-actions"><a class="tc-profile-card-link" href="'+esc(profileLink)+'">View full profile <span aria-hidden="true">›</span></a><a class="tc-suite-link" href="'+esc(link)+'">Trophy case <span aria-hidden="true">›</span></a><button type="button" class="tc-suite-link tc-timeline-button" data-timeline="'+esc(t.owner)+'">Franchise timeline <span aria-hidden="true">›</span></button></div></article>';

 }).join("");
 return '<section class="tc-section"><div class="tc-heading"><div><h2>Franchises</h2><p>'+esc(g.name)+' · '+currentOwners.size+' current franchises · career stats from completed regular seasons</p></div></div><div class="tc-suite-grid">'+(cards||'<div class="tc-empty">Loading franchise history…</div>')+'</div></section>';
}
function syncOwnerSelect(g){
 const controls=$("ownerControl");controls.hidden=!["owner","profile"].includes(state.mode)||!g;
 if(!["owner","profile"].includes(state.mode)||!g)return;
 const owners=new Map();
 for(const c of currentContexts(g).slice().sort((a,b)=>num(a.league.season)-num(b.league.season)))for(const t of c.teams)if(t.owner)owners.set(t.owner,t);
 const me=String(state.user.user_id);
 const options=[...owners.values()].sort((a,b)=>a.name.localeCompare(b.name));
 const preferred=state.requestedOwner;
 if(preferred&&owners.has(preferred)){state.ownerId=preferred;state.requestedOwner=null;}
 const selected=state.requestedOwner&&state.mode==="profile"&&g.seasons.some(l=>!state.contexts.has(String(l.league_id))&&!state.errors.has(String(l.league_id)))?state.requestedOwner:state.ownerId&&owners.has(state.ownerId)?state.ownerId:owners.has(me)?me:options[0]?.owner||me;
 if(owners.size||state.mode==="profile")state.ownerId=selected;
 ownerSelect.innerHTML=options.length?options.map(t=>'<option value="'+esc(t.owner)+'">'+esc(t.name)+'</option>').join(""):'<option value="'+esc(me)+'">'+esc(state.user.display_name||state.user.username||username.value)+'</option>';
 ownerSelect.value=selected;
}
function highlightsMarkup(contexts,id,trade){
 const draft=ownerDraftGrades(contexts,id,state.players);
 const signed=n=>(n>0?"+":"")+fixed(n);
 const tcard=(type,t)=>'<article class="tc-highlight tc-glass '+((t?t.score>=0:type==="bestTrade")?"positive":"negative")+'"><div class="tc-highlight-title">'+icon(type)+'<strong>'+titles[type][0]+'</strong>'+(t?.partial?'<span class="tc-highlight-pending">Provisional</span>':'')+'</div>'+(t?'<div class="tc-highlight-assets"><div><span>Received</span><strong>'+esc(t.got.join(", "))+'</strong></div><div><span>Sent</span><strong>'+esc(t.sent.join(", "))+'</strong></div></div><div class="tc-highlight-bottom"><strong>'+signed(t.score)+(t.partial?' observed pts':' pts')+'</strong><span>'+t.year+' · Week '+t.week+(t.partial?' · Picks/assets ungraded':'')+'</span></div>':'<div class="tc-highlight-empty">No '+((t?t.score>=0:type==="bestTrade")?"positive":"negative")+' graded trade</div>')+'</article>';
 const dcard=(type,d)=>'<article class="tc-highlight tc-glass '+(type==="bestPick"?"positive":"negative")+'"><div class="tc-highlight-title">'+icon(type)+'<strong>'+titles[type][0]+'</strong></div>'+(d?'<div class="tc-highlight-player">'+avatar({},d.playerId)+'<div><strong>'+esc(d.name)+'</strong><span>'+d.year+' · Pick '+d.pick+'</span></div></div><div class="tc-highlight-bottom"><strong>'+signed(d.score)+' pts/yr</strong><span>vs. nearby picks</span></div>':'<div class="tc-highlight-empty">No '+(type==="bestPick"?"positive":"negative")+' graded pick</div>')+'</article>';
 return '<section class="tc-section"><div class="tc-heading"><div><h2>Career highlights</h2><p>'+trade.graded+' graded trades · '+draft.graded+' graded rookie picks'+(trade.excluded?' · '+trade.excluded+' trades ungraded':'')+'</p></div></div><div class="tc-highlights">'+tcard("bestTrade",trade.displayBest)+tcard("worstTrade",trade.displayWorst)+dcard("bestPick",draft.best)+dcard("worstPick",draft.worst)+'</div></section>';
}
function ownerMarkup(g,profile=false){
 if(!g)return '<div class="tc-empty">No league selected.</div>';
 const contexts=currentContexts(g),id=String(state.ownerId||state.user.user_id),entries=[],career=[];
 const latest=contexts.slice().sort((a,b)=>num(b.league.season)-num(a.league.season)).map(c=>c.teams.find(t=>t.owner===id)).find(Boolean);
 const user=latest||{name:state.user.display_name||state.user.username||username.value,avatar:state.user.avatar};
 const leaders=careerLeaders(contexts,careerRankings(contexts,state.players));
 if(leaders.record?.owner===id)career.push(award("record",leaders.record,pct((leaders.record.w+.5*leaders.record.t)/leaders.record.games)+" win rate",""));
 if(leaders.playoff?.owner===id)career.push(award("playoff",leaders.playoff,fixed(average(leaders.playoff.finishes),2)+" avg. place",""));
 for(const type of ["allPoints","playerPoints","seasonPoints","weekPoints","trader","drafter"]){
  const t=leaders[type];if(t?.owner===id){const {stat,note,unit}=extraLeaderDetails(type,t);career.push(award(type,t,stat+" "+unit,note,type==="playerPoints"?{playerId:t.playerId,playerName:t.playerName}:{}));}
 }
 for(const c of contexts){
  const all=[...podiumAwards(c),...awardsFor(c,g)].filter(a=>a.team.owner===id);
  if(all.length)entries.push({year:num(c.league.season),final:!!c.br.champion,all});
 }
 entries.sort((a,b)=>b.year-a.year);
 const finalAwards=entries.flatMap(e=>e.final?e.all:e.all.filter(a=>a.type==="rookieClass"||a.type==="rookieMvp"||a.type==="seasonDrafter")),count=type=>finalAwards.filter(a=>a.type===type).length;
 const toiletYears=entries.filter(e=>e.final&&e.all.some(a=>a.type==="toilet")).map(e=>e.year);
 if(toiletYears.length)career.push(award("toilet",user,toiletYears.length+" Toilet Bowl"+(toiletYears.length===1?"":"s"),toiletYears.join(" · ")));
 const countCards=[["Championships",count("champion")],["Podium finishes",count("champion")+count("runnerup")+count("third")],["Owner of the Year",count("owner")],["Season awards",finalAwards.filter(a=>!["champion","runnerup","third","tank","under","toilet"].includes(a.type)).length]];
 const trade=ownerTradeGrades(contexts,id,state.players);
 const incomplete=contexts.some(c=>!c.historyTxOK||!c.draftsOK)||contexts.length<g.seasons.length;
 return '<section class="tc-section">'+(profile?'': '<div class="tc-owner-head tc-glass">'+avatar(user)+'<div><div class="tc-kicker">Career trophy case</div><h2>'+esc(user.name)+'</h2><div class="tc-sub">'+esc(g.name)+' · '+contexts.filter(c=>c.teams.some(t=>t.owner===id)).length+' seasons'+'</div></div></div><div class="tc-owner-counts">'+countCards.map(([label,value])=>'<article class="tc-count tc-glass"><div class="tc-kicker">'+label+'</div><strong>'+value+'</strong></article>').join("")+'</div>')+highlightsMarkup(contexts,id,trade)+(incomplete?'<p class="tc-sub">Some trade or draft history is still loading or unavailable.</p>':'')+(career.length?'<div class="tc-heading"><h2>Career distinctions</h2></div><div class="tc-awards" style="margin-bottom:22px">'+career.map(a=>cardMarkup([a])).join("")+'</div>':'')+'<div class="tc-heading"><h2>Season accolades</h2></div>'+(entries.length?entries.map(e=>'<article class="tc-owner-group tc-glass"><h3>'+e.year+(e.final?'':e.all.every(a=>a.type==='rookieClass'||a.type==='rookieMvp'||a.type==='seasonDrafter')?' · Regular season final':' · Provisional')+'</h3><div class="tc-awards">'+groupedCards(e.all)+'</div></article>').join(""):'<div class="tc-empty">'+(state.loading?"Scanning season history…":"No recorded accolades found.")+'</div>')+'</section>';
}
function resetProfileFilters(){profileView.type="all";profileView.year="all";profileView.limit=30;profileView.open=true;}
function profileOptions(options,value){return options.map(([id,label])=>'<option value="'+esc(id)+'"'+(String(id)===String(value)?' selected':'')+'>'+esc(label)+'</option>').join("");}
function profileTransactionsList(rows){
 const filtered=rows.filter(r=>(profileView.type==="all"||r.type===profileView.type)&&(profileView.year==="all"||String(r.year)===profileView.year));
 const visible=filtered.slice(0,profileView.limit);
 const list=visible.map(r=>{
  const dates=[String(r.year),r.type==="draft"?r.date||"Draft":r.timestamp?dateLabel(r.timestamp):r.week?"Week "+r.week:"Offseason"];
  const added=r.type==="draft"?"Selected":r.type==="trade"?"Received":"Added",removed=r.type==="trade"?"Sent":"Dropped";
  const received=r.received.length?'<div class="tc-tx-assets"><span>'+added+'</span><strong>'+esc(r.received.join(" · "))+'</strong></div>':'';
  const sent=r.sent.length?'<div class="tc-tx-assets"><span>'+removed+'</span><strong>'+esc(r.sent.join(" · "))+'</strong></div>':'';
  return '<article class="tc-tx-row"><div class="tc-tx-meta"><span class="tc-tx-kind tc-tx-'+r.type+'">'+esc(r.label)+'</span><span>'+esc(dates.filter(Boolean).join(" · "))+'</span></div><div class="tc-tx-main">'+received+sent+'</div><div class="tc-tx-extra">'+esc(r.type==="draft"?r.pickDetail:r.type==="trade"?r.partners.join(" · "):r.cost!=null?"$"+r.cost+" FAAB":"")+'</div></article>';
 }).join("");
 return '<p class="tc-sub tc-tx-count" role="status">'+filtered.length+' transaction'+(filtered.length===1?'':'s')+(filtered.length>visible.length?' · Showing '+visible.length:'')+'</p>'+(list?'<div class="tc-tx-list">'+list+'</div>':'<div class="tc-empty">No matching transactions in available history.</div>')+(filtered.length>visible.length?'<button class="tc-tx-more" type="button" data-profile-more>Show '+Math.min(30,filtered.length-visible.length)+' more</button>':'');
}
function refreshProfileTransactions(){
 const g=state.groups.find(g=>g.id===state.groupId),list=$("profileTxList");
 if(g&&list)list.innerHTML=profileTransactionsList(franchiseTransactions(currentContexts(g),String(state.ownerId),state.players));
}
function profileMarkup(g){
 if(!g)return '<div class="tc-empty">No league selected.</div>';
 const contexts=currentContexts(g),id=String(state.ownerId||state.user.user_id),seasons=franchiseSeasonHistory(contexts,id),latest=seasons[0]?.team;
 if(!latest)return '<div class="tc-empty">'+(state.loading||state.requestedOwner?"Loading franchise history…":"No franchise history found for this owner.")+'</div>';
 const rows=franchiseTiers(contexts),t=rows.find(t=>t.owner===id),ranking=careerRankings(contexts,state.players);
 const allRank=ranking.allPoints.findIndex(x=>x.owner===id)+1,draft=ranking.drafter.find(x=>x.owner===id);
 const directions=franchiseDirections(contexts),direction=directions.get(id);
 const latestCtx=contexts.slice().sort((a,b)=>num(b.league.season)-num(a.league.season))[0];
 const activeSet=new Set(latestCtx?.teams.map(t=>t.owner));
 const tradeModel=buildTradeModel(contexts,state.players),trade=ownerTradeGrades(contexts,id,state.players,tradeModel);
 const peerTrades=rows.filter(t=>activeSet.has(t.owner)).map(t=>ownerTradeGrades(contexts,t.owner,state.players,tradeModel)).filter(x=>x.seasons);
 const rep=tradeReputation(trade,median(peerTrades.map(x=>x.total/x.seasons)));
 const complete=g.seasons.every(l=>state.contexts.has(String(l.league_id)))&&contexts.every(c=>!c.through||c.matchupsOK)&&Object.keys(state.players).length>0;
 const face=complete?franchiseFaces(contexts,state.players).get(id):null;
 const rivalList=franchiseRivalries(contexts).get(id)||[],rivalComplete=g.seasons.every(l=>state.contexts.has(String(l.league_id)))&&contexts.every(c=>!c.through||c.matchupsOK);
 const champions=seasons.filter(s=>s.rank===1&&s.finish==="Champion").map(s=>s.year);
 const back="./owner-suite.html?"+new URLSearchParams({league:g.id,username:username.value});
 const awardLink="./trophy-case.html?"+new URLSearchParams({league:g.id,owner:id,username:username.value,view:"owner"});
 const metric=(label,value)=>'<div class="tc-profile-stat"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>';
 const record=t.games?t.w+"–"+t.l+(t.t?"–"+t.t:""):"—";
 const titleRow=champions.length?'<div class="tc-profile-championships">'+icon("champion")+'<div><strong>'+champions.length+' championship'+(champions.length===1?'':'s')+'</strong><span>'+champions.join(" · ")+'</span></div></div>':'';
 const hero='<section class="tc-profile-hero tc-glass"><div class="tc-profile-top"><div class="tc-profile-identity">'+avatar(latest)+'<div><span class="tc-kicker">'+esc(g.name)+'</span><h2>'+esc(latest.name)+'</h2><p class="tc-sub">'+esc(latest.manager||"")+' · '+seasons.length+' recorded season'+(seasons.length===1?'':'s')+'</p><div class="tc-profile-badges"><span class="tc-profile-tier tier-'+(t.tier??"none")+'">'+esc(t.tier==null?"Unranked":tierNames[t.tier])+'</span>'+(direction?repBadge(direction):'')+repBadge(rep)+'</div></div></div><div class="tc-profile-feature">'+titleRow+franchiseFaceMarkup(face,state.players,complete)+'</div></div><div class="tc-profile-stats">'+metric("All-time record",record)+metric("Win percentage",t.games?pct(t.careerWinRate):"—")+metric("Playoff appearances",t.playoffAppearances)+metric("Championships",t.titles)+metric("Career points",t.games?fixed(t.pf,1):"—")+metric("Points rank",allRank?"#"+allRank:"—")+metric("Rookie pts / pick",draft?fixed(draft.score,1):"—")+metric("Trade preference",tradePreference(trade))+'</div><p class="tc-sub">Career totals use completed regular seasons.</p></section>';
 const history='<section id="profileSeasons" class="tc-section"><div class="tc-heading"><h2>Season history</h2></div><div class="tc-profile-table-wrap tc-glass"><table class="tc-profile-table"><thead><tr><th>Season</th><th>Regular record</th><th>Points for</th><th>Starter efficiency</th><th>Playoff finish</th></tr></thead><tbody>'+seasons.map(s=>'<tr><th scope="row">'+s.year+(!s.complete?' <small>Live</small>':'')+'</th><td>'+esc(s.team.games?s.team.w+"–"+s.team.l+(s.team.t?"–"+s.team.t:""):"—")+'</td><td>'+esc(s.team.games?fixed(s.team.pf,1):"—")+'</td><td>'+esc(s.team.eff==null?"—":pct(s.team.eff))+'</td><td><span class="tc-finish'+(s.rank===1?' tc-finish-gold':'')+'">'+esc(s.finish)+'</span></td></tr>').join("")+'</tbody></table></div></section>';
 const rowsTx=franchiseTransactions(contexts,id,state.players),incomplete=contexts.some(c=>c.teams.some(t=>t.owner===id)&&(!c.historyTxOK||!c.draftsOK))||contexts.length<g.seasons.length;
 const filters='<div class="tc-profile-filters"><label>Type<select id="profileTxType">'+profileOptions([["all","All transactions"],["waiver","Waivers & free agents"],["trade","Trades"],["draft","Draft picks"]],profileView.type)+'</select></label><label>Season<select id="profileTxYear">'+profileOptions([["all","All seasons"],...seasons.map(s=>[s.year,s.year])],profileView.year)+'</select></label></div>';
 const tx='<section id="profileActivity" class="tc-section"><div class="tc-heading"><h2>Transactions</h2></div><details class="tc-profile-transactions tc-glass" id="profileTransactions"'+(profileView.open?' open':'')+'><summary>Transaction history <span>'+rowsTx.length+' recorded</span></summary>'+filters+(incomplete?'<p class="tc-sub">Some transaction or draft history may be incomplete.</p>':'')+'<div id="profileTxList">'+profileTransactionsList(rowsTx)+'</div></details></section>';
 const timeline='<section id="profileTimeline" class="tc-section"><div class="tc-heading"><h2>Franchise timeline</h2></div><div class="tc-profile-timeline tc-glass"><div class="tc-timeline-legend" aria-label="Event evaluation"><span class="tc-sentiment-positive"><i></i>Positive</span><span class="tc-sentiment-neutral"><i></i>Neutral / ungraded</span><span class="tc-sentiment-negative"><i></i>Negative</span></div>'+timelineMarkup(franchiseTimeline(contexts,id,state.players))+'</div></section>';
 return '<div class="tc-profile-breadcrumb"><a href="'+esc(back)+'">‹ Owner Suite</a><a href="'+esc(awardLink)+'">Trophy case ›</a></div>'+hero+'<nav class="tc-profile-jumps" aria-label="Franchise sections"><a href="#profileRivalries">Rivalries</a><a href="#profileSeasons">Season history</a><a href="#profileAwards">Awards</a><a href="#profileActivity">Transactions</a><a href="#profileTimeline">Timeline</a></nav>'+profileRivalriesMarkup(rivalList,g,rivalComplete)+history+'<section id="profileAwards" class="tc-section"><div class="tc-heading"><h2>Franchise trophy case</h2></div>'+ownerMarkup(g,true)+'</section>'+tx+timeline;
}
function updateProfileURL(){
 if(state.mode!=="profile")return;
 const u=new URL(location.href);u.searchParams.set("league",state.groupId);u.searchParams.set("owner",state.ownerId||"");u.searchParams.set("username",username.value);u.hash="";history.replaceState(null,"",u);
}
function render(){
 if(!state.user){content.innerHTML="";return;}
 const group=state.groups.find(g=>g.id===state.groupId);
 syncOwnerSelect(group);
 content.innerHTML=state.mode==="profile"?profileMarkup(group):state.mode==="suite"?suiteMarkup(group):state.mode==="league"?(group?leagueMarkup(group):'<div class="tc-empty">No leagues found.</div>'):ownerMarkup(group);
 const list=group?.seasons||[];
 const done=list.filter(l=>state.contexts.has(String(l.league_id))||state.errors.has(String(l.league_id))).length;
 const missing=list.filter(l=>state.errors.has(String(l.league_id))).length;
 status.textContent=done<list.length?"Loading history":missing?"Partial history":"History loaded";
 message(done<list.length?"Loaded "+done+" of "+list.length+" league seasons…":missing?missing+" season(s) could not be retrieved. Use Load history to retry.":"");
 if(state.discoveryWarnings)setError("Some season lookups did not finish. The league list may be incomplete. Use Load history to retry.");
 if(dialog.open)renderRankDialog();
 if(timelineDialog?.open)showTimeline();
}
async function loadSeason(l,gen){
 const id=String(l.league_id);
 if(state.contexts.has(id)||state.errors.has(id))return;
 if(state.jobs.has(id))return state.jobs.get(id);
 const job=(async()=>{
  try{
   const [rosters,users,br,losers]=await Promise.all([get(pathFor(l,"rosters")),get(pathFor(l,"users")),get(pathFor(l,"winners_bracket")),optional(pathFor(l,"losers_bracket"))]);
   if(!Array.isArray(rosters)||!rosters.length||!Array.isArray(users))throw Error("Roster history missing");
   let c=makeContext(l,rosters,users,arr(br));
   c.losersBracket=arr(losers);
   const weeks=Array.from({length:c.through},(_,i)=>i+1);
   const txWeeks=Array.from({length:19},(_,i)=>i);
   const [m,t,drafts]=await Promise.all([
     Promise.all(weeks.map(w=>optional(pathFor(l,"matchups/"+w)))),
     Promise.all(txWeeks.map(w=>optional(pathFor(l,"transactions/"+w)))),
     optional(pathFor(l,"drafts"))
   ]);
   c.matchupsOK=weeks.length>0&&m.every(rows=>Array.isArray(rows)&&rows.length>=c.teams.length&&rows.every(r=>r.players_points&&Array.isArray(r.starters)));
   c.txOK=weeks.length>0&&weeks.every(w=>Array.isArray(t[w]));
   c.historyTxOK=weeks.length>0&&t.slice(1).every(Array.isArray);
   c.historyTx=new Map(txWeeks.filter(w=>Array.isArray(t[w])).map(w=>[w,t[w]]));
   weeks.forEach((w,i)=>{if(Array.isArray(m[i]))c.matchups.set(w,m[i]);if(Array.isArray(t[w]))c.tx.set(w,t[w])});
   const completeDrafts=arr(drafts).filter(d=>d.status==="complete"&&d.draft_id);
   const picked=await Promise.all(completeDrafts.map(d=>optional("/draft/"+encodeURIComponent(d.draft_id)+"/picks")));
   c.draftsOK=Array.isArray(drafts)&&picked.every(Array.isArray);
   c.drafts=completeDrafts.flatMap((draft,i)=>Array.isArray(picked[i])?[{draft,picks:picked[i]}]:[]);
   if((state.mode==="suite"||state.mode==="profile")&&c.regularComplete&&c.br.qualified.size){
    const postWeeks=Array.from({length:Math.max(0,18-c.last)},(_,i)=>c.last+i+1);
    const post=await Promise.all(postWeeks.map(w=>optional(pathFor(l,"matchups/"+w))));
    c.postMatchups=new Map(postWeeks.flatMap((w,i)=>Array.isArray(post[i])?[[w,post[i]]]:[]));
   }
   if(isCurrent(gen))state.contexts.set(id,c);
  }catch(e){if(isCurrent(gen))state.errors.set(id,e.message||String(e))}
  finally{if(isCurrent(gen)){state.jobs.delete(id);render()}}
 })();
 state.jobs.set(id,job);return job;
}
async function loadView(){
 const gen=state.generation;
 if(!state.user)return;
 let groups=state.groups.filter(g=>g.id===state.groupId);
 const list=groups.flatMap(g=>g.seasons);
 state.loading=true;render();
 // Limit concurrent season loading; API calls are additionally globally throttled.
 let jobs=list.filter(l=>!state.contexts.has(String(l.league_id))&&!state.errors.has(String(l.league_id)));
 let i=0;
 await Promise.all(Array.from({length:Math.min(3,jobs.length)},async()=>{while(i<jobs.length&&isCurrent(gen)){let l=jobs[i++];await loadSeason(l,gen)}}));
 if(isCurrent(gen)){state.loading=false;render()}
}
function mode(next){
 if(dialog.open)dialog.close();
 state.mode=next;$("leagueTab").setAttribute("aria-pressed",String(next==="league"));$("ownerTab").setAttribute("aria-pressed",String(next==="owner"));
 $("leagueControl").hidden=!state.groups.length;
 render();loadView();
}
async function initLoad(){
 if(dialog.open)dialog.close();
 const who=username.value.trim();if(!who)return;
 const gen=++state.generation;cache.clear();state.contexts=new Map();state.jobs=new Map();state.errors=new Map();state.user=null;state.ownerId=null;state.requestedOwner=new URLSearchParams(location.search).get("owner");state.groups=[];state.players={};state.discoveryWarnings=0;state.playerSeason=0;
 setError("");content.innerHTML="";$("leagueControl").hidden=true;$("ownerControl").hidden=true;status.textContent="Finding leagues";message("Looking up Sleeper history…");
 try{
  const [u,nfl]=await Promise.all([get("/user/"+encodeURIComponent(who)),optional("/state/nfl")]);
  if(!isCurrent(gen))return;
  if(!u?.user_id)throw Error("Sleeper username not found.");
  const userId=encodeURIComponent(u.user_id),current=Math.max(2017,num(nfl?.season)||new Date().getFullYear());
  state.playerSeason=current;
  const years=Array.from({length:current-2017+1},(_,i)=>current-i);
  const results=await Promise.all(years.map(y=>optional("/user/"+userId+"/leagues/nfl/"+y)));
  if(!isCurrent(gen))return;
  const leagues=new Map(results.flatMap(arr).filter(l=>l.league_id&&l.sport==="nfl"&&(!l.season_type||l.season_type==="regular")).map(l=>[String(l.league_id),l]));
  state.discoveryWarnings=results.filter(x=>x===null).length;
  // Fetch predecessors even if this manager joined the league later.
  const attempted=new Set();
  while(isCurrent(gen)){
   const needed=[...new Set([...leagues.values()].map(l=>String(l.previous_league_id||"")).filter(id=>id&&id!=="0"&&!leagues.has(id)&&!attempted.has(id)))];
   if(!needed.length)break;
   needed.forEach(id=>attempted.add(id));
   const extra=await Promise.all(needed.map(id=>optional("/league/"+encodeURIComponent(id))));
   if(!isCurrent(gen))return;
   for(const l of extra){if(l?.league_id)leagues.set(String(l.league_id),l);else state.discoveryWarnings++}
  }
  if(!leagues.size)throw Error("No NFL leagues found for "+who+".");
  state.groups=groupLeagues([...leagues.values()]);state.user=u;
  const params=new URLSearchParams(location.search),preferred=state.groups.find(g=>g.id===params.get("league")||g.seasons.some(l=>String(l.league_id)===params.get("league")))||state.groups.find(g=>/tnt.*dynasty/i.test(g.name))||state.groups[0];
  state.groupId=preferred.id;select.innerHTML=state.groups.map(g=>'<option value="'+esc(g.id)+'">'+esc(g.name)+' ('+esc(g.seasons[0].season)+(g.seasons.length>1?'–'+esc(g.seasons.at(-1).season):'')+')</option>').join("");select.value=state.groupId;
  $("leagueControl").hidden=false;
  try{localStorage.setItem("fantasyTrophyUsername",who)}catch(e){}
  render();
  // Player metadata is shared across every league. Continue to show champions while it loads.
  optional("/players/nfl").then(p=>{if(isCurrent(gen)&&p&&typeof p==="object"){state.players=p;render()}});
  await loadView();
 }catch(e){if(isCurrent(gen)){setError(e.message||String(e));message("");status.textContent="Unable to load"}}
}
form.addEventListener("submit",e=>{e.preventDefault();initLoad()});
$("leagueTab").addEventListener("click",()=>mode("league"));
$("ownerTab").addEventListener("click",()=>mode("owner"));
select.addEventListener("change",()=>{if(dialog.open)dialog.close();if(timelineDialog?.open)timelineDialog.close();state.groupId=select.value;state.ownerId=null;state.requestedOwner=null;resetProfileFilters();render();loadView()});
ownerSelect.addEventListener("change",()=>{state.ownerId=ownerSelect.value;state.requestedOwner=null;resetProfileFilters();updateProfileURL();render()});
timelineDialog?.querySelector("button").addEventListener("click",()=>timelineDialog.close());
timelineDialog?.addEventListener("click",e=>{if(e.target===timelineDialog){const r=timelineDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)timelineDialog.close();}});
content.addEventListener("change",e=>{if(state.mode!=="profile")return;if(e.target.id==="profileTxType"||e.target.id==="profileTxYear"){profileView.type=$("profileTxType").value;profileView.year=$("profileTxYear").value;profileView.limit=30;refreshProfileTransactions();}});
content.addEventListener("toggle",e=>{if(e.target.id==="profileTransactions"&&e.target.isConnected)profileView.open=e.target.open;},true);
content.addEventListener("click",e=>{if(e.target.closest("[data-profile-more]")){profileView.limit+=30;refreshProfileTransactions();return;}const flip=e.target.closest("button[data-flip]");if(flip){const card=flip.closest(".tc-sports-card"),key=state.groupId+":"+flip.dataset.flip,next=!flippedCards.has(key);if(next)flippedCards.add(key);else flippedCards.delete(key);card.classList.toggle("is-flipped",next);flip.setAttribute("aria-pressed",String(next));flip.querySelector(".tc-flip-label").textContent=next?"Show front":"Flip for stats";for(const [selector,hidden] of [[".tc-card-front",next],[".tc-card-back",!next]]){const face=card.querySelector(selector);face.setAttribute("aria-hidden",String(hidden));face.inert=hidden;}return;}const timelineButton=e.target.closest("button[data-timeline]");if(timelineButton&&timelineDialog){timelineOwner=timelineButton.dataset.timeline;timelineDialog.showModal();showTimeline();return;}const button=e.target.closest("button[data-leader]");if(button){openRankDialog(button.dataset.leader);return;}const ownerButton=e.target.closest("button[data-owner]");if(ownerButton){state.ownerId=ownerButton.dataset.owner;mode("owner");}});
$("trophyRankClose").addEventListener("click",()=>dialog.close());
rankSwitch.addEventListener("click",e=>{const button=e.target.closest("button[data-scope]");if(!button||!rankingSelection)return;rankingSelection.all=button.dataset.scope==="all";rankList.scrollTop=0;renderRankDialog()});
dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
dialog.addEventListener("close",()=>{const type=rankingSelection?.type;rankingSelection=null;content.querySelector('button[data-leader="'+type+'"]')?.focus({preventScroll:true})});
for(const container of [content,dialog])container.addEventListener("error",e=>{const t=e.target;if(t?.tagName==="IMG"){const parent=t.parentElement;if(parent)parent.textContent=t.dataset.fallback||"?"}},true);
const query=new URLSearchParams(location.search);try{username.value=query.get("username")||localStorage.getItem("fantasyTrophyUsername")||username.value}catch(e){}
if(state.mode==="league"&&query.get("view")==="owner"){state.mode="owner";$("leagueTab").setAttribute("aria-pressed","false");$("ownerTab").setAttribute("aria-pressed","true")}
initLoad();
})();
