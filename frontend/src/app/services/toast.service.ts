import { Injectable, OnDestroy, signal } from "@angular/core";

interface Toast {
  type: "success" | "error";
  message: string;
}

@Injectable({ providedIn: "root" })
export class ToastService implements OnDestroy {
  private readonly active = signal<Toast | null>(null);
  readonly current = this.active.asReadonly();
  private timer?: ReturnType<typeof setTimeout>;

  success(message: string): void {
    this.show({ type: "success", message });
  }

  error(message: string): void {
    this.show({ type: "error", message });
  }

  private show(toast: Toast): void {
    clearTimeout(this.timer);
    this.active.set(toast);
    this.timer = setTimeout(() => this.dismiss(), toast.type === "error" ? 6000 : 3000);
  }

  dismiss(): void {
    clearTimeout(this.timer);
    this.active.set(null);
  }

  ngOnDestroy(): void {
    this.dismiss();
  }
}
