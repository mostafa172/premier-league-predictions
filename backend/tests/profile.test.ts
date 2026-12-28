import { afterEach, expect, it, vi } from 'vitest';
import { performance } from '../src/services/profile';
import { predictionsController } from '../src/controllers/predictions.controller';
import * as profile from '../src/services/profile';

afterEach(()=>vi.restoreAllMocks());
const pick: Parameters<typeof performance>[0]={
  gameweek:19, home:0, away:1, backupHome:2, backupAway:1, finalHome:2, finalAway:1,
  doubled:true, special:'second_chance',points:14, bonusPoints:0, bonusHits:0, baseBonusPoints:0,
  missingHalf:true, choices:[]
};

it('credits the scoring Second Chance line once, keeping the primary on ties',()=>{
  expect(performance(pick)).toMatchObject({exact:true,margin:true,outcome:true,backupWins:true,specialGain:12});
  expect(performance({...pick,backupHome:3,backupAway:0,points:2})).toMatchObject({backupWins:false,outcome:false,specialGain:0});
  expect(performance({...pick,finalHome:null})).toBeNull();
});
it('isolates boost rewards and unresolved half choices',()=>{
  const row={...pick,special:'bonus_boost' as const,points:6,bonusPoints:4,baseBonusPoints:2};
  expect(performance({...row,choices:[
    {kind:'both_score',points:2,probability:.5},
    {kind:'half_goalless',half:'first',points:3,probability:.2}
  ]})).toMatchObject({specialGain:2,pending:1});
  expect(performance({...row,missingHalf:false})?.pending).toBe(0);
});
it('fetches only the signed-in profile and prevents response caching', async()=>{
  const get=vi.spyOn(profile,'getProfile').mockResolvedValue({rank:null,movement:null,picks:[],history:[]});
  const res={status:vi.fn().mockReturnThis(),json:vi.fn(),set:vi.fn()};
  await predictionsController.profile({} as any,res as any);
  expect(res.status).toHaveBeenCalledWith(401);
  expect(get).not.toHaveBeenCalled();
  await predictionsController.profile({user:{id:5},query:{userId:3}} as any,res as any);
  expect(get).toHaveBeenCalledWith(5);
  expect(res.set).toHaveBeenCalledWith('Cache-Control','private, no-store');
});
