import { fakeAsync, tick } from "@angular/core/testing";
import { ToastService } from "./toast.service";

describe("ToastService", () => {
  it("gives a replacement error its full reading time", fakeAsync(() => {
    const toast = new ToastService();
    toast.success("Predictions saved");
    tick(2900);
    toast.error("Couldn’t save the fixture");
    tick(5999);
    expect(toast.current()).toEqual({ type: "error", message: "Couldn’t save the fixture" });
    tick(1);
    expect(toast.current()).toBeNull();
  }));

  it("restarts the timeout for repeated feedback without stacking copies", fakeAsync(() => {
    const toast = new ToastService();
    toast.success("League code copied");
    tick(1500);
    toast.success("League code copied");
    tick(1500);
    expect(toast.current()?.message).toBe("League code copied");
    tick(1500);
    expect(toast.current()).toBeNull();
  }));

  it("clears pending timers on dismissal and teardown", fakeAsync(() => {
    const toast = new ToastService();
    toast.success("League created");
    toast.dismiss();
    expect(toast.current()).toBeNull();
    toast.error("Couldn’t copy the league code");
    toast.ngOnDestroy();
    expect(toast.current()).toBeNull();
  }));
});
