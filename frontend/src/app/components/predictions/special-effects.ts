// Each effect runs only in response to an explicit action, never while restoring a saved pick.
export function playSpecial(special: string, target?: HTMLElement): () => void {
  const noop = () => {};
  if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !window.requestAnimationFrame) return noop;
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1200';
  const g = canvas.getContext('2d');
  if (!g || !g.roundRect) return noop;
  document.body.append(canvas);
  const box = canvas.getBoundingClientRect(),
    d = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = box.width * d;
  canvas.height = box.height * d;
  g.scale(d, d);
  const effect = createEffect(createStage(g, box, special, target));
  if (!effect) {
    canvas.remove();
    return noop;
  }
  let request: number;
  const stop = () => {
    cancelAnimationFrame(request);
    canvas.remove();
  };
  const started = performance.now();
  const draw = (now: number) => {
    const ms = Math.max(0, now - started);
    if (ms >= effect.limit || !canvas.isConnected || target && !target.isConnected) {
      stop();
      return;
    }
    g.clearRect(0, 0, box.width, box.height);
    effect.frame(ms);
    request = requestAnimationFrame(draw);
  };
  request = requestAnimationFrame(draw);
  return stop;
}

const tau = Math.PI * 2,
  red = '#ff3156',
  cream = '#fff4dc',
  hot = '#ff9b64';
const clamp = (x: number) => Math.max(0, Math.min(1, x)),
  ease = (x: number) => 1 - (1 - clamp(x)) ** 3,
  smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));

function createStage(g: CanvasRenderingContext2D, box: DOMRect, special: string, fixture?: HTMLElement) {
  const w = box.width,
    h = box.height,
    night = document.documentElement.dataset['theme'] === 'dark';
  const list = document.querySelector('.main-content') ?? document.body;
  const notice = list.querySelector('.special-notice') ?? fixture ?? list;
  const noticeIcon = notice.querySelector('i,svg') ?? notice;
  const card = fixture && (special === 'bonus_boost') ? fixture.querySelector('.pick') ?? fixture : fixture ?? notice;
  const anchorEl = fixture ? card.querySelector('.special-ribbon i, .special-ribbon svg') ?? card.querySelector('.special-ribbon') ?? card : noticeIcon;
  const twins = Array.from(list.querySelectorAll('.special-twin'));
  const otherTwin = twins.find(el => el !== fixture);
  // 0 means activation, 1 means placement, and 2 links the second Twin Double fixture.
  const shot = fixture ? special === 'twin_double' && otherTwin ? 2 : 1 : 0;
  const aims = Array.from(list.querySelectorAll('.special-aim'));
  const scoreInputs = Array.from(card.querySelectorAll<HTMLInputElement>('.matchup input'));
  function center(el: Element) {
    const r = el.getBoundingClientRect();
    return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2];
  }
  function layer(alpha: number, fn: () => void) {
    if (alpha <= 0) return;
    g.save();
    g.globalAlpha *= clamp(alpha);
    fn();
    g.restore();
  }
  function line(x: number, y: number, X: number, Y: number, col: string | CanvasGradient, sw = 1) {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(X, Y);
    g.strokeStyle = col;
    g.lineWidth = sw;
    g.stroke();
  }
  function arc(r: number, col: string | CanvasGradient, sw = 1, a = 0, b = tau) {
    g.beginPath();
    g.arc(0, 0, Math.max(.1, r), a, b);
    g.strokeStyle = col;
    g.lineWidth = sw;
    g.stroke();
  }
  function flare(x: number, y: number, r: number, c: string) {
    let grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, c);
    grad.addColorStop(1, 'transparent');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  return {
    g,
    box,
    special,
    w,
    h,
    night,
    list,
    notice,
    noticeIcon,
    card,
    anchorEl,
    twins,
    otherTwin,
    shot,
    aims,
    scoreInputs,
    center,
    layer,
    line,
    arc,
    flare
  };
}
type Stage = ReturnType<typeof createStage>;

function createEffect(stage: Stage) {
  switch (stage.special) {
    case 'triple':
      return triple(stage);
    case 'bonus_boost':
      return bonusBoost(stage);
    case 'twin_double':
      return twinDouble(stage);
    case 'sniper':
      return sniper(stage);
    case 'precision':
      return precision(stage);
    case 'second_chance':
      return secondChance(stage);
    default:
      return undefined;
  }
}

function lightning(stage: Stage) {
  const { g, layer, line, night } = stage;
  const twin = stage.special === 'twin_double';
  const accent = twin ? night ? '#69dcff' : '#0776e8' : night ? '#c997ff' : '#8534ee';
  function strike(x: number, y: number, X: number, Y: number, strength: number, tick: number, width = 1) {
    layer(strength, () => {
      let seed = 13 + tick * 281,
        rand = () => {
          seed = seed * 16807 % 2147483647;
          return seed / 2147483647;
        };
      const dx = X - x,
        dy = Y - y,
        L = Math.max(.01, Math.hypot(dx, dy)),
        path = new Path2D();
      path.moveTo(x, y);
      for (let i = 1; i <= 24; i++) {
        const p = i / 24,
          d = (rand() - .5) * Math.min(L * .2, 55) * Math.sin(p * Math.PI);
        const a = x + p * dx - d * dy / L,
          b = y + p * dy + d * dx / L;
        path.lineTo(a, b);
        if (i % 7 === 0) {
          path.moveTo(a, b);
          path.lineTo(a + d * 1.9, b + 6);
          path.lineTo(a + d * 1.45, b + 14);
          path.lineTo(a + d * 3.2, b + 22);
          path.moveTo(a, b);
        }
      }
      g.lineJoin = 'round';
      g.shadowColor = twin ? '#009aff' : '#ad53ff';
      g.shadowBlur = 14;
      for (let [color, size] of [[twin ? '#007bea66' : '#8720ec66', 10], [twin ? '#27bbff' : '#ab57ff', 4], ['#fffaff', 1.6]] as const) {
        g.strokeStyle = color;
        g.lineWidth = size * width;
        g.stroke(path);
      }
    });
  }
  function emblem(x: number, y: number, s: number) {
    g.save();
    g.translate(x, y);
    g.scale(s, s);
    const bolt = new Path2D('M5 -49 L-32 9 L-6 9 L-16 48 L34 -10 L8 -10 L25 -49 Z');
    let grad = g.createLinearGradient(-4, -50, 14, 42);
    grad.addColorStop(0, '#faf2ff');
    grad.addColorStop(.33, twin ? '#b1faff' : '#d7afff');
    grad.addColorStop(.6, twin ? '#329bff' : '#9d5cff');
    grad.addColorStop(1, twin ? '#e4ffff' : '#edceff');
    g.shadowColor = twin ? '#1f97ff' : '#9136ff';
    g.shadowBlur = 18;
    g.fillStyle = grad;
    g.fill(bolt);
    g.strokeStyle = '#fff';
    g.lineWidth = 1.8;
    g.stroke(bolt);
    g.shadowBlur = 0;
    g.clip(bolt);
    g.fillStyle = twin ? '#035ad8bb' : '#7222d8aa';
    g.fill(new Path2D('M25 -49 L-5 0 L34 -10 L8 -10 Z M-16 48 L-5 0 L-32 9 L-6 9 Z'));
    g.restore();
  }
  function burst(x: number, y: number, t: number) {
    for (let i = 0; i < 36; i++) {
      let f = clamp(t / (195 + i * 73 % 260)),
        a = i * 2.4,
        L = (20 + i * 71 % 106) * ease(f),
        l = 7 + i % 15;
      layer(1 - f, () => {
        g.translate(x, y);
        g.rotate(a);
        line(L, 0, L + l * (1 - f), 0, i % 2 ? accent : '#fff6fc', i % 3 ? 1 : 2);
      });
    }
  }
  return {
    accent,
    strike,
    burst,
    emblem
  };
}

function triple(stage: Stage) {
  const { g, box, w, h, night, noticeIcon, card, shot, aims, layer, line, flare } = stage;
  const limit = shot ? 930 : 1300;
  const { strike, burst, emblem, accent } = lightning(stage);
  return {
    limit,
    frame: (ms: number) => {
      const X = w / 2,
        Y = h * .49,
        tick = Math.floor(ms / 65);
      const target = (shot ? card.querySelector('.multiplier') ?? card : noticeIcon).getBoundingClientRect(),
        x = target.left - box.left + target.width / 2,
        y = target.top - box.top + target.height / 2;
      if (!shot) {
        const a = smooth(ms / 160) * (1 - smooth((ms - 470) / 535)),
          p = smooth((ms - 530) / 490);
        layer(a, () => {
          let tint = g.createRadialGradient(X, Y, 0, X, Y, h * .63);
          tint.addColorStop(0, '#4d0b91dc');
          tint.addColorStop(.43, '#220c49a6');
          tint.addColorStop(1, '#0d092389');
          g.fillStyle = tint;
          g.fillRect(0, 0, w, h);
          for (let i = 0; i < 3; i++) {
            let t = clamp((ms - i * 60) / 340),
              ax = [0, w * .63, w][i],
              ay = [h * .28, 0, h * .7][i];
            strike(ax, ay, ax + (X - ax) * t, ay + (Y - ay) * t, 1 - smooth((ms - 420) / 230), tick + i, .78);
          }
          if (ms > 320) burst(X, Y, ms - 320);
        });
        layer(smooth((ms - 115) / 180) * (1 - smooth((ms - 979) / 117)), () => {
          let bx = X + (x - X) * p,
            by = Y + (y - Y) * p;
          flare(bx, by, 124 - 95 * p, '#ca8affcc');
          emblem(bx, by, (.55 + .45 * ease(ms / 350) + .16 * Math.sin(Math.PI * smooth((ms - 315) / 216))) * (1 - .79 * p));
        });
        for (let el of aims) {
          let r = el.getBoundingClientRect(),
            dy = r.top - box.top + r.height / 2,
            t = (ms - 600 - (h - dy) * .58) / 265;
          if (t > 0 && t < 1 && dy < h - 40) layer(Math.sin(t * Math.PI), () => {
            let px = r.left - box.left + r.width * t;
            flare(px, dy, 48, '#c280ff9a');
            line(px - 17, dy + 21, px + 17, dy + 21, accent, 2);
          });
        }
        layer(Math.sin(Math.PI * smooth((ms - 948) / 352)), () => flare(x, y, 42, '#ca8affee'));
      } else {
        let r = card.getBoundingClientRect(),
          l = r.left - box.left,
          top = r.top - box.top,
          z = ms - 295;
        const f = clamp(ms / 295);
        strike(w * .36, 0, w * .36 + (x - w * .36) * f, y * f, smooth(ms / 90) * (1 - smooth(z / 200)), tick);
        if (z < 0) {
          g.fillStyle = night ? '#1c2224' : '#fff';
          g.beginPath();
          g.roundRect(x - 35, y - 23, 70, 46, 11);
          g.fill();
          g.fillStyle = night ? '#ffd064' : '#985600';
          g.font = 'bold 17px Arial';
          g.textAlign = 'center';
          g.fillText('ϟ 2×', x, y + 6);
        } else {
          let a = 1 - smooth(z / 620);
          layer(a, () => {
            g.shadowColor = '#9c46ff';
            g.shadowBlur = 12;
            g.strokeStyle = accent;
            g.lineWidth = 3;
            g.beginPath();
            g.roundRect(l + 1, top + 1, r.width - 2, r.height - 2, 17);
            g.stroke();
          });
          layer(1 - smooth(z / 300), () => flare(x, y, 91, '#fbebff'));
          burst(x, y, z);
          layer(a, () => {
            g.beginPath();
            g.roundRect(l, top, r.width, r.height, 18);
            g.clip();
            let wave = x - (r.width + 45) * smooth(z / 460);
            flare(wave, top + r.height / 2, 135, '#a258ff8c');
            strike(wave + 30, top, wave - 20, top + r.height, .75, tick, .6);
          });
        }
      }
    }
  };
}

function bonusBoost(stage: Stage) {
  const { g, box, w, h, night, noticeIcon, card, shot, aims, center, layer, line, arc, flare } = stage;
  const limit = shot ? 1060 : 1300;
  const reward = card.querySelector('.special-reward') ?? card;
  const [tx, ty] = center(shot ? reward : noticeIcon);
  const fire = night ? '#ffaa54' : '#ef5700';
  function up(x: number, y: number, s: number, angle = 0) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(s, s);
    const fill = g.createLinearGradient(0, -23, 0, 22);
    fill.addColorStop(0, '#fff6b1');
    fill.addColorStop(.4, '#ffb42f');
    fill.addColorStop(1, '#f44a00');
    const pth = new Path2D('M-36 0 L0 -23 L36 0 L36 20 L0 -2 L-36 20 Z');
    g.fillStyle = fill;
    g.shadowColor = '#ff5500';
    g.shadowBlur = 15;
    g.fill(pth);
    g.lineJoin = 'round';
    g.strokeStyle = '#fff2b7';
    g.lineWidth = 1.5;
    g.stroke(pth);
    g.shadowBlur = 0;
    g.fillStyle = '#ff44004a';
    g.fill(new Path2D('M0 -23 L36 0 L36 20 L0 -2 Z'));
    g.restore();
  }
  function glitter(x: number, y: number, p: number) {
    for (let i = 0; i < 32; i++) {
      const f = clamp(p / (235 + i * 43 % 235)),
        t = i * 2.39996,
        r = 10 + ease(f) * (17 + i * 71 % 61);
      layer((1 - f) ** 1.5, () => {
        g.translate(x, y);
        g.rotate(t);
        line(r, 0, r + 9 * (1 - f), 0, i % 2 ? fire : '#ffedb5', 2.3);
      });
    }
  }
  return {
    limit,
    frame: (ms: number) => {
      const X = w / 2,
        Y = h * .48;
      if (!shot) {
        let a = smooth(ms / 149) * (1 - smooth((ms - 490) / 538)),
          launch = smooth((ms - 587) / 460);
        layer(a, () => {
          let tint = g.createRadialGradient(X, Y, 0, X, Y, h * .73);
          tint.addColorStop(0, '#a13c00da');
          tint.addColorStop(.49, '#401609bb');
          tint.addColorStop(1, '#190b0aa9');
          g.fillStyle = tint;
          g.fillRect(0, 0, w, h);
          for (let j = 0; j < 46; j++) {
            const x = (j * 107 + 13) % w,
              y = h + 110 - (ms * (.45 + j % 6 * .13) + j * 131) % (h + 210),
              l = 20 + j * 13 % 100;
            const grad = g.createLinearGradient(x, y, x, y + l);
            grad.addColorStop(0, j % 4 ? '#ffac6c9c' : '#fff6bcb1');
            grad.addColorStop(1, '#ff512000');
            line(x, y, x, y + l, grad, j % 4 ? 1 : 2.4);
          }
          for (let i = 0; i < 2; i++) {
            let t = clamp((ms - 300 - i * 147) / 339);
            layer((1 - t) * t * 3, () => {
              g.translate(X, Y + 40 - 48 * t);
              g.scale(1, .36);
              arc(t * X * 1.2, '#ffbe74', 3);
            });
          }
        });
        for (let j = 0; j < 2; j++) {
          let t = clamp((ms - j * 110) / 325),
            k = 1 - .8 * launch;
          let x = X + (tx - X) * launch + Math.sin(Math.PI * launch) * 46,
            y = Y + (ty - Y) * launch + (j - .5) * 30 * k + Math.pow(1 - t, 3) * h * .58 - 6 * Math.sin(t * Math.PI);
          layer(smooth(t * 3) * (1 - smooth((ms - 1000) / 140)), () => {
            flare(x, y, 96 * k, '#ff9328be');
            up(x, y, k);
          });
        }
        for (let el of aims) {
          const [x, y] = center(el),
            p = clamp((ms - 456 - (h - y) * .73) / 341);
          if (y < h - 46) layer(Math.sin(p * Math.PI), () => {
            for (let j of [-1, 1]) {
              let sx = x + j * (X - 38);
              flare(sx, y, 42, '#ff921aad');
              up(sx, y + 25 - p * 50, .22);
            }
          });
        }
        if (ms > 1000) glitter(tx, ty, ms - 1000);
      } else {
        const r = card.getBoundingClientRect(),
          left = r.left - box.left,
          top = r.top - box.top;
        const f = clamp(ms / 386),
          x = left + 20 + (tx - left - 20) * f,
          z = ms - 386;
        const original = Number(reward.querySelector('s')?.textContent?.replace('+', '')) || 1;
        layer(1, () => {
          g.beginPath();
          g.roundRect(left, top, r.width, r.height, 11);
          g.clip();
          const tint = g.createLinearGradient(x - 115, ty, x + 12, ty);
          tint.addColorStop(0, '#ff770000');
          tint.addColorStop(.9, '#ff8000af');
          tint.addColorStop(1, '#ff780000');
          layer(1 - smooth(z / 160), () => {
            g.fillStyle = tint;
            g.fillRect(x - 115, top, 127, r.height);
            up(x, ty, .38, Math.PI / 2);
            up(x - 13, ty, .38, Math.PI / 2);
          });
        });
        layer(1 - smooth((z - 250) / 145), () => {
          const roll = smooth((z + 45) / 267);
          g.beginPath();
          g.roundRect(tx - 18, ty - 20, 36, 40, 7);
          g.fillStyle = night ? '#38281b' : '#fff1e6';
          g.fill();
          g.clip();
          g.font = '900 21px -apple-system,Arial';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillStyle = night ? '#ffd49e' : '#af4200';
          for (let i = 0; i <= original; i++) g.fillText('+' + (original + i), tx, ty + 38 * (i - roll * original));
        });
        if (z >= 0) {
          layer(1 - smooth((z - 155) / 490), () => {
            g.shadowBlur = 14;
            g.shadowColor = '#ff6000';
            g.strokeStyle = fire;
            g.lineWidth = 2.5;
            g.beginPath();
            g.roundRect(left + 1, top + 1, r.width - 2, r.height - 2, 11);
            g.stroke();
          });
          glitter(tx, ty, z);
          for (let i = 0; i < 2; i++) {
            let q = clamp((z - 90 * i) / 445);
            layer(Math.sin(q * Math.PI), () => up(tx, ty - 17 - 50 * q, .25));
          }
        }
      }
    }
  };
}

function twinDouble(stage: Stage) {
  const { g, box, w, h, list, noticeIcon, card, twins, otherTwin, shot, aims, center, layer, arc, flare } = stage;
  const limit = shot ? 930 : 1300;
  const { strike, burst, emblem, accent } = lightning(stage);
  function ring(x: number, y: number, t: number, r: number) {
    if (t < 0 || t > 1) return;
    layer((1 - t) ** 1.7, () => {
      g.translate(x, y);
      g.shadowBlur = 8;
      g.shadowColor = '#00bfff';
      arc(r * ease(t), accent, 3);
    });
  }
  return {
    limit,
    frame: (ms: number) => {
      const tick = Math.floor(ms / 80),
        X = w / 2,
        Y = h * .47,
        [hx, hy] = center(noticeIcon);
      if (!shot) {
        let a = smooth(ms / 165) * (1 - smooth((ms - 470) / 570)),
          p = smooth((ms - 590) / 467),
          split = ease((ms - 200) / 270);
        layer(a, () => {
          let tint = g.createRadialGradient(X, Y, 0, X, Y, h * .65);
          tint.addColorStop(0, '#0059aed4');
          tint.addColorStop(.43, '#041c45b0');
          tint.addColorStop(1, '#04152fa0');
          g.fillStyle = tint;
          g.fillRect(0, 0, w, h);
          for (let j of [-1, 1]) {
            const f = ease(ms / 300),
              ox = X + j * X,
              oy = Y + j * 95;
            strike(ox, oy, ox + (X + j * split * 26 - ox) * f, oy - j * 95 * f, 1 - smooth((ms - 465) / 152), tick + j + 2, .84);
          }
          if (ms > 235) burst(X, Y, ms - 235);
          ring(X, Y, (ms - 212) / 485, 110);
        });
        layer(smooth(ms / 165) * (1 - smooth((ms - 1008) / 134)), () => {
          for (let j of [-1, 1]) {
            let x = X + (hx - X) * p + j * (24 * split * (1 - p) + 5 * p + 66 * Math.sin(Math.PI * p)),
              y = Y + (hy - Y) * p - j * 5 * (1 - p);
            flare(x, y, 95 - 63 * p, '#3bd8ffbd');
            emblem(x, y, (.86 - .17 * split) * (1 - .75 * p));
          }
        });
        for (let el of aims) {
          let [x, y] = center(el),
            f = (ms - 560 - (h - y) * .64) / 260;
          if (f > 0 && f < 1 && y < h - 48) for (let j of [-1, 1]) layer(Math.sin(Math.PI * f), () => flare(x + j * (1 - f) * (X - 24), y, 53, '#31bdffaa'));
        }
        ring(hx, hy, (ms - 962) / 330, 34);
      } else {
        const [tx, ty] = center(card.querySelector('.multiplier') ?? card),
          lst = list.getBoundingClientRect(),
          lo = lst.top - box.top,
          hi = lst.bottom - box.top;
        const [px, py] = shot === 1 ? [hx, hy] : center(otherTwin?.querySelector('.multiplier') ?? noticeIcon);
        const visible = py > lo && py < hi;
        const sx = shot === 1 ? hx : visible ? px : w - 16,
          sy = shot === 1 ? hy : Math.max(lo, Math.min(hi, py));
        const f = smooth(ms / 360),
          z = ms - 360;
        let path = (q: number) => [sx + (tx - sx) * q + (shot === 1 ? 0 : 35) * Math.sin(q * Math.PI), sy + (ty - sy) * q];
        layer(smooth(ms / 82) * (1 - smooth((ms - 350) / 210)), () => {
          if (shot === 2) {
            g.beginPath();
            g.rect(0, lo, w, hi - lo);
            g.clip();
          }
          for (let j = 0; j < 3; j++) {
            let [u, v] = path(f * j / 3),
              [x, y] = path(f * (j + 1) / 3);
            if (f > .01) strike(u, v, x, y, .95, tick + j + 4, .75);
          }
          let [xx, yy] = path(f);
          flare(xx, yy, 28, '#d9feff');
        });
        if (z > 0) {
          burst(tx, ty, z);
          ring(tx, ty, z / 425, 78);
        }
        for (let el of twins) {
          let r = el.getBoundingClientRect(),
            [x, y] = center(el.querySelector('.multiplier') ?? el);
          if (y < lo || y > hi) continue;
          layer(smooth(z / 95) * (1 - smooth((z - 120) / 403)), () => {
            g.shadowColor = '#169aff';
            g.shadowBlur = 12;
            g.lineWidth = 2.5;
            g.strokeStyle = '#7beeff';
            g.beginPath();
            g.roundRect(r.left - box.left + 1, r.top - box.top + 1, r.width - 2, r.height - 2, 17);
            g.stroke();
            flare(x, y, 53, '#60e3ff8a');
          });
        }
      }
    }
  };
}

function sniper(stage: Stage) {
  const { g, box, w, h, night, notice, noticeIcon, card, shot, aims, layer, line, arc, flare } = stage;
  const limit = shot ? 875 : 1260;
  function laser(x: number, y: number, ang: number, len: number, power: number) {
    layer(power, () => {
      g.translate(x, y);
      g.rotate(ang);
      let grad = g.createLinearGradient(-len, 0, 0, 0);
      grad.addColorStop(0, '#ff123300');
      grad.addColorStop(.78, red);
      grad.addColorStop(1, cream);
      g.shadowColor = red;
      g.shadowBlur = 13;
      line(-len, 0, 0, 0, grad, 7);
      line(-len * .63, 0, 0, 0, grad, 3);
      line(-40, 0, 0, 0, cream, 2);
      line(-len * .82, 6, -30, 6, grad, 1);
      flare(0, 0, 30, cream);
    });
  }
  function sparks(ms: number, amount: number) {
    for (let i = 1; i <= amount; i++) {
      let t = clamp(ms / (170 + i * 31 % 310)),
        a = i * 2.39996,
        v = 24 + i * 131 % 113;
      let x = Math.cos(a) * v * ease(t),
        y = Math.sin(a) * v * ease(t) + t * t * 52;
      layer((1 - t) ** 1.4, () => {
        let l = (1 - t) * (3 + i % 22);
        line(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, i % 3 ? hot : cream, i % 4 === 0 ? 2.8 : 1.3);
      });
    }
  }
  function bracket(x: number, y: number, sz: number, side: number, col: string) {
    g.save();
    g.translate(x, y);
    g.scale(side, 1);
    for (let s of [-1, 1]) {
      line(0, s * sz, 15, s * sz, col, 2.5);
      line(0, s * sz, 0, s * (sz - 14), col, 2.5);
    }
    g.restore();
  }
  return {
    limit,
    frame: (ms: number) => {
      if (!shot) {
        const badge = notice,
          r = badge.getBoundingClientRect(),
          b = noticeIcon.getBoundingClientRect(),
          cx = b.left - box.left + b.width / 2,
          cy = b.top - box.top + b.height / 2;
        const ink = night ? '#ff5979' : '#b3103c',
          base = night ? '#ff1949' : '#e51747';
        const shade = smooth(ms / 155) * (1 - smooth((ms - 398) / 235));
        layer(shade, () => {
          const radius = Math.hypot(w, h) * .51;
          let shadow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, radius);
          shadow.addColorStop(0, '#1b040c55');
          shadow.addColorStop(.44, night ? '#25050f66' : '#27051242');
          shadow.addColorStop(1, night ? '#10040aa0' : '#20041075');
          g.fillStyle = shadow;
          g.fillRect(0, 0, w, h);
          const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * (.66 + .18 * ease(ms / 380)));
          glow.addColorStop(0, '#fb10316b');
          glow.addColorStop(.16, '#f4133f66');
          glow.addColorStop(.45, night ? '#cd022640' : '#f5173e30');
          glow.addColorStop(1, '#b90a2600');
          g.fillStyle = glow;
          g.fillRect(0, 0, w, h);
        });
        ms = ms < 450 ? ms * 310 / 450 : ms - 140;
        const elapsed = ms;
        ms -= 310;
        const fade = smooth(ms / 85) * (1 - smooth((ms - 475) / 290));
        const top = r.top - box.top,
          bot = r.bottom - box.top,
          mid = (top + bot) / 2;
        const p = smooth(ms / 555),
          trail = h * .38;
        const Y = h + 12 - (h + 12 - mid) * p;
        layer(fade, () => {
          for (const side of [0, 1]) {
            g.save();
            if (side) {
              g.translate(w, 0);
              g.scale(-1, 1);
            }
            const edge = g.createLinearGradient(0, 0, 41, 0);
            edge.addColorStop(0, base + '48');
            edge.addColorStop(.3, base + '18');
            edge.addColorStop(1, base + '00');
            g.fillStyle = edge;
            g.fillRect(0, top, 41, h - top);
            layer(1 - smooth((ms - 398) / 155), () => {
              const glow = g.createLinearGradient(0, Y, 0, Y + trail);
              glow.addColorStop(0, ink);
              glow.addColorStop(.24, base + 'bb');
              glow.addColorStop(1, base + '00');
              g.shadowColor = base;
              g.shadowBlur = 10;
              line(4, Y, 4, Y + trail, glow, 3);
              flare(4, Y, 27, ink + 'd0');
              line(4, Y - 3, 4, Y + 17, '#fff2ed', 1.6);
              for (let i = 0; i < 3; i++) {
                let f = Y + i * 7;
                line(7, f, 15 - i * 3, f + 4, ink, 1.7);
              }
            });
            g.restore();
          }
          for (const button of aims) {
            const cr = button.getBoundingClientRect(),
              y = cr.top - box.top + cr.height / 2;
            if (y > h - 45 || y < bot) continue;
            const a = clamp((y - Y + 24) / 65) * (1 - smooth((y - Y - 30) / 275));
            layer(a, () => {
              g.shadowColor = base;
              g.shadowBlur = 7;
              for (let d of [-1, 1]) {
                let tx = w / 2 + d * (cr.width / 2 + 4 - 6 * a);
                bracket(tx, y, 18, -d, ink);
              }
            });
          }
        });
        const q = ease((ms - 350) / 300),
          t = smooth((ms - 340) / 120) * (1 - smooth((ms - 595) / 215));
        layer(t, () => {
          g.shadowColor = base;
          g.shadowBlur = 8;
          for (let d of [-1, 1]) {
            let tx = w / 2 + d * (w / 2 - 5 - (r.left - box.left - 4) * q);
            bracket(tx, mid, r.height / 2 + 9 - 9 * q, -d, ink);
          }
          layer(.72, () => {
            let gl = g.createLinearGradient(cx - 8, 0, w - 20, 0);
            gl.addColorStop(0, ink);
            gl.addColorStop(1, ink + '00');
            line(28, bot, w - 16, bot, gl, 1.5);
          });
          g.translate(cx, cy);
          flare(0, 0, 35, base + '57');
          let radius = 16 + 16 * (1 - q);
          g.rotate((1 - q) * 1.3);
          for (let j = 0; j < 4; j++) {
            g.rotate(tau / 4);
            arc(radius, ink, 2, .21, 1.03);
            line(radius - 3, 0, radius + 4, 0, ink, 1.5);
          }
        });
        const arrive = smooth((elapsed - 382) / 481);
        const X = w / 2 + (cx - w / 2) * arrive + Math.sin(arrive * Math.PI) * 21;
        const Yc = h / 2 + (cy - h / 2) * arrive;
        const size = 1 - .75 * arrive;
        const p1 = ease(elapsed / 260),
          lock = smooth((elapsed - 150) / 125);
        layer(smooth(elapsed / 75) * (1 - smooth((elapsed - 822) / 80)), () => {
          g.translate(X, Yc);
          g.scale(size, size);
          g.lineCap = 'round';
          const bright = night ? '#ff506e' : '#c60935',
            white = night ? '#fff6ef' : '#381420';
          g.shadowColor = night ? '#0b1014' : '#ffffff';
          g.shadowBlur = 4;
          const under = g.createRadialGradient(0, 0, 0, 0, 0, 58),
            c = night ? '#171c1f' : '#ffffff';
          under.addColorStop(0, c);
          under.addColorStop(.57, c + 'f8');
          under.addColorStop(1, c + '00');
          layer((1 - arrive) * (1 - .26 * shade), () => {
            g.fillStyle = under;
            g.fillRect(-58, -58, 116, 116);
          });
          const arms = (d: number, l: number, c: string, sw: number) => {
            for (let j = 0; j < 4; j++) {
              g.rotate(tau / 4);
              line(d, 0, l, 0, c, sw);
            }
          };
          {
            const gap = 34 * (1 - p1) - 2.8 * Math.sin(Math.PI * smooth((elapsed - 128) / 146));
            for (let j = 0; j < 4; j++) {
              g.rotate(tau / 4);
              layer(1, () => {
                g.translate(gap, gap);
                arc(24, bright, 3.5, .15, 1.42);
                line(30, 5, 30, 12, white, 1.8);
              });
            }
            arms(12 + gap, 34 + gap, bright, 2.5);
            layer(lock, () => {
              arms(8, 15, white, 1.7);
              arc(3, white, 2);
            });
          }
          layer(.55 + .45 * lock, () => {
            flare(0, 0, 9, '#ff355884');
            arc(1.45, bright, 2.6);
          });
        });
      } else {
        let pos = (card.querySelector('.matchup') ?? card).getBoundingClientRect(),
          X = pos.left - box.left + pos.width / 2,
          Y = pos.top - box.top + pos.height / 2,
          b = card.getBoundingClientRect(),
          z = ms - 331,
          sw = smooth(ms / 260),
          out = 1 - smooth((z - 50) / 280);
        layer(smooth(ms / 90) * (1 - smooth((z - 55) / 315)), () => {
          g.fillStyle = '#09081751';
          g.fillRect(0, 0, w, b.top - box.top);
          g.fillRect(0, b.bottom - box.top, w, h);
          let r = g.createRadialGradient(X, Y, 12, X, Y, w / 2);
          r.addColorStop(0, '#fa104431');
          r.addColorStop(1, '#ec103600');
          g.fillStyle = r;
          g.fillRect(0, Y - 118, w, 236);
        });
        layer(smooth(ms / 140) * (1 - smooth((z - 175) / 320)), () => {
          g.shadowColor = red;
          g.shadowBlur = 6;
          for (let i of [-1, 1]) bracket(X + i * (74 + 84 * (1 - sw)), Y, 35, -i, red);
        });
        layer(smooth(ms / 82) * out, () => {
          g.translate(X + (1 - sw) * 49, Y - (1 - sw) * 32 - 10 * Math.max(0, 1 - Math.abs(z - 47) / 50));
          let r = 37 + (1 - sw) * 50;
          arc(r, '#3e0b1da0', 4);
          arc(r, red, 1.5);
          arc(r * .73, '#ff4b6299', 1);
          for (let i = 0; i < 4; i++) {
            g.rotate(tau / 4);
            arc(r + 5, red, 3, .15 + .75 * (1 - sw), .99 + .75 * (1 - sw));
            line(0, -r - 12, 0, -r + 7, red, 2.5);
            line(0, -r + 7, 0, -7, '#ff557b', 1.1);
          }
          arc(6, red, 1.5);
          arc(1.7, red, 2);
        });
        if (ms > 110) {
          let f = clamp((ms - 110) / 221),
            dist = w * .76 * (1 - f ** 1.55);
          laser(X - dist * .81, Y + dist * .586, -.626, w * .44, smooth((ms - 110) / 90) * (1 - clamp(z / 90)));
        }
        if (z >= 0) {
          g.save();
          g.translate(X, Y);
          layer(1 - clamp(z / 152), () => {
            flare(0, 0, 68, '#fff4be');
            line(-48, 0, 48, 0, cream, 2);
            arc(6, cream, 6);
          });
          for (let i = 0; i < 2; i++) {
            let f = clamp((z - i * 58) / 315);
            if (f > 0) layer((1 - f) ** 1.7, () => arc(7 + ease(f) * (i ? 62 : 106), i ? cream : red, 4 - 3 * f));
          }
          sparks(z, 46);
          g.restore();
        }
      }
    }
  };
}

function precision(stage: Stage) {
  const { g, box, w, h, night, card, anchorEl, shot, aims, scoreInputs, center, layer, line, flare } = stage;
  const limit = shot ? 930 : 1300;
  const ice = night ? '#57edff' : '#007f9a',
    snow = '#e8feff';
  const [tx, ty] = center(anchorEl);
  function gauge(x: number, y: number, r: number, s: number, col: string) {
    layer(1, () => {
      g.translate(x, y);
      g.scale(s, s);
      g.shadowBlur = 8;
      g.shadowColor = '#08cfff';
      g.lineJoin = 'round';
      for (let sign of [1, -1]) {
        g.save();
        g.scale(sign, 1);
        line(r, -25, r, 25, col, 3);
        line(r, 0, 0, 0, col, 2);
        line(r, -25, r - 7, -25, col, 2);
        line(r, 25, r - 7, 25, col, 2);
        line(r, 0, r - 9, -7, col, 2.7);
        line(r, 0, r - 9, 7, col, 2.7);
        for (let k = 1; k < r / 7; k++) line(k * 7, -24, k * 7, k % 3 === 0 ? -13 : -19, col, 1.5);
        g.restore();
      }
      line(0, -24, 0, -13, col, 2);
    });
  }
  function ruler(x: number, y: number, width: number) {
    g.save();
    g.translate(x, y);
    const beam = g.createLinearGradient(-width, 0, width, 0);
    beam.addColorStop(0, '#00d9ff00');
    beam.addColorStop(.5, ice);
    beam.addColorStop(1, '#00d9ff00');
    line(-width, 0, width, 0, beam, 1.4);
    for (let j = -Math.floor(width / 10); j <= width / 10; j++) line(j * 10, 0, j * 10, j % 5 ? -5 : -12, beam, 1.1);
    g.restore();
  }
  return {
    limit,
    frame: (ms: number) => {
      const X = w / 2,
        Y = h * .48;
      if (!shot) {
        const fade = smooth(ms / 160) * (1 - smooth((ms - 546) / 510)),
          slide = smooth((ms - 570) / 475),
          align = ease(ms / 385);
        layer(fade, () => {
          let bg = g.createRadialGradient(X, Y, 0, X, Y, h * .63);
          bg.addColorStop(0, '#00354afa');
          bg.addColorStop(.55, '#042738bc');
          bg.addColorStop(1, '#051729a9');
          g.fillStyle = bg;
          g.fillRect(0, 0, w, h);
          for (let i = -20; i <= 20; i++) {
            line(X + 24 * i, 0, X + 24 * i, h, '#5ceeff16');
            line(0, Y + 24 * i, w, Y + 24 * i, '#5ceeff16');
          }
          for (let sign of [1, -1]) {
            let x = X + sign * (43 + (1 - align) * (X - 44)),
              y = Y + sign * (54 + (1 - align) * (h / 2 - 70));
            line(x, 0, x, h, '#3bedff57');
            g.save();
            g.translate(X, y);
            g.scale(sign, sign);
            ruler(0, 0, w * .55);
            g.restore();
            flare(x, y, 23, '#58faff93');
          }
        });
        layer(smooth(ms / 105) * (1 - smooth((ms - 1010) / 120)), () => {
          let x = X + (tx - X) * slide,
            y = Y + (ty - Y) * slide - 28 * Math.sin(slide * Math.PI);
          flare(x, y, 110 - 76 * slide, '#07cdff80');
          gauge(x, y, 43 + 98 * (1 - align), 1 - .78 * slide, snow);
          layer(smooth((ms - 268) / 110) * (1 - slide), () => {
            g.textAlign = 'center';
            g.fillStyle = snow;
            g.font = 'bold 11px -apple-system,Arial';
            g.fillText('P R E C I S I O N', X, Y + 39);
          });
        });
        for (let el of aims) {
          const [x, y] = center(el),
            p = (ms - 515 - (h - y) * .67) / 292;
          if (p > 0 && p < 1 && y < h - 45) layer(Math.sin(Math.PI * p), () => {
            for (let d of [1, -1]) {
              let at = x + d * (X - 27) * (1 - p);
              flare(at, y, 42, '#30cfff91');
              line(at, y - 17, at, y + 17, ice, 1.8);
            }
          });
        }
      } else {
        if (scoreInputs.length < 2) return;
        const [A, B] = scoreInputs.map(center);
        const x = (A[0] + B[0]) / 2,
          y = A[1],
          r = card.getBoundingClientRect(),
          left = r.left - box.left,
          top = r.top - box.top;
        const t = ease(ms / 363),
          span = (B[0] - A[0]) / 2 + 25 + (1 - t) * (r.width * .44 - 55);
        layer(smooth(ms / 80) * (1 - smooth((ms - 552) / 330)), () => {
          g.beginPath();
          g.roundRect(left, top, r.width, r.height, 18);
          g.clip();
          flare(x, y, 155, '#13cfea45');
          g.shadowColor = '#00dcff';
          g.shadowBlur = 7;
          for (let d of [-1, 1]) {
            let a = x + d * span;
            line(a, y - 31, a, y + 31, ice, 2.5);
            for (let k of [-1, 1]) {
              line(a, y + k * 30, a - 11 * d, y + k * 30, ice, 2.5);
              flare(a, y + k * 30, 17, '#49ebffb0');
            }
          }
          ruler(x, y - 31, span);
          layer(smooth((ms - 170) / 185), () => {
            line(x - span, y + 31, x + span, y + 31, ice, 1.6);
            for (let d of [-1, 1]) for (let k of [-1, 1]) line(x + d * span, y + 31, x + d * (span - 7), y + 31 + 4 * k, ice, 1.8);
          });
        });
        layer(smooth((ms - 300) / 106) * (1 - smooth((ms - 514) / 382)), () => {
          g.shadowBlur = 10;
          g.shadowColor = ice;
          g.strokeStyle = ice;
          g.lineWidth = 2.4;
          g.beginPath();
          g.roundRect(left + 1, top + 1, r.width - 2, r.height - 2, 17);
          g.stroke();
          let t = smooth((ms - 332) / 388);
          flare(x + (tx - x) * t, y + 31 + (ty - y - 31) * t, 37, '#45ecffcc');
        });
      }
    }
  };
}

function secondChance(stage: Stage) {
  const { g, box, w, h, night, card, anchorEl, shot, aims, scoreInputs, center, layer, line, arc, flare } = stage;
  const limit = shot ? 930 : 1300;
  const ink = night ? '#b9adff' : '#5141cb',
    shine = '#c6c4ff';
  const [dx, dy] = center(anchorEl);
  function loopArrow(x: number, y: number, r: number, angle: number, len: number, col: string, thick: number) {
    layer(1, () => {
      g.translate(x, y);
      g.rotate(angle);
      g.shadowBlur = 10;
      g.shadowColor = '#9078ff';
      g.lineCap = 'round';
      arc(r, col, thick, -len, 0);
      g.fillStyle = col;
      g.beginPath();
      g.moveTo(r - thick * 1.85, -1);
      g.lineTo(r + thick * 1.85, -1);
      g.lineTo(r, thick * 2.8);
      g.fill();
    });
  }
  function tile(x: number, y: number, s: number, theta: number, col: string, j: number) {
    layer(1, () => {
      g.translate(x, y);
      g.scale(s, s);
      g.rotate(theta);
      const grad = g.createLinearGradient(-25, -32, 21, 33);
      grad.addColorStop(0, j === 1 ? '#706cfb' : '#cecaff');
      grad.addColorStop(1, j === 1 ? '#302497' : '#9386ff');
      g.shadowBlur = 14;
      g.shadowColor = '#3827bc';
      g.beginPath();
      g.roundRect(-22, -29, 44, 58, 9);
      g.fillStyle = grad;
      g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = col;
      g.lineWidth = 1.7;
      g.stroke();
      g.fillStyle = j === 1 ? 'white' : '#221463';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '900 28px -apple-system,Arial';
      g.fillText(String(j), 0, 1);
    });
  }
  return {
    limit,
    frame: (ms: number) => {
      const X = w * .5,
        Y = h * .48;
      if (!shot) {
        let a = smooth(ms / 185) * (1 - smooth((ms - 505) / 570)),
          p = smooth((ms - 590) / 486),
          open = ease((ms - 132) / 300),
          orbit = ease(ms / 645);
        layer(a, () => {
          let bg = g.createRadialGradient(X, Y, 0, X, Y, h * .69);
          bg.addColorStop(0, '#2e1c99ed');
          bg.addColorStop(.54, '#161541c4');
          bg.addColorStop(1, '#120f38a3');
          g.fillStyle = bg;
          g.fillRect(0, 0, w, h);
          for (let i = 0; i < 3; i++) layer(.24, () => {
            g.translate(X, Y);
            g.rotate(-.43);
            g.beginPath();
            g.ellipse(0, 0, 95 + i * 30, 70 + i * 14, 0, 0, tau);
            g.strokeStyle = shine;
            g.lineWidth = 1;
            g.stroke();
          });
          for (let j = 0; j < 32; j++) {
            let ang = j * 2.4 + 1.3 * orbit,
              l = j * 41 % 130 + 80;
            flare(X + Math.cos(ang) * l, Y + Math.sin(ang) * l * .7, j % 4 + 2, '#eeebffde');
          }
        });
        layer(smooth(ms / 148) * (1 - smooth((ms - 1000) / 134)), () => {
          let x = X + (dx - X) * p + 39 * Math.sin(p * Math.PI),
            y = Y + (dy - Y) * p,
            s = (.63 + .37 * ease(ms / 235)) * (1 - .85 * p);
          flare(x, y, 146 * s, '#897eff99');
          for (let j = 0; j < 2; j++) loopArrow(x, y, (64 + 56 * (1 - orbit)) * s, j * Math.PI - .42 - 3.94 * orbit, 2.49 * orbit, j ? shine : '#8b83ff', 4 * s);
          for (let j = 0; j < 2; j++) tile(x + (j * 2 - 1) * 18 * s * open, y + (j * 2 - 1) * 6 * s * open, s, (j * 2 - 1) * .21 * open, '#efeaff', j + 1);
        });
        for (let el of aims) {
          let [x, y] = center(el),
            t = (ms - 535 - (h - y) * .66) / 300;
          if (t > 0 && t < 1 && y < h - 45) layer(Math.sin(Math.PI * t), () => {
            for (let sign of [-1, 1]) {
              let at = x + sign * (w / 2 - 35) * t;
              flare(at, y, 44, '#9487ffb5');
              line(at, y - 14, at, y + 14, ink, 1.7);
            }
          });
        }
      } else {
        const [x, y] = center(card.querySelector('.matchup') ?? card),
          [, v] = center(card.querySelector('.special-alt') ?? card),
          p = smooth((ms - 100) / 367),
          mid = (y + v) / 2;
        let rect = card.getBoundingClientRect();
        layer(smooth(ms / 120) * (1 - smooth((ms - 486) / 385)), () => {
          g.beginPath();
          g.roundRect(rect.left - box.left, rect.top - box.top, rect.width, rect.height, 18);
          g.clip();
          flare(x, mid, 136, '#7165ff8e');
          for (let j = 0; j < 2; j++) {
            let theta = Math.PI * j - .75 + smooth(ms / 760) * 4.8;
            loopArrow(x, mid, 90 - 11 * p, theta, 1.24, ink, 3);
          }
        });
        layer(1 - smooth((ms - 424) / 145), () => {
          for (let i of [-1, 1]) {
            let pos = x + i * 32;
            g.fillStyle = night ? '#191b2c' : '#f7f5ff';
            g.beginPath();
            g.roundRect(pos - 23, v - 22, 46, 44, 12);
            g.fill();
            for (let j = 2; j >= 0; j--) {
              let t = smooth((ms - 100 - j * 37) / 367),
                yy = y + (v - y) * t;
              layer(j === 0 ? .97 : .2, () => {
                g.beginPath();
                g.roundRect(pos - 23, yy - 22, 46, 44, 12);
                g.fillStyle = j ? '#9581ff' : '#5140c9';
                g.fill();
                g.strokeStyle = '#d9d4ff';
                g.lineWidth = 1.5;
                g.stroke();
                g.fillStyle = 'white';
                g.font = 'bold 20px -apple-system,Arial';
                g.textAlign = 'center';
                g.fillText(t < .42 ? scoreInputs[i < 0 ? 0 : 1]?.value || '?' : '?', pos, yy + 7);
              });
            }
          }
        });
        layer(smooth((ms - 390) / 140) * (1 - smooth((ms - 540) / 368)), () => {
          g.shadowColor = '#7367ff';
          g.shadowBlur = 14;
          g.strokeStyle = ink;
          g.lineWidth = 2;
          for (let i of [-1, 1]) {
            g.beginPath();
            g.roundRect(x + i * 32 - 23, v - 22, 46, 44, 12);
            g.stroke();
          }
          const t = smooth((ms - 525) / 320);
          flare(x + (dx - x) * t, v + (dy - v) * t, 40, '#b4aaffcc');
        });
      }
    }
  };
}
