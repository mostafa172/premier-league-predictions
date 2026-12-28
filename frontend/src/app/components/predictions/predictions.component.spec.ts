import { ToastService } from "../../services/toast.service";
import { FormBuilder } from "@angular/forms";
import { of, throwError } from "rxjs";
import { FixtureService } from "../../services/fixture.service";
import { PredictionService } from "../../services/prediction.service";
import { PredictionsComponent } from "./predictions.component";

describe("Prediction cards", () => {
  const service = jasmine.createSpyObj<PredictionService>("predictions", [
    "createPrediction", "updatePrediction", "saveWeek", "getSpecials"
  ]);
  let screen: PredictionsComponent;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
    service.createPrediction.calls.reset();
    service.updatePrediction.calls.reset();
    toast = jasmine.createSpyObj<ToastService>("toast", ["success", "error"]);
    screen = new PredictionsComponent(jasmine.createSpyObj("activity", ["report"]), toast, new FormBuilder(), service, {} as FixtureService);
    screen.fixtures = [1, 2, 3].map(id => ({
      id, status: "upcoming", matchDate: new Date(Date.now() + 3600000).toISOString()
    }));
    screen.predictions = [{
      id: 5, fixtureId: 1, predictedHomeScore: 0, predictedAwayScore: 0
    }];
    screen.buildPredictionsForm();
  });

  afterEach(() => screen.ngOnDestroy());

  it("replaces an existing zero on first input without selecting text on focus", () => {
    const input = document.createElement("input");
    input.type = "number";
    input.value = "0";
    const select = spyOn(input, "select");
    input.onbeforeinput = e => screen.replaceScore(e);
    screen.beginScoreEdit(input);
    expect(select).not.toHaveBeenCalled();
    const insert = () => input.dispatchEvent(new InputEvent("beforeinput", {
      inputType: "insertText", data: "4", cancelable: true
    }));
    expect(insert()).toBeFalse();
    expect(input.value).toBe("4");
    expect(insert()).toBeTrue();
    screen.beginScoreEdit(input);
    input.dispatchEvent(new InputEvent("beforeinput", {inputType:"deleteContentBackward",cancelable:true}));
    expect(input.value).toBe("");
  });

  it("displays the confirmed score when kickoff locks an unsaved edit", async () => {
    screen.predictionsArray.at(0).patchValue({homeScore: 3});
    screen.fixtures[0].matchDate = new Date(Date.now() - 1000).toISOString();
    await screen.saveAllPredictions();
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.predictionsArray.at(0).value.homeScore).toBe(0);
    expect(screen.changeCount).toBe(0);
  });

  it("excludes fractional scores from the save count", () => {
    screen.predictionsArray.at(0).patchValue({homeScore: 2.5});
    expect(screen.changeCount).toBe(0);
  });

  it("counts only complete edits in the save action", () => {
    screen.predictionsArray.at(0).patchValue({homeScore: 2});
    screen.predictionsArray.at(1).patchValue({awayScore: 1});
    expect(screen.changeCount).toBe(1);
    screen.predictionsArray.at(0).patchValue({homeScore: 0});
    expect(screen.changeCount).toBe(0);
  });

  it("keeps failed and unfinished picks when other scores save", async () => {
    screen.predictionsArray.at(0).patchValue({homeScore: 1});
    screen.predictionsArray.at(1).patchValue({homeScore: 0, awayScore: 2});
    screen.predictionsArray.at(2).patchValue({awayScore: 3});
    service.updatePrediction.and.returnValue(throwError(() => new Error("offline")));
    service.createPrediction.and.returnValue(of({success: true, data: {
      id: 6, fixtureId: 2, predictedHomeScore: 0, predictedAwayScore: 2
    }}));
    await screen.saveAllPredictions();
    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect([...screen.failedFixtures]).toEqual([1]);
    expect(screen.changeCount).toBe(1);
    expect(screen.predictionsArray.at(0).value.homeScore).toBe(1);
    expect(screen.predictionsArray.at(1).value.predictionId).toBe(6);
    expect(screen.predictionsArray.at(2).value.awayScore).toBe(3);
  });

  it("saves a bonus change with unchanged scores and sends null to clear it", async () => {
    screen.fixtures[0].bonusMenu = { publishedAt: "original" };
    screen.predictions[0].isDouble = true;
    screen.buildPredictionsForm();
    const group = screen.predictionsArray.at(0);
    for (const bonusPick of [3, null] as const) {
      group.patchValue({bonusPick});
      expect(screen.changeCount).toBe(1);
      service.updatePrediction.and.returnValue(of({
        success: true, data: {...screen.predictions[0], bonusPick}
      }));
      await screen.saveAllPredictions();
      expect(service.updatePrediction).toHaveBeenCalledWith(5, 0, 0, true,
        {bonusPick, bonusPublishedAt: "original"});
      expect(screen.changeCount).toBe(0);
    }
  });

  it("does not save an incomplete score or keep an unsaved bonus after the deadline", async () => {
    screen.predictionsArray.at(1).patchValue({bonusPick: 1});
    expect(screen.changeCount).toBe(0);
    screen.predictions[0].bonusPick = 1;
    screen.predictionsArray.at(0).patchValue({bonusPick: 2});
    screen.fixtures[0].deadline = new Date(Date.now() - 1).toISOString();
    await screen.saveAllPredictions();
    expect(service.updatePrediction).not.toHaveBeenCalled();
    expect(screen.predictionsArray.at(0).value.bonusPick).toBe(1);
  });

  it("counts the bonus once inside the finished total", () => {
    screen.fixtures[0].status = "finished";
    Object.assign(screen.predictions[0], { points: 17, bonusPoints: 3 });
    screen.predictions.push({ fixtureId: 2, points: 4 });
    expect(screen.getGameweekTotalPoints()).toBe(17);
  });

  it('stacks trophy points once above finished fixtures and keeps classic results unchanged', () => {
    screen.gameweek = 19;
    screen.fixtures[0].status = 'finished';
    Object.assign(screen.predictions[0], { points: 17, bonusPoints: 3 });
    screen.awards = [{ trophy: 'oracle', points: 2 }, { trophy: 'perfect_ten', points: 5 }];
    expect(screen.getGameweekTotalPoints()).toBe(24);
    expect(screen.getPredictionPoints(screen.fixtures[0])).toBe(17);
    screen.gameweek = 18;
    expect(screen.getGameweekTotalPoints()).toBe(17);
  });

  describe("GW19 specials", () => {
    const card = document.createElement("fieldset");
    beforeEach(() => {
      screen.gameweek = 19;
      service.saveWeek.calls.reset();
    });

    it("refreshes stale menus and restores linked picks without losing draft scores", async () => {
      const choice = {points: 1 as const, kind: 'both_score' as const, probability: .55};
      screen.fixtures[0].bonusMenu = {publishedAt: 'source', choices: [choice]};
      screen.fixtures[1].bonusMenu = {publishedAt: 'old', choices: [choice]};
      screen.predictions[0].bonusPick = 1;
      screen.buildPredictionsForm();
      const target = screen.predictionsArray.at(1);
      target.patchValue({homeScore:2,awayScore:1});
      screen.applyBonuses(1, card, {pick:1, secondPick:null, removed:[screen.bonusBudget.slots[0]]});
      service.saveWeek.and.returnValue(throwError(() => ({error:{code:'stale_bonus_menu'}})));
      screen['fixtureService'].getFixturesByGameweek = () => of({data:[{
        id:2, homeTeam:{name:'A'}, awayTeam:{name:'B'}, bonusMenu:{publishedAt:'new',choices:[choice]}
      }]});
      await screen.saveAllPredictions();
      expect(screen.predictionsArray.at(0).value.bonusPick).toBe(1);
      expect(target.value).toEqual(jasmine.objectContaining({
        homeScore:2, awayScore:1, bonusPick:null, secondBonusPick:null, bonusPublishedAt:'new'
      }));
    });

    it("restores both sides when a swap source locks before saving", async () => {
      const choice = {points: 1 as const, kind: 'both_score' as const, probability: .55};
      screen.fixtures[0].bonusMenu = {choices: [choice]};
      Object.assign(screen.predictions[0], {bonusPick: 1, secondBonusPick: 2});
      screen.buildPredictionsForm();
      const slot = screen.bonusBudget.slots[0];
      screen.applyBonuses(1, card, {pick: 3, secondPick: null, removed: [slot]});
      expect(screen.predictionsArray.at(0).value.bonusPick).toBe(2);
      expect(screen.incompleteAllocation).toBeTrue();
      screen.fixtures[0].status = 'live';
      await screen.saveAllPredictions();
      expect(screen.predictionsArray.at(0).value.bonusPick).toBe(1);
      expect(screen.predictionsArray.at(1).value.bonusPick).toBeNull();
      expect(service.saveWeek).not.toHaveBeenCalled();
    });

    it("keeps the prior pick until the replacement is placed", () => {
      screen.activate("sniper");
      screen.selectTarget(0, card);
      screen.activate("precision");
      screen.cancelTarget();
      expect(screen.active?.special).toBe("sniper");
      screen.activate("precision");
      screen.selectTarget(1, card);
      expect(screen.active?.special).toBe("precision");
      expect(screen.predictionsArray.at(0).value.special).toBeNull();
    });

    it("requires a different backup even on the weekly double", () => {
      const group = screen.predictionsArray.at(0);
      group.patchValue({isDouble: true});
      screen.activate("second_chance");
      screen.selectTarget(0, card);
      group.patchValue({backupHome: 0, backupAway: 0});
      expect(screen.incompleteAllocation).toBeTrue();
      group.patchValue({backupAway: 1});
      expect(screen.incompleteAllocation).toBeFalse();
      expect(group.value.isDouble).toBeTrue();
    });

    it("keeps both targets after one locks and moves just the deferred slot", async () => {
      screen.predictions = [1,2].map(fixtureId => ({fixtureId, special: "twin_double", isDouble:true, homeScore:1, awayScore:0}));
      screen.fixtures[0].status = "live";
      screen.fixtures[1].bonusDeferred = true;
      screen.buildPredictionsForm();
      await screen.saveAllPredictions();
      screen.removeSpecial();
      expect(screen.active?.targets.length).toBe(2);
      expect(screen.heldTwin).toBeTrue();
      screen.activate("twin_double");
      screen.selectTarget(2, card);
      screen.predictionsArray.at(2).patchValue({homeScore:1, awayScore:0});
      service.saveWeek.and.returnValue(throwError(() => new Error()));
      await screen.saveAllPredictions();
      expect(service.saveWeek).toHaveBeenCalledWith(19, [jasmine.objectContaining({fixtureId:3, special:"twin_double", isDouble:true})]);
      expect(screen.active?.targets.map(t => t.fixtureId)).toEqual([1,3]);
      expect(screen.changeCount).toBe(1);
    });

    it("shows a refunded Twin Double when the last replacement closes", async () => {
      screen.predictions = [1,2].map(fixtureId => ({fixtureId, special: "twin_double", isDouble:true, homeScore:1, awayScore:0}));
      screen.fixtures[0].status = "finished";
      screen.fixtures[1].bonusDeferred = true;
      screen.fixtures[2].status = "live";
      service.getSpecials.and.returnValue(of({success: true, data: []}));
      screen.buildPredictionsForm();
      await screen.saveAllPredictions();
      expect(screen.active).toBeNull();
      expect(screen.predictionsArray.at(0).value.isDouble).toBeTrue();
      expect(screen.predictionsArray.at(1).value.isDouble).toBeFalse();
    });

    it("restores both slots when an unsaved move crosses kickoff", async () => {
      screen.predictions = [1,2].map(fixtureId => ({fixtureId, special: "twin_double", isDouble:true, homeScore:1, awayScore:0}));
      screen.buildPredictionsForm();
      screen.activate("twin_double");
      screen.selectTarget(1, card);
      screen.selectTarget(2, card);
      screen.fixtures[0].status = "live";
      await screen.saveAllPredictions();
      expect(screen.active?.targets.map(t => t.fixtureId)).toEqual([1,2]);
      expect(service.saveWeek).not.toHaveBeenCalled();
    });
  });
});
