import { Component, ElementRef, HostListener, Input, ViewChild } from '@angular/core';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const seenKey = 'pl-home-screen-tip-seen';

@Component({
  standalone: true,
  selector: 'app-install-guide',
  templateUrl: './install-guide.component.html',
  styleUrls: ['./install-guide.component.scss']
})
export class InstallGuideComponent {
  @ViewChild('sheet', { static: true }) sheet!: ElementRef<HTMLDialogElement>;
  readonly apple = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  readonly android = /Android/.test(navigator.userAgent);
  available = (this.apple || this.android || matchMedia('(pointer: coarse)').matches) &&
    !matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone;
  showTip = false;
  nativePrompt?: InstallPrompt;
  installFailed = false;
  private seen = false;

  @Input() set signedIn(value: boolean) {
    this.showTip = false;
    if (!value || !this.available || this.seen) return;
    this.seen = true;
    try {
      if (localStorage.getItem(seenKey)) return;
      localStorage.setItem(seenKey, '1');
    } catch {
      // Keep a session-only fallback when storage is blocked.
    }
    this.showTip = true;
  }

  open() {
    this.showTip = false;
    this.seen = true;
    this.sheet.nativeElement.showModal();
  }

  @HostListener('window:beforeinstallprompt', ['$event'])
  capture(event: Event) {
    if (!this.available) return;
    event.preventDefault();
    this.nativePrompt = event as InstallPrompt;
    this.installFailed = false;
  }

  @HostListener('window:appinstalled')
  installed() {
    this.available = false;
    this.showTip = false;
    this.nativePrompt = undefined;
    this.sheet.nativeElement.close();
  }

  async install() {
    const event = this.nativePrompt;
    if (!event) return;
    this.nativePrompt = undefined;
    try {
      await event.prompt();
      if ((await event.userChoice).outcome === 'accepted') this.installed();
    } catch {
      this.installFailed = true;
    }
  }
}
