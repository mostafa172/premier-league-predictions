import { ToastService } from "../../services/toast.service";
import { FormBuilder } from "@angular/forms";
import { of, throwError } from "rxjs";
import { FixtureService } from "../../services/fixture.service";
import { PredictionService } from "../../services/prediction.service";
import { PredictionsComponent } from "./predictions.component";

describe("Prediction cards", () => {
  const service = jasmine.createSpyObj<PredictionService>("predictions", [
    "createPrediction", "updatePrediction"
  ]);
  let screen: PredictionsComponent;
  let toast: jasmine.SpyObj<ToastService>;

  beforeEach(() => {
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
});
