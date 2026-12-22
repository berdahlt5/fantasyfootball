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
  owner:["Owner of the Year",7,"gold"],
  record:["All-Time Record",8,"glass"],
  playoff:["Playoff Performance",9,"gold"],
  seasonPoints:["Most Points in a Single Season",10,"glass"],
  weekPoints:["Most Points in a Single Week",11,"glass"],
  trader:["Best Trader",12,"glass"],
  bestTrade:["Best Trade",12,"glass"],
  worstTrade:["Worst Trade",5,"silver"],
  bestPick:["Best Draft Pick",13,"glass"],
  worstPick:["Worst Draft Pick",5,"silver"]
};
const regularWeeks = l => Math.max(0,Math.min(18,num(l.settings?.playoff_week_start||15)-1));
const ownerKey = r => r.owner_id?String(r.owner_id):null;
const rosterIdentity = (r,users) => {
 const u=users.find(x=>String(x.user_id)===String(r.owner_id))||{};
 return {id:String(r.roster_id),owner:ownerKey(r),name:u.metadata?.team_name||u.display_name||("Team "+r.roster_id),manager:u.display_name||"",avatar:u.avatar||null,w:num(r.settings?.wins),l:num(r.settings?.losses),t:num(r.settings?.ties),pf:points(r,"fpts"),max:points(r,"ppts")};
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
 return {league,teams,br,last,through,regularComplete:completed,playoffCount,byId,matchups:new Map(),tx:new Map(),matchupsOK:false,txOK:false};
}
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
function careerRankings(contexts) {
 const totals=new Map();
 for(const c of contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season))){
  if(!c.regularComplete)continue;
  for(const t of c.teams){
   if(!t.owner||!t.games)continue;
   if(!totals.has(t.owner))totals.set(t.owner,{...t,w:0,l:0,t:0,games:0,finishes:[],titles:0,seasons:0});
   const v=totals.get(t.owner);v.name=t.name;v.manager=t.manager;v.avatar=t.avatar;
   v.w+=t.w;v.l+=t.l;v.t+=t.t;v.games+=t.games;v.seasons++;
   const rank=c.br.placements.get(t.id);
   if(c.br.champion&&rank!=null){v.finishes.push(rank);if(rank===1)v.titles++;}
  }
 }
 const rows=[...totals.values()];
 const record=rows.slice().sort((a,b)=>(b.w+.5*b.t)/b.games-(a.w+.5*a.t)/a.games||b.w-a.w||b.games-a.games||a.name.localeCompare(b.name));
 const playoff=rows.filter(t=>t.finishes.length).sort((a,b)=>average(a.finishes)-average(b.finishes)||b.titles-a.titles||b.finishes.length-a.finishes.length||a.name.localeCompare(b.name));
 return {record,playoff,playoffUnranked:record.filter(t=>!t.finishes.length),...leagueRecordRankings(contexts)};
}
function careerLeaders(contexts,rankings=careerRankings(contexts)){
 return {record:rankings.record[0],playoff:rankings.playoff[0],seasonPoints:rankings.seasonPoints[0],weekPoints:rankings.weekPoints[0],trader:rankings.trader.find(t=>t.score>0)};
}
function bestPerFranchise(rows){
 const seen=new Set();
 return rows.filter(t=>{const key=t.owner||t.year+":"+t.id;if(seen.has(key))return false;seen.add(key);return true;});
}
// A league-relative tier board combines career win rate and completed playoff outcomes.
const tierNames=["Hall of Fame","Pro Bowl","Average","Practice Squad","Pee Wee League"];
function franchiseTiers(contexts){
 const rows=new Map();
 for(const c of contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season))){
  if(!c.regularComplete)continue;
  for(const t of c.teams){
   if(!t.owner||!t.games)continue;
   const v=rows.get(t.owner)||{...t,w:0,l:0,t:0,games:0,post:[],titles:0};
   v.name=t.name;v.manager=t.manager;v.avatar=t.avatar;
   v.w+=t.w;v.l+=t.l;v.t+=t.t;v.games+=t.games;
   if(c.br.champion){const rank=c.br.placements.get(t.id);if(rank===1)v.titles++;v.post.push(rank!=null?1-(rank-1)/Math.max(1,c.teams.length-1):0);}
   rows.set(t.owner,v);
  }
 }
 const scored=[...rows.values()].map(t=>{
  const win=(t.w+.5*t.t)/t.games;return {...t,score:t.post.length ? .65*win+.35*average(t.post) : win};
 }).sort((a,b)=>b.score-a.score||b.titles-a.titles||b.w-a.w||a.name.localeCompare(b.name));
 return scored.map((t,i)=>{const q=scored.length>1?i/(scored.length-1):0;return {...t,rank:i+1,tier:q<=.15?0:q<=.40?1:q<=.70?2:q<=.88?3:4};});
}
function playerName(id,players,metadata){
 const p=players?.[String(id)]||{};
 return p.full_name||[p.first_name||metadata?.first_name,p.last_name||metadata?.last_name].filter(Boolean).join(" ")||"Player "+id;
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
function heldProduction(contexts,owner,player,year,afterWeek){
 let score=0,weeks=0;
 for(const c of contexts){
  const y=num(c.league.season);if(y<year)continue;
  const start=y===year?afterWeek+1:1;
  if(start>c.through)continue;
  if(!c.matchupsOK)return null;
  const team=c.teams.find(t=>t.owner===owner);
  if(!team)return weeks?{score,weeks}:null;
  for(let w=start;w<=c.through;w++){
   const m=arr(c.matchups.get(w)).find(x=>String(x.roster_id)===team.id);
   if(!m||!Array.isArray(m.players))return null;
   weeks++;
   if(!m.players.map(String).includes(player))return {score,weeks};
   const i=arr(m.starters).map(String).indexOf(player);
   if(i>=0)score+=num(m.players_points?.[player]??m.starters_points?.[i]);
  }
 }
 return weeks?{score,weeks}:null;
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
function ownerTradeGrades(contexts,owner,players){
 const sorted=contexts.slice().sort((a,b)=>num(a.league.season)-num(b.league.season));
 const results=[],partial=[];let excluded=0,total=0,seasons=0,draftDeals=0;
 for(const c of sorted){
  const fromYear=num(c.league.season),team=c.teams.find(t=>t.owner===owner);if(!team||!c.historyTxOK)continue;seasons++;
  for(const tx of uniqueTransactions(c)){
   if(tx.type!=="trade")continue;
   const involved=arr(tx.roster_ids).map(String).includes(team.id)||Object.values(tx.adds||{}).map(String).includes(team.id)||Object.values(tx.drops||{}).map(String).includes(team.id)||arr(tx.draft_picks).some(p=>[p.owner_id,p.previous_owner_id].map(String).includes(team.id));
   if(!involved)continue;total++;
   const assets=[],adds=tx.adds||{},drops=tx.drops||{},got=[],sent=[];
   let invalid=false,score=0,observed=0,hasPick=false;
   const list=(to,name)=>{(String(to)===team.id?got:sent).push(name);};
   for(const [id,dest] of Object.entries(adds)){
    const to=String(dest),from=String(drops[id]??"");
    if(to!==team.id&&from!==team.id)continue;
    const name=playerName(id,players);list(to,name);
    if(!from||to===from){invalid=true;continue;}
    assets.push({id:String(id),to,from,year:fromYear,week:tx.week});
   }
   for(const [id,from] of Object.entries(drops))if(String(from)===team.id&&adds[id]==null){invalid=true;sent.push(playerName(id,players));}
   for(const pick of arr(tx.draft_picks)){
    const to=String(pick.owner_id),from=String(pick.previous_owner_id);
    if(to!==team.id&&from!==team.id)continue;
    hasPick=true;
    const recipient=c.byId.get(to)?.owner,resolved=recipient?resolvePickAsset(sorted,pick,recipient):null;
    const label=pick.season+" R"+pick.round+" pick";
    if(!resolved){invalid=true;list(to,label);continue;}
    list(to,playerName(resolved.id,players,resolved.metadata)+" ("+label+")");
    assets.push({id:resolved.id,to,from,year:resolved.year,week:resolved.year===fromYear?tx.week:0});
   }
   if(hasPick)draftDeals++;
   for(const fee of arr(tx.waiver_budget))if([fee.sender,fee.receiver].map(String).includes(team.id)&&num(fee.amount)!==0){invalid=true;list(fee.receiver,"$"+num(fee.amount)+" FAAB");}
   for(const a of assets){
    const recipient=c.byId.get(a.to)?.owner;
    const prod=recipient?heldProduction(sorted,recipient,a.id,a.year,a.week):null;
    if(!prod){invalid=true;continue;}
    observed++;
    score+=(a.to===team.id?1:-1)*prod.score;
   }
   if(!got.length||!sent.length||!assets.length||!observed){excluded++;continue;}
   const record={score,year:fromYear,week:tx.week,got,sent,id:tx.transaction_id||"",partial:invalid};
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
 return {best,worst,displayBest,displayWorst,graded:results.length,total,excluded,seasons,draftDeals,wins:results.filter(r=>r.score>0).length,losses:results.filter(r=>r.score<0).length,net:results.reduce((sum,r)=>sum+r.score,0)};
}
function tradeReputation(stats){
 if(!stats.seasons)return {label:"History unavailable",style:"neutral"};
 const rate=stats.total/stats.seasons;
 if(stats.graded>=3&&stats.wins/stats.graded>=.70&&stats.net>0)return {label:"Master Fleecer",style:"gold"};
 if(stats.graded>=3&&stats.losses/stats.graded>=.70&&stats.net<0)return {label:"Fleece Magnet",style:"warn"};
 if(rate<1.5)return {label:"Trade Minimalist",style:"neutral"};
 if(rate>=3)return {label:"Wheel & Dealer",style:"glass"};
 if(stats.draftDeals>=2&&stats.draftDeals/stats.total>=.5)return {label:"Pick Broker",style:"glass"};
 if(stats.graded<3)return {label:"Unproven Trader",style:"neutral"};
 if(stats.wins>stats.losses&&stats.net>0)return {label:"Savvy Trader",style:"green"};
 if(stats.losses>stats.wins&&stats.net<0)return {label:"Risk Taker",style:"warn"};
 return {label:"Fair Dealer",style:"glass"};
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
   if(String(draft.type).toLowerCase()==="auction")continue;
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
const Core={makeContext,regularAwards,podiumAwards,careerLeaders,careerRankings,bestPerFranchise,franchiseTiers,ownerTradeGrades,tradeReputation,ownerDraftGrades,heldProduction,calculateTransactionImpact,groupLeagues,bracketInfo};
if(typeof module!=="undefined"&&module.exports)module.exports=Core;
if(typeof document==="undefined")return;
const $=id=>document.getElementById(id),form=$("trophyForm"),username=$("trophyUsername"),select=$("trophyLeague"),content=$("trophyContent"),progress=$("trophyProgress"),status=$("trophyStatus"),error=$("trophyError");
const ownerSelect=$("trophyOwner");
const state={mode:"league",ownerId:null,user:null,groups:[],groupId:null,contexts:new Map(),jobs:new Map(),errors:new Map(),players:{},generation:0,loading:false,discoveryWarnings:0};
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
 return regularAwards(c,prev?state.contexts.get(String(prev.league_id)):null,state.players);
}
const leaderLabels={record:"Best all-time record",playoff:"Best average playoff finish",seasonPoints:titles.seasonPoints[0],weekPoints:titles.weekPoints[0],trader:titles.trader[0]};
const leaderTypes=Object.keys(leaderLabels);
const leaderNotes={
 record:"Career regular-season win percentage; ties are half a win.",
 playoff:"Average finish across completed playoff appearances. Teams without a completed appearance are unranked.",
 seasonPoints:"Actual regular-season points for, from completed regular seasons.",
 weekPoints:"Actual lineup points in a played regular-season week.",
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
 if(type==="seasonPoints")return {stat:fixed(t.score,2),note:String(t.year)+" regular season",unit:"Fantasy pts"};
 if(type==="weekPoints")return {stat:fixed(t.score,2),note:t.year+" · Week "+t.week,unit:"Fantasy pts"};
 return {stat:(t.score>0?"+":"")+fixed(t.score,1),note:t.seasons?t.seasons+" season"+(t.seasons===1?"":"s")+" with trades":"No graded trades",unit:"Net starter pts"};
}
function leaderMarkup(type,t){
 const label=leaderLabels[type],details=t?leaderDetails(type,t):null;
 const missing=type==="trader"?"No positive trade impact recorded":"Not available yet";
 return '<button type="button" class="tc-leader tc-glass tc-leader-button" data-leader="'+type+'" aria-haspopup="dialog" aria-label="View '+esc(label)+' rankings">'+icon(type)+'<span class="tc-leader-copy"><span class="tc-kicker">'+esc(label)+'</span><span class="tc-leader-name">'+esc(t?.name||missing)+'</span>'+(details?'<span class="tc-sub">'+esc(details.note)+'</span>':'')+'</span>'+(details?'<span class="tc-leader-stat">'+esc(details.stat)+'<small>'+esc(details.unit)+'</small></span>':'')+'<span class="tc-rank-cue">View rankings <span aria-hidden="true">›</span></span></button>';
}
const dialog=$("trophyRankDialog"),rankTitle=$("trophyRankTitle"),rankLeague=$("trophyRankLeague"),rankNotes=$("trophyRankNotes"),rankList=$("trophyRankList"),rankSwitch=$("trophyRankSwitch"),rankSummary=$("trophyRankSummary");
let rankingSelection=null;
function rankingsHtml(type,rows,unranked){
 const entry=(t,i,unranked=false)=>{
  const d=leaderDetails(type,t);
  return '<tr'+(!unranked&&i===0?' class="tc-rank-first"':'')+'><td class="tc-rank-position">'+(unranked?"—":i+1)+'</td><td><div class="tc-rank-team">'+avatar(t)+'<div><strong>'+esc(t.name)+'</strong><span>'+esc(d.note)+'</span></div></div></td><td class="tc-rank-value">'+esc(d.stat)+'<small>'+esc(d.unit)+'</small></td></tr>';
 };
 return '<table class="tc-rank-table"><thead><tr><th scope="col">Rank</th><th scope="col">Team / owner</th><th scope="col">Result</th></tr></thead><tbody>'+rows.map((t,i)=>entry(t,i)).join("")+unranked.map(t=>entry(t,0,true)).join("")+'</tbody></table>';
}
function renderRankDialog(){
 if(!rankingSelection||!dialog.open)return;
 const g=state.groups.find(g=>g.id===rankingSelection.groupId);
 if(!g)return;
 const type=rankingSelection.type,contexts=currentContexts(g),rankings=careerRankings(contexts),scoring=type==="seasonPoints"||type==="weekPoints";
 const all=rankings[type],rows=scoring&&!rankingSelection.all?bestPerFranchise(all):all,unranked=type==="playoff"?rankings.playoffUnranked:[];
 rankTitle.textContent=leaderLabels[type];
 rankLeague.textContent=g.name;
 rankNotes.textContent=leaderNotes[type];
 rankSwitch.hidden=!scoring;
 [...rankSwitch.querySelectorAll("button")].forEach(b=>b.setAttribute("aria-pressed",String((b.dataset.scope==="all")===rankingSelection.all)));
 const incomplete=g.seasons.some(l=>!state.contexts.has(String(l.league_id)))||contexts.some(c=>c.through&&(!c.matchupsOK||(c.regularComplete&&!c.txOK)));
 rankSummary.textContent=rows.length+" "+(scoring&&rankingSelection.all?"recorded results":"ranked franchises")+(unranked.length?" · "+unranked.length+" unranked":"")+(incomplete?" · Available history only":"");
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
 const contexts=currentContexts(g),leaders=careerLeaders(contexts);
 const incomplete=g.seasons.some(l=>!state.contexts.has(String(l.league_id)))||contexts.some(c=>c.through&&(!c.matchupsOK||(c.regularComplete&&!c.txOK)));
 return '<section class="tc-section"><div class="tc-heading"><div><h2>Franchise leaders</h2><p>'+esc(g.name)+' · '+contexts.filter(c=>c.regularComplete).length+' completed regular season(s) loaded</p></div></div><div class="tc-leaders">'+leaderMarkup("record",leaders.record)+leaderMarkup("playoff",leaders.playoff)+'</div><div class="tc-leaders tc-record-leaders">'+["seasonPoints","weekPoints","trader"].map(type=>leaderMarkup(type,leaders[type])).join("")+'</div>'+(incomplete?'<p class="tc-sub">Records reflect available history; weekly or trade data may still be loading or incomplete.</p>':'')+'</section>'+tierMarkup(contexts)+'<section class="tc-section"><div class="tc-heading"><div><h2>League champions &amp; awards</h2><p>Newest season first</p></div></div><div class="tc-years">'+g.seasons.map(l=>{let ctx=state.contexts.get(String(l.league_id));return ctx?seasonMarkup(ctx,g):'<div class="tc-empty">'+esc(l.season)+' · '+(state.errors.has(String(l.league_id))?"History unavailable. Reload to retry.":"Loading season…")+'</div>'}).join("")+'</div></section>';
}
function repBadge(reputation){return '<span class="tc-reputation tc-rep-'+reputation.style+'">'+esc(reputation.label)+'</span>';}
function tierMarkup(contexts){
 const rows=franchiseTiers(contexts).map(t=>({...t,reputation:tradeReputation(ownerTradeGrades(contexts,t.owner,state.players))}));
 if(!rows.length)return "";
 return '<section class="tc-section"><div class="tc-heading"><div><h2>Franchise tiers</h2><p>Career record &amp; playoff results</p></div></div><div class="tc-tier-board tc-glass">'+tierNames.map((name,i)=>'<div class="tc-tier tc-tier-'+i+'"><div class="tc-tier-label">'+esc(name)+'</div><div class="tc-tier-teams">'+(rows.filter(t=>t.tier===i).map(t=>'<button type="button" class="tc-tier-team" data-owner="'+esc(t.owner)+'" aria-label="View '+esc(t.name)+' trophy case"><span class="tc-tier-rank">#'+t.rank+'</span>'+avatar(t)+'<span class="tc-tier-name"><strong>'+esc(t.name)+'</strong>'+repBadge(t.reputation)+'</span></button>').join("")||'<span class="tc-sub">—</span>')+'</div></div>').join("")+'</div></section>';
}
function syncOwnerSelect(g){
 const controls=$("ownerControl");controls.hidden=state.mode!=="owner"||!g;
 if(state.mode!=="owner"||!g)return;
 const owners=new Map();
 for(const c of currentContexts(g).slice().sort((a,b)=>num(a.league.season)-num(b.league.season)))for(const t of c.teams)if(t.owner)owners.set(t.owner,t);
 const me=String(state.user.user_id);
 const options=[...owners.values()].sort((a,b)=>a.name.localeCompare(b.name));
 const selected=state.ownerId&&owners.has(state.ownerId)?state.ownerId:owners.has(me)?me:options[0]?.owner||me;
 if(owners.size)state.ownerId=selected;
 ownerSelect.innerHTML=options.length?options.map(t=>'<option value="'+esc(t.owner)+'">'+esc(t.name)+'</option>').join(""):'<option value="'+esc(me)+'">'+esc(state.user.display_name||state.user.username||username.value)+'</option>';
 ownerSelect.value=selected;
}
function highlightsMarkup(contexts,id,trade){
 const draft=ownerDraftGrades(contexts,id,state.players);
 const signed=n=>(n>0?"+":"")+fixed(n);
 const tcard=(type,t)=>'<article class="tc-highlight tc-glass '+((t?t.score>=0:type==="bestTrade")?"positive":"negative")+'"><div class="tc-highlight-title">'+icon(type)+'<strong>'+titles[type][0]+'</strong>'+(t?.partial?'<span class="tc-highlight-pending">Provisional</span>':'')+'</div>'+(t?'<div class="tc-highlight-assets"><div><span>Received</span><strong>'+esc(t.got.join(", "))+'</strong></div><div><span>Sent</span><strong>'+esc(t.sent.join(", "))+'</strong></div></div><div class="tc-highlight-bottom"><strong>'+signed(t.score)+(t.partial?' observed pts':' pts')+'</strong><span>'+t.year+' · Week '+t.week+(t.partial?' · Picks/assets ungraded':'')+'</span></div>':'<div class="tc-highlight-empty">No '+((t?t.score>=0:type==="bestTrade")?"positive":"negative")+' graded trade</div>')+'</article>';
 const dcard=(type,d)=>'<article class="tc-highlight tc-glass '+(type==="bestPick"?"positive":"negative")+'"><div class="tc-highlight-title">'+icon(type)+'<strong>'+titles[type][0]+'</strong></div>'+(d?'<div class="tc-highlight-player">'+avatar({},d.playerId)+'<div><strong>'+esc(d.name)+'</strong><span>'+d.year+' · Pick '+d.pick+'</span></div></div><div class="tc-highlight-bottom"><strong>'+signed(d.score)+' pts/yr</strong><span>vs. nearby picks</span></div>':'<div class="tc-highlight-empty">No '+(type==="bestPick"?"positive":"negative")+' graded pick</div>')+'</article>';
 return '<section class="tc-section"><div class="tc-heading"><div><h2>Career highlights</h2><p>'+trade.graded+' graded trades · '+draft.graded+' graded draft picks'+(trade.excluded?' · '+trade.excluded+' trades ungraded':'')+'</p></div></div><div class="tc-highlights">'+tcard("bestTrade",trade.displayBest)+tcard("worstTrade",trade.displayWorst)+dcard("bestPick",draft.best)+dcard("worstPick",draft.worst)+'</div></section>';
}
function ownerMarkup(g){
 if(!g)return '<div class="tc-empty">No league selected.</div>';
 const contexts=currentContexts(g),id=String(state.ownerId||state.user.user_id),entries=[],career=[];
 const latest=contexts.slice().sort((a,b)=>num(b.league.season)-num(a.league.season)).map(c=>c.teams.find(t=>t.owner===id)).find(Boolean);
 const user=latest||{name:state.user.display_name||state.user.username||username.value,avatar:state.user.avatar};
 const leaders=careerLeaders(contexts);
 if(leaders.record?.owner===id)career.push(award("record",leaders.record,pct((leaders.record.w+.5*leaders.record.t)/leaders.record.games)+" win rate",""));
 if(leaders.playoff?.owner===id)career.push(award("playoff",leaders.playoff,fixed(average(leaders.playoff.finishes),2)+" avg. place",""));
 for(const type of ["seasonPoints","weekPoints","trader"]){
  const t=leaders[type];if(t?.owner===id){const {stat,note,unit}=extraLeaderDetails(type,t);career.push(award(type,t,stat+" "+unit,note));}
 }
 for(const c of contexts){
  const all=[...podiumAwards(c),...awardsFor(c,g)].filter(a=>a.team.owner===id);
  if(all.length)entries.push({year:num(c.league.season),final:!!c.br.champion,all});
 }
 entries.sort((a,b)=>b.year-a.year);
 const finalAwards=entries.filter(e=>e.final).flatMap(e=>e.all),count=type=>finalAwards.filter(a=>a.type===type).length;
 const countCards=[["Championships",count("champion")],["Podium finishes",count("champion")+count("runnerup")+count("third")],["Owner of the Year",count("owner")],["Season awards",finalAwards.filter(a=>!["champion","runnerup","third","tank","under"].includes(a.type)).length]];
 const tier=franchiseTiers(contexts).find(t=>t.owner===id);
 const trade=ownerTradeGrades(contexts,id,state.players),reputation=tradeReputation(trade);
 const incomplete=contexts.some(c=>!c.historyTxOK||!c.draftsOK)||contexts.length<g.seasons.length;
 return '<section class="tc-section"><div class="tc-owner-head tc-glass">'+avatar(user)+'<div><div class="tc-kicker">Career trophy case</div><h2>'+esc(user.name)+'</h2><div class="tc-sub">'+esc(g.name)+' · '+contexts.filter(c=>c.teams.some(t=>t.owner===id)).length+' seasons'+(tier?' · '+tierNames[tier.tier]:'')+'</div><div class="tc-owner-rep">'+repBadge(reputation)+'</div></div></div><div class="tc-owner-counts">'+countCards.map(([label,value])=>'<article class="tc-count tc-glass"><div class="tc-kicker">'+label+'</div><strong>'+value+'</strong></article>').join("")+'</div>'+highlightsMarkup(contexts,id,trade)+(incomplete?'<p class="tc-sub">Some trade or draft history is still loading or unavailable.</p>':'')+(career.length?'<div class="tc-heading"><h2>Career distinctions</h2></div><div class="tc-awards" style="margin-bottom:22px">'+career.map(a=>cardMarkup([a])).join("")+'</div>':'')+'<div class="tc-heading"><h2>Season accolades</h2></div>'+(entries.length?entries.map(e=>'<article class="tc-owner-group tc-glass"><h3>'+e.year+(e.final?'':' · Provisional')+'</h3><div class="tc-awards">'+groupedCards(e.all)+'</div></article>').join(""):'<div class="tc-empty">'+(state.loading?"Scanning season history…":"No recorded accolades found.")+'</div>')+'</section>';
}
function render(){
 if(!state.user){content.innerHTML="";return;}
 const group=state.groups.find(g=>g.id===state.groupId);
 syncOwnerSelect(group);
 content.innerHTML=state.mode==="league"?(group?leagueMarkup(group):'<div class="tc-empty">No leagues found.</div>'):ownerMarkup(group);
 const list=group?.seasons||[];
 const done=list.filter(l=>state.contexts.has(String(l.league_id))||state.errors.has(String(l.league_id))).length;
 const missing=list.filter(l=>state.errors.has(String(l.league_id))).length;
 status.textContent=done<list.length?"Loading history":missing?"Partial history":"History loaded";
 message(done<list.length?"Loaded "+done+" of "+list.length+" league seasons…":missing?missing+" season(s) could not be retrieved. Use Load history to retry.":"");
 if(state.discoveryWarnings)setError("Some season lookups did not finish. The league list may be incomplete. Use Load history to retry.");
 if(dialog.open)renderRankDialog();
}
async function loadSeason(l,gen){
 const id=String(l.league_id);
 if(state.contexts.has(id)||state.errors.has(id))return;
 if(state.jobs.has(id))return state.jobs.get(id);
 const job=(async()=>{
  try{
   const [rosters,users,br]=await Promise.all([get(pathFor(l,"rosters")),get(pathFor(l,"users")),get(pathFor(l,"winners_bracket"))]);
   if(!Array.isArray(rosters)||!rosters.length||!Array.isArray(users))throw Error("Roster history missing");
   let c=makeContext(l,rosters,users,arr(br));
   const weeks=Array.from({length:c.through},(_,i)=>i+1);
   const txWeeks=Array.from({length:18},(_,i)=>i+1);
   const [m,t,drafts]=await Promise.all([
     Promise.all(weeks.map(w=>optional(pathFor(l,"matchups/"+w)))),
     Promise.all(txWeeks.map(w=>optional(pathFor(l,"transactions/"+w)))),
     optional(pathFor(l,"drafts"))
   ]);
   c.matchupsOK=weeks.length>0&&m.every(rows=>Array.isArray(rows)&&rows.length>=c.teams.length&&rows.every(r=>r.players_points&&Array.isArray(r.starters)));
   c.txOK=weeks.length>0&&weeks.every(w=>Array.isArray(t[w-1]));
   c.historyTxOK=weeks.length>0&&t.every(Array.isArray);
   c.historyTx=new Map(txWeeks.filter(w=>Array.isArray(t[w-1])).map(w=>[w,t[w-1]]));
   weeks.forEach((w,i)=>{if(Array.isArray(m[i]))c.matchups.set(w,m[i]);if(Array.isArray(t[w-1]))c.tx.set(w,t[w-1])});
   const completeDrafts=arr(drafts).filter(d=>d.status==="complete"&&d.draft_id);
   const picked=await Promise.all(completeDrafts.map(d=>optional("/draft/"+encodeURIComponent(d.draft_id)+"/picks")));
   c.draftsOK=Array.isArray(drafts)&&picked.every(Array.isArray);
   c.drafts=completeDrafts.flatMap((draft,i)=>Array.isArray(picked[i])?[{draft,picks:picked[i]}]:[]);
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
 const gen=++state.generation;cache.clear();state.contexts=new Map();state.jobs=new Map();state.errors=new Map();state.user=null;state.ownerId=null;state.groups=[];state.players={};state.discoveryWarnings=0;
 setError("");content.innerHTML="";$("leagueControl").hidden=true;$("ownerControl").hidden=true;status.textContent="Finding leagues";message("Looking up Sleeper history…");
 try{
  const [u,nfl]=await Promise.all([get("/user/"+encodeURIComponent(who)),optional("/state/nfl")]);
  if(!isCurrent(gen))return;
  if(!u?.user_id)throw Error("Sleeper username not found.");
  const userId=encodeURIComponent(u.user_id),current=Math.max(2017,num(nfl?.season)||new Date().getFullYear());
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
select.addEventListener("change",()=>{if(dialog.open)dialog.close();state.groupId=select.value;state.ownerId=null;render();loadView()});
ownerSelect.addEventListener("change",()=>{state.ownerId=ownerSelect.value;render()});
content.addEventListener("click",e=>{const button=e.target.closest("button[data-leader]");if(button){openRankDialog(button.dataset.leader);return;}const ownerButton=e.target.closest("button[data-owner]");if(ownerButton){state.ownerId=ownerButton.dataset.owner;mode("owner");}});
$("trophyRankClose").addEventListener("click",()=>dialog.close());
rankSwitch.addEventListener("click",e=>{const button=e.target.closest("button[data-scope]");if(!button||!rankingSelection)return;rankingSelection.all=button.dataset.scope==="all";rankList.scrollTop=0;renderRankDialog()});
dialog.addEventListener("click",e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close()}});
dialog.addEventListener("close",()=>{const type=rankingSelection?.type;rankingSelection=null;content.querySelector('button[data-leader="'+type+'"]')?.focus({preventScroll:true})});
for(const container of [content,dialog])container.addEventListener("error",e=>{const t=e.target;if(t?.tagName==="IMG"){const parent=t.parentElement;if(parent)parent.textContent=t.dataset.fallback||"?"}},true);
const query=new URLSearchParams(location.search);try{username.value=query.get("username")||localStorage.getItem("fantasyTrophyUsername")||username.value}catch(e){}
if(query.get("view")==="owner"){state.mode="owner";$("leagueTab").setAttribute("aria-pressed","false");$("ownerTab").setAttribute("aria-pressed","true")}
initLoad();
})();
