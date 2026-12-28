import { bonusLabel } from '../../models/bonus-label';
import { specialInfo, specialNames } from '../special-inventory/special-inventory.component';
import { Club, Profile, Saved, Summary, trophies } from './stats';

export type Card = 'Player'|'Results'|'Predictions';
export function crest(index: number) {
  const t = trophies[index];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 106" width="200" height="212">
    <defs><linearGradient id="gold" x2="100%" y2="30%"><stop stop-color="#915329"/><stop offset=".25" stop-color="#ffe69c"/><stop offset=".57" stop-color="#c88838"/><stop offset=".8" stop-color="#fff2bf"/><stop offset="1" stop-color="#bd7520"/></linearGradient></defs>
    <path fill="url(#gold)" d="M50 3 93 16V49Q92 80 50 103Q8 80 7 49V16Z"/>
    <path fill="#14242c" d="M50 9 87 20V49Q86 77 50 96Q14 77 13 49V20Z"/>
    <path fill="${t.color}" opacity=".2" d="M50 12 84 22V49Q83 75 50 92Z"/>
    <path fill="none" stroke="${t.color}" stroke-width="1.4" d="M50 14 82 24V49Q81 74 50 90Q19 74 18 49V24Z"/>
    <g stroke="${t.color}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" transform="translate(29 24) scale(1.75)">
      <path d="${specialInfo[t.icon].icon}"/>
    </g>
    <path fill="url(#gold)" d="M24 67H76L71 76H29Z"/><circle fill="#ffe799" cx="50" cy="82" r="2"/>
  </svg>`;
}
export const crestImages = trophies.map((_,i) =>'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(crest(i)));

const aliases: Record<string,string> = {
  'manchester-city':'man-city','manchester-united':'man-united','brighton-&-hove-albion':'brighton',
  'tottenham-hotspur':'tottenham','newcastle-united':'newcastle','west-ham-united':'west-ham',
  'wolverhampton-wanderers':'wolves','leeds-united':'leeds','afc-bournemouth':'bournemouth'
};
function localLogo(club:Club) {
  const slug=club.name.toLowerCase().replace(/ fc$/, '').replaceAll(' ','-');
  return club.logoUrl && /^\/?assets\/logos\/[\w.-]+$/.test(club.logoUrl)
    ? club.logoUrl : '/assets/logos/'+(aliases[slug] ?? slug.replace(/[^a-z-]/g,''))+'.png';
}

// Exported cards always use the dark palette, even in light mode.
const specialColors: Record<NonNullable<Saved['special']>,string> = {
  triple:'#c7a6ff', twin_double:'#86cbff', sniper:'#ff94ac',
  precision:'#65e4f7', second_chance:'#aba7ff', bonus_boost:'#ffbe74'
};
const tierColors = ['','#70efc4','#ffbe74','#c7a6ff'];

function details(p: Saved) {
  const tags: string[] = [];
  if (p.doubled) tags.push(p.special === 'triple' ? '3×' : '2×');
  if (p.special) tags.push(specialNames[p.special]);
  if (p.backupHome != null) tags.push('Backup '+p.backupHome+'–'+p.backupAway);
  return tags.join('  ·  ');
}

export async function renderCard(kind:Card, name:string, data:Profile, summary:Summary, week:number) {
  const player = kind === 'Player', results = kind === 'Results';
  const rows = data.picks.filter(p=>p.gameweek===week && (!results || p.result));
  const round = data.history.find(w=>w.gameweek===week);
  const tall = (p:Saved) => Math.max(p.homeTeam.name.length,p.awayTeam.name.length)>15;
  const clearance = (p:Saved) => details(p) || p.choices.length ? 21 : 0;
  const height = (p:Saved) => results ? 140 + (p.special ? 44 : 0)
    : (tall(p)?42:0) + clearance(p) + 94 + (details(p)?46:0) + p.choices.length*46;
  const c = document.createElement('canvas');
  c.width=1080;
  c.height=player ? 1350 : Math.max(520, (results?540:380)+rows.reduce((n,p)=>n+height(p),0));
  const g = c.getContext('2d')!;
  const mint='#70efc4', white='#f6faf9', gray='#b7c8c9', gold='#ffd176';
  const logos = new Map<string,HTMLImageElement>();
  const paths = player ? crestImages : rows.flatMap(p=>[localLogo(p.homeTeam),localLogo(p.awayTeam)])
    .filter((s):s is string=>!!s && /^\/?assets\/logos\/[\w.-]+$/.test(s));
  await Promise.all([...new Set(['/assets/brand.png',...paths])].map(async src=>{
    const image = new Image();
    image.src=src;
    try { await image.decode(); logos.set(src,image); } catch { /* Team names always appear. */ }
  }));
  const pic = (src:string|undefined,x:number,y:number,size:number)=>{
    const image=src && logos.get(src);
    if(image) g.drawImage(image,x-size/2,y-size/2,size,size);
  };
  const text=(value:string|number,x:number,y:number,size:number,color=white,align:CanvasTextAlign='left',width=975,weight=750)=>{
    g.font=weight+' '+size+'px system-ui,sans-serif';
    g.fillStyle=color; g.textAlign=align; g.textBaseline='middle';
    g.fillText(String(value),x,y,width);
  };
  const detailLine=(p:Saved,label:string,y:number,size:number,color:string)=>{
    if (!p.special) return text(label,540,y,size,color,'center');
    g.save();
    g.font='750 '+size+'px system-ui,sans-serif';
    const width=Math.min(925,g.measureText(label).width);
    const left=540-(width+46)/2;
    text(label,left+46,y,size,color,'left',925);
    g.translate(left,y-18);
    g.scale(1.5,1.5);
    g.strokeStyle=color;
    g.lineWidth=2;
    g.lineCap=g.lineJoin='round';
    g.stroke(new Path2D(specialInfo[p.special].icon));
    g.restore();
  };
  const line=(y:number)=>{g.fillStyle='#36474b';g.fillRect(48,y,984,2)};
  // Keep the full summary on the pitch, up to the start of the table.
  const headerHeight = player ? 505 : results ? 420 : 350;
  const pitch=g.createLinearGradient(0,0,c.width,headerHeight);
  pitch.addColorStop(0,'#111a1c');pitch.addColorStop(1,'#10473e');
  g.fillStyle=pitch;g.fillRect(0,0,c.width,headerHeight);
  g.save();g.translate(850,200);g.rotate(-.49);g.strokeStyle='#ffffff25';g.lineWidth=5;
  g.strokeRect(-310,-206,620,412);g.strokeRect(-310,-106,88,212);g.strokeRect(222,-106,88,212);
  g.beginPath();g.moveTo(0,-206);g.lineTo(0,206);g.stroke();g.beginPath();g.arc(0,0,69,0,Math.PI*2);g.stroke();g.restore();
  // Paint over every marking below the header, including on mobile canvas exports.
  g.fillStyle='#101719';g.fillRect(0,headerHeight,c.width,c.height-headerHeight);
  pic('/assets/brand.png',80,68,64);text('PL Predictions',125,68,40);
  text(kind.toUpperCase(),1028,68,32,mint,'right');
  text(player?name:'Gameweek '+week,48,170,78);
  if(player){
    text(summary.rounds+(summary.rounds===1?' gameweek played':' gameweeks played'),50,258,38,gray);
    [summary.points,data.rank?'#'+data.rank:'—',summary.exact].forEach((v,i)=>{
      text(v,185+355*i,375,76,mint,'center');
      text(['Points','Global rank','Exact scores'][i],185+355*i,453,34,white,'center');
    });
    text('Personal bests',48,590,44);
    [summary.best,summary.most,summary.match ? summary.match.points+' pts · GW'+summary.match.gameweek:'—'].forEach((v,i)=>{
      text(['Gameweek','Exact scores','Match'][i],48,690+i*85,37,gray);
      text(v,1032,690+i*85,37,white,'right',606);
    });
    line(935);text('Trophy cabinet',48,1005,44);
    summary.cabinet.forEach((t,i)=>{
      const x=150+260*i;
      g.globalAlpha=t.wins.length?1:.35;pic(crestImages[i],x,1147,176);g.globalAlpha=1;
      text(t.name,x,1268,30,white,'center',246);
      text(t.wins.length?'×'+t.wins.length:'Locked',x,1310,31,t.wins.length?gold:gray,'center');
    });
  } else {
    text(name,48,303,45,white,'left',results?640:980);
    if(results){
      text((round?.weeklyPoints ?? 0)+' pts',1032,305,59,mint,'right');
      const exact=rows.filter(p=>p.result?.exact).length;
      text(exact+(exact===1?' exact score':' exact scores')+(round?.achievementPoints?'  ·  '+round.achievementPoints+' trophy pts included':''),48,379,36,gray);
    }
    let y=results?500:350;
    if(results){
      text('FIXTURE',48,450,31,gray);
      text('PICK',594,450,31,gray,'center');
      text('FINAL',788,450,31,gray,'center');
      text('PTS',1032,450,31,gray,'right');
    }
    for(const p of rows){
      if(results){
        line(y);
        for(const [club,offset] of [[p.homeTeam,42],[p.awayTeam,98]] as const){
          const src=localLogo(club);
          if(logos.has(src)){
            g.fillStyle=white;g.beginPath();g.arc(70,y+offset,22,0,Math.PI*2);g.fill();
            pic(src,70,y+offset,37);
          }
          text(club.name,108,y+offset,35,white,'left',385);
        }
        const plainDouble=p.doubled && !p.special;
        text(p.home+'–'+p.away,594,y+(plainDouble?50:70),44,p.result?.exact?mint:white,'center',160);
        if(plainDouble) text('2×',594,y+99,32,gold,'center');
        text(p.finalHome+'–'+p.finalAway,788,y+70,44,gray,'center',160);
        text(p.points,1032,y+70,47,white,'right',135);
        const label=details(p);
        if(p.special) detailLine(p,label,y+151,32,specialColors[p.special]);
        y+=height(p);
        continue;
      }
      const extra=tall(p)?21:0;
      line(y);y+=47+extra;
      const score=p.home+'–'+p.away;
      for(const [team,x,align] of [[p.homeTeam.name,349,'right'],[p.awayTeam.name,731,'left']] as const) {
        const spaces=Array.from(team.matchAll(/ /g),m=>m.index!);
        if (team.length>15 && spaces.length) {
          const split=spaces.sort((a,b)=>Math.abs(a-team.length/2)-Math.abs(b-team.length/2))[0];
          text(team.slice(0,split),x,y-20,36,white,align,318);
          text(team.slice(split+1),x,y+20,36,white,align,318);
        } else text(team,x,y,39,white,align,318);
      }
      for(const [club,x] of [[p.homeTeam,398],[p.awayTeam,682]] as const) {
        const src=localLogo(club);
        if (logos.has(src)) {
          g.fillStyle='#fff';g.beginPath();g.arc(x,y,30,0,Math.PI*2);g.fill();
          pic(src,x,y,49);
        }
      }
      text(score,540,y,53,p.doubled?gold:white,'center',186);
      y+=extra+clearance(p);
      if(details(p)) detailLine(p,details(p),y+=46,32,p.special?specialColors[p.special]:gold);
      for(const choice of p.choices) text(bonusLabel(choice,p)+' (+'+choice.points+')',540,y+=46,33,tierColors[choice.points],'center');
      y+=47;
    }
  }
  return c.toDataURL('image/png');
}
