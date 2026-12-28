import { FormBuilder } from "@angular/forms";
import { FixtureFormComponent } from "./fixture-form.component";

describe("Fixture result editor", () => {
  let editor: FixtureFormComponent;

  beforeEach(() => {
    editor = new FixtureFormComponent(
      jasmine.createSpyObj("ToastService", ["error"]),
      new FormBuilder(),
      jasmine.createSpyObj("TeamService", ["getAllTeams"]),
      jasmine.createSpyObj("FixtureService", ["updateFixture"]),
      jasmine.createSpyObj("Router", ["navigate"]),
      jasmine.createSpyObj("ActivatedRoute", [], { snapshot: {} })
    );
    editor.isEdit = true;
  });

  it("treats two zeroes as a finished draw", () => {
    editor.fixtureForm.patchValue({ homeScore: 0, awayScore: 0 });
    editor.scoreEdited();
    expect(editor.fixtureForm.value.status).toBe("finished");
    expect(editor.resultError).toBe("");
  });

  it("requires a complete result and prevents conflicting statuses", () => {
    editor.fixtureForm.patchValue({ status: "live" });
    expect(editor.resultError).toBe("");
    editor.fixtureForm.patchValue({ status: "finished" });
    expect(editor.resultError).toBeTruthy();
    editor.fixtureForm.patchValue({ awayScore: 0 });
    expect(editor.resultError).toBeTruthy();
    editor.fixtureForm.patchValue({ homeScore: 1, status: "upcoming" });
    expect(editor.resultError).toBeTruthy();
  });

  it("accepts only whole scores from zero to twenty", () => {
    for (const homeScore of [-1, 1.5, 21]) {
      editor.fixtureForm.patchValue({ homeScore, awayScore: 1, status: "finished" });
      expect(editor.resultError).toBeTruthy();
    }
    editor.fixtureForm.patchValue({ homeScore: 20 });
    expect(editor.resultError).toBe("");
  });
});
