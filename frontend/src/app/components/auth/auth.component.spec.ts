import { fakeAsync, tick } from "@angular/core/testing";
import { FormBuilder } from "@angular/forms";
import { NEVER, throwError } from "rxjs";
import { AuthService } from "../../services/auth.service";
import { AuthComponent } from "./auth.component";

describe("Auth request recovery", () => {
  it("releases a stalled sign-in and allows a manual retry", fakeAsync(() => {
    const auth = jasmine.createSpyObj<AuthService>("auth", ["login"]);
    auth.login.and.returnValues(
      NEVER,
      throwError(() => ({ status: 401, error: { message: "Invalid login" } }))
    );
    const component = new AuthComponent(
      jasmine.createSpyObj("toast", ["success"]),
      new FormBuilder(),
      auth,
      jasmine.createSpyObj("router", ["navigate"])
    );
    component.loginForm.setValue({ email: "test@example.org", password: "test" });
    component.onSubmit();
    component.onSubmit();
    expect(component.loading).toBeTrue();
    tick(20_000);
    expect(auth.login).toHaveBeenCalledTimes(1);
    expect(component.loading).toBeFalse();
    expect(component.error).toContain("try again");
    component.onSubmit();
    expect(component.error).toBe("Invalid login");
    expect(component.loading).toBeFalse();
  }));
});
