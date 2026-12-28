import {Profile, Saved, stats, Week} from './stats';
import {renderCard} from './cards';

const saved:Saved = {
  id:21,gameweek:19,home:2,away:0,finalHome:2,finalAway:0,backupHome:null,backupAway:null,
  homeTeam:{id:1,name:'Arsenal'},awayTeam:{id:2,name:'Chelsea'},
  doubled:false,special:null,points:8,bonusPoints:1,baseBonusPoints:1,bonusHits:1,
  result:{margin:true,outcome:true,exact:true,specialGain:0,pending:1}, upcoming:false,
  choices:[{kind:'total_at_least',threshold:2,points:1,probability:.6},
    {kind:'half_goalless',half:'first',points:3,probability:.2}]
};
const week:Week = {gameweek:19,weeklyPoints:8,achievementPoints:0,overallPoints:8,overallRank:1,
  weeklyRank:1,awards:[],capturedAt:null,originalWeeklyPoints:null,originalOverallPoints:null,
  originalWeeklyRank:null,originalOverallRank:null};
const profile:Profile = {rank:1,movement:null,history:[week],picks:[saved]};

describe('Profile records',()=>{
  it('counts scored fixtures once, excludes unresolved bonuses and keeps future picks out of records',()=>{
    const s=stats({...profile,picks:[saved,{...saved,gameweek:20,result:null,upcoming:true}]});
    expect(s.count).toBe(1);
    expect(s.points).toBe(8);
    expect(s.teams.map(t=>t.points)).toEqual([8,8]);
    expect([s.bonuses,s.pending,s.hits]).toEqual([1,1,1]);
  });
  it('includes active weeks in total points, excludes them from week records and honors period filters',()=>{
    const p={...profile,picks:[saved,{...saved,gameweek:18,points:0},{...saved,gameweek:20,points:12}],
      history:[{...week,gameweek:18,weeklyPoints:0},week]};
    expect(stats(p).worst).toBe('0 pts · GW18');
    expect(stats(p).best).toBe('8 pts · GW19');
    expect(stats(p,1).points).toBe(0);
    expect(stats(p,2).points).toBe(20);
    expect(stats(p,2).rounds).toBe(2);
    expect(stats({...profile,picks:[],history:[]}).best).toBe('—');
  });
  it('includes award points once and counts each earned crest',()=>{
    const s=stats({...profile,history:[{...week,achievementPoints:3,weeklyPoints:11,
      awards:[{trophy:'sharpshooter',points:3}]}]});
    expect(s.points).toBe(11);
    expect(s.match.points).toBe(8);
    expect(s.cabinet[0].wins.length).toBe(1);
  });
  it('keeps the pitch behind the summary and out of the table in exported PNGs', async () => {
    for (const [kind, edge] of [['Predictions',350], ['Results',420], ['Player',505]] as const) {
      const image = new Image();
      image.src = await renderCard(kind,'Player',profile,stats(profile),19);
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const g = canvas.getContext('2d')!;
      g.drawImage(image,0,0);
      expect(g.getImageData(1000,edge-1,1,1).data[1]).withContext(kind).toBeGreaterThan(50);
      // Skip the two-pixel divider under the Predictions summary.
      const strip = g.getImageData(0,edge+2,image.width,4).data;
      expect(strip.every((value,i) => value === [16,23,25,255][i%4])).withContext(kind).toBeTrue();
    }
  });
  it('exports all three PNGs and keeps both picks and a compact special label',async()=>{
    const text=spyOn(CanvasRenderingContext2D.prototype,'fillText').and.callThrough();
    const data={...profile,picks:[{...saved,special:'sniper' as const,doubled:true}]};
    for(const type of ['Player','Results','Predictions'] as const) {
      expect(await renderCard(type,'Player',data,stats(data),19)).toMatch(/^data:image\/png;base64,/);
    }
    const labels=text.calls.allArgs().map(a=>a[0]);
    expect(labels).toEqual(jasmine.arrayContaining(['FIXTURE','PICK','FINAL','PTS']));
    expect(labels.some(label=>String(label).startsWith('Pick '))).toBeFalse();
    expect(labels).toContain('2×  ·  Sniper');
    expect(labels).toContain('2+ total goals (+1)');
    expect(labels).toContain('No goals in the first half (+3)');
    expect(labels).not.toContain('+6 if exact');
  });
});
