/* ============ anhappy.com · 主页切换(home-switch.js)============
   所有主页共用,放在各页 <body> 的最开头;发布时放在站点根下。每套主页自己要做四件事,本文件不用改:
     1. <html data-home="风格名">:本页的风格名,记住的选择、交接数据、粒子风格都拿它对号;
     2. <head> 里放一小段「闸门脚本」:上一页没走成单页切换、真的跳转过来时,首帧先只铺底色、藏起正文;
     3. 屏幕右侧的切换按钮 <a class="float-switch" href="下一套的地址" data-switch="下一套的风格名">,
        样式表里留一条 html[data-home-guest="hidden"] .float-switch { display: none };
     4. 想要自己的粒子配色,在引入本文件之前写 window.HomeSwitchThemes = { 风格名: {...} }(不写就用同名的自带风格)。
   各页的按钮指向谁就切到谁:两套互相指、三套轮着指都行;按钮指回本页的地址,就是换回本页。
   点按钮走「单页切换」:要去的页面趁页面空闲预先装进一个透明的同源 iframe;点按钮时当前页先用那一页风格的粒子从按钮处
   扩散铺满全屏,铺满后直接换成显示那个 iframe(不发生导航,地址栏不变),粒子再缩回按钮散尽。
   两个方向都是「扩散铺满,再缩回按钮」。显示哪一套主页,屏幕边上就是那一套自己的切换按钮(样式、位置都与单独打开它时一样)。
   目标页还没装好就等它装好再换;装不上(被拦、超时)才退回真的跳转,跳转前后用同一批粒子接上(交接数据 + 闸门脚本)。
   本页被装进另一套主页的 iframe 里时是「游客模式」:没显示出来时藏起自己的切换按钮,把链接交给外层窗口打开。
   可选的「进站落地」:页面 <head> 顶部的入口脚本要是一进来就该显示别的主页(按记住的选择或随机抽到了它),就给 <html> 打上
   data-home-landing="那一套的风格名" data-home-landing-url="那一套的地址"(样式表里照闸门那样藏起正文、铺那一页的底色),
   本文件把那一页装进来直接显示,同样不改地址栏;装不上或等太久就撤掉闸门显示本页。
   系统开了「减少动态效果」时不放特效,直接换页;关闭 JavaScript 时按钮就是普通链接。 */
(function () {
  'use strict';

  const root = document.documentElement;
  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const rand = (a, b) => a + Math.random() * (b - a);
  const out2 = t => t * (2 - t);                                               /* 二次缓出:扩散用 */
  const out3 = t => 1 - Math.pow(1 - t, 3);                                     /* 三次缓出 */
  const front = p => Math.min(1, p * 1.12);                                     /* 出场进度:走到 89% 时前沿已经铺满全屏 */
  const mix = (a, b, t) => 'rgb(' + Math.round(a[0] + (b[0] - a[0]) * t) + ',' + Math.round(a[1] + (b[1] - a[1]) * t) + ',' + Math.round(a[2] + (b[2] - a[2]) * t) + ')';

  /* 粒子风格登记表:一套主页一种,名字与 <html data-home> 一致;换到哪套主页,就用哪套的风格。
     style 是画法:'blocks' 像素方块幕(按格盖上来,信号站那种),'disc' 圆规图纸幕(以按钮为圆心铺开,线稿版那种)。
     其余是配色:bg 底色;base / tint 底色与主色(方块幕的四档明暗由它们调出来);ink[] 粒子的几种颜色;
     glow / line 光斑与波纹色的 "r,g,b";cell 方块边长(blocks);grid 图纸格宽、pad 边缘羽化宽度(disc);halo 光斑半径。
     页面可以用 window.HomeSwitchThemes(引入本文件之前)或 HomeSwitch.addTheme(名字, 配置) 再登记,不必改本文件 */
  const THEMES = Object.assign({
    signal: {                                                                  /* 信号站:像素方块 + 星光拖尾 + 信号波纹。底色取自信号站的 --canvas */
      style: 'blocks', bg: '#0c1124', base: [12, 17, 36], tint: [118, 136, 240],
      ink: ['#ffab86', '#ffda9d', '#ffb89e', '#a9b6ff', '#ffffff'],
      glow: '255,171,134', line: '255,171,134', cell: 26, halo: 70, pad: 40,
    },
    amber: {                                                                   /* 线稿版:制图圆规 + 斜线填充 + 金色笔触 + 图纸标记。底色比页面实际底色略亮一点,像另铺了一张图纸 */
      style: 'disc', bg: '#15110a', base: [21, 17, 10], tint: [234, 184, 107], deep: [217, 164, 91],
      ink: ['#eab86b', '#f8dda6', '#d9a45b', '#fff1cf'],
      glow: '234,184,107', line: '248,221,166', grid: 48, halo: 44, pad: 80,
    },
  }, window.HomeSwitchThemes || {});
  const rgba = (c, a) => 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  const addTheme = (name, cfg) => { THEMES[name] = cfg; };

  /* ---------- 一次过场的全部状态与每帧计算。o = { width, height, ox, oy, canvas, dpr, mode: 'out' | 'in' } ---------- */
  function createFX(theme, o) {
    const th = THEMES[theme];
    if (!th) return { ctx: null };                                              /* 没登记的风格:不出特效 */
    if (!th.shades) th.shades = [th.bg, mix(th.base, th.tint, .16), mix(th.base, th.tint, .36), mix(th.base, th.tint, .72)];
    const f = {
      theme, th, mode: o.mode, w: o.width, h: o.height, ox: o.ox, oy: o.oy, dpr: o.dpr || 1, sized: false,
      canvas: o.canvas, ctx: o.canvas.getContext('2d'),
      parts: [], rings: [], p: 0, q: 0, phase: o.mode === 'out' ? 'cover' : 'hold',
      uOut: 1, uIn: 1,                                                         /* 像素幕:前沿走到多远算铺满 / 缩尽(信号站按格子重算) */
      start: null, last: null, hold0: null, loadedAt: 0, rev0: 0, spawn: 0, ring: 0, done: false,
      pending: false, timedOut: false, waitMax: Infinity,                    /* pending: 单页切换里还在等目标页装进 iframe */
      holdMin: 170, holdMax: 900, isLoaded: null, onReveal: null,
    };
    if (!f.ctx) return f;
    const far = (x, y) => Math.hypot(x - f.ox, y - f.oy);
    f.maxR = Math.max(far(0, 0), far(f.w, 0), far(0, f.h), far(f.w, f.h)) + (th.pad || 40);   /* 线稿版多出一个羽化宽度:前沿走满时图纸刚好盖住最远的角 */
    f.cover = clamp(f.maxR * .27, 220, 360);                                   /* 出场:铺满用时 */
    f.reveal = clamp(f.maxR * .36, 300, 480);                                  /* 入场:缩回按钮用时 */
    if (th.style === 'blocks') buildCells(f);
    f.resize = function (w, h, ox, oy) {                                       /* 铺满之后窗口或按钮位置变了(比如滚动条消失):按新情况重排 */
      f.ox = ox; f.oy = oy;
      if (f.th.style === 'blocks') buildCells(f);
      if (f.sized && w === f.w && h === f.h) return;                           /* 尺寸没变就不动画布:一改尺寸画布会被清空,露出下面的页面 */
      f.sized = true; f.w = w; f.h = h;
      const c = f.canvas, d = f.dpr;
      c.width = Math.round(w * d); c.height = Math.round(h * d);
      c.style.width = w + 'px'; c.style.height = h + 'px';
      f.ctx.setTransform(d, 0, 0, d, 0, 0);
      f.last = null;
      if (f.t !== undefined) draw(f, f.t, f.fade);                             /* 同一帧里立刻补画回来 */
    };
    f.beginReveal = function (now) {
      f.phase = 'reveal'; f.rev0 = now;
      for (const r of f.rings) r.v = -Math.abs(r.v) * 1.4;                    /* 波纹掉头,跟着往按钮里收 */
      if (f.onReveal) f.onReveal();
    };
    f.tick = function (now) {                                                  /* 推进并画出一帧,返回所处阶段 */
      if (f.start === null) f.start = now;
      const dt = f.last === null ? 1 / 60 : clamp((now - f.last) / 1000, 0, .05);
      f.last = now;
      const t = now - f.start;
      let fade = 1;
      if (f.mode === 'out') {
        f.p = clamp(t / f.cover, 0, 1);
        spawnCover(f, dt, out2(front(f.p)) * f.uOut * f.maxR);
        if (front(f.p) >= 1) f.phase = 'covered';
      } else {
        if (f.phase === 'hold') {
          if (f.hold0 === null) f.hold0 = now;
          spawnHold(f, dt);
          if (f.pending) {                                                     /* 单页切换:目标页还没装进 iframe,先停在铺满的画面上等 */
            if (now - f.hold0 >= f.waitMax) f.timedOut = true;
          } else {
            if (!f.loadedAt && f.isLoaded && f.isLoaded()) f.loadedAt = now;   /* 真的跳转过来的那一路:等目标页的资源到位 */
            if ((f.loadedAt && now - f.hold0 >= f.holdMin) || now - f.hold0 >= f.holdMax) f.beginReveal(now);
          }
        }
        if (f.phase === 'reveal') {
          f.q = clamp((now - f.rev0) / f.reveal, 0, 1);
          spawnReveal(f, dt, Math.max(0, (1 - out3(f.q) * f.uIn) * f.maxR));
          fade = 1 - out3(f.q);
          if (f.q >= 1) f.done = true;
        }
      }
      move(f, dt);
      draw(f, t, fade);
      f.t = t; f.fade = fade;
      return f.phase;
    };
    return f;
  }

  function buildCells(f) {                                                     /* 像素幕:按格覆盖。d0 是扩散的次序(近→远),d1 决定缩回的次序(远→近),各带一点抖动 */
    const S = f.w < 700 ? 18 : f.th.cell;
    f.cells = []; f.uOut = 1; f.uIn = 1;
    for (let y = 0; y < f.h; y += S) for (let x = 0; x < f.w; x += S) {
      const d = Math.hypot(x + S / 2 - f.ox, y + S / 2 - f.oy) / f.maxR;
      const d0 = clamp(d + rand(-.07, .07), 0, 1), d1 = clamp(d + rand(-.07, .07), 0, 1);
      f.uOut = Math.max(f.uOut, d0 + .045); f.uIn = Math.max(f.uIn, 1 - d1 + .03);
      f.cells.push({ x, y, S, d0, d1 });
    }
  }

  function add(f, x, y, vx, vy, life, size, ci, k, sub) {
    f.parts.push({ x, y, vx, vy, age: 0, life, size, ci, k, sub: sub || 0, seed: rand(0, TAU) });
  }

  /* 出场:前沿从按钮往外跑,粒子贴着前沿甩出来 */
  function spawnCover(f, dt, R) {
    if (f.th.style === 'blocks') {
      f.spawn += dt * 1150;
      for (; f.spawn >= 1 && f.parts.length < 560; f.spawn--) {
        const a = rand(0, TAU), r = R + rand(-8, 16), sp = rand(240, 820), va = a + rand(-.4, .4), roll = Math.random();
        add(f, f.ox + Math.cos(a) * r, f.oy + Math.sin(a) * r, Math.cos(va) * sp, Math.sin(va) * sp,
          rand(.5, 1.15), roll < .7 ? 4 + 2 * (Math.random() * 2 | 0) : rand(6, 10), Math.random() * f.th.ink.length | 0, roll < .7 ? 0 : roll < .95 ? 1 : 2);
      }
      f.ring += dt;
      for (; f.ring > .12; f.ring -= .12) f.rings.push({ r: 8, v: 640, age: 0, life: 1.05 });
    } else {
      f.spawn += dt * 760;
      for (; f.spawn >= 1 && f.parts.length < 460; f.spawn--) {
        if (Math.random() < .78) {                                             /* 笔触:贴着圆规圈甩出去 */
          const a = rand(0, TAU), r = R + rand(-40, 6), sp = rand(200, 660), va = a + (Math.random() < .5 ? 1 : -1) * rand(.55, 1.25);
          add(f, f.ox + Math.cos(a) * r, f.oy + Math.sin(a) * r, Math.cos(va) * sp, Math.sin(va) * sp, rand(.5, 1.05), 0, Math.random() * f.th.ink.length | 0, 10);
        } else {                                                               /* 图纸标记:落在格点上 */
          const a = rand(0, TAU), r = R * rand(.45, .98);
          add(f, Math.round((f.ox + Math.cos(a) * r) / 24) * 24, Math.round((f.oy + Math.sin(a) * r) / 24) * 24, 0, 0,
            rand(.55, 1.2), 3 + (Math.random() * 3 | 0), Math.random() * f.th.ink.length | 0, 11, Math.random() * 3 | 0);
        }
      }
      f.ring += dt;
      for (; f.ring > .2; f.ring -= .2) f.rings.push({ r: 12, v: 520, age: 0, life: .9 });
    }
  }

  function spawnHold(f, dt) {                                                  /* 铺满后那一拍:补一些原地闪烁的小东西,画面不呆 */
    if (f.th.style === 'blocks') {
      f.spawn += dt * 520;
      for (; f.spawn >= 1 && f.parts.length < 520; f.spawn--)
        add(f, rand(0, f.w), rand(0, f.h), rand(-14, 14), rand(-14, 14), rand(.7, 1.7), 6 + (Math.random() * 4 | 0), Math.random() * f.th.ink.length | 0, 2);
    } else {
      f.spawn += dt * 300;
      for (; f.spawn >= 1 && f.parts.length < 340; f.spawn--)
        add(f, Math.round(rand(0, f.w) / 24) * 24, Math.round(rand(0, f.h) / 24) * 24, 0, 0,
          rand(.6, 1.4), 3 + (Math.random() * 3 | 0), Math.random() * f.th.ink.length | 0, 11, Math.random() * 3 | 0);
    }
    f.ring += dt;
    for (; f.ring > .34; f.ring -= .34) f.rings.push({ r: 8, v: 400, age: 0, life: 1.3 });
  }

  /* 缩回:前沿往按钮里收,新粒子在前沿上生成、朝按钮飞;波纹也一圈圈往里收 */
  function spawnReveal(f, dt, R) {
    if (f.q > .75) { f.spawn = 0; return; }
    const sig = f.th.style === 'blocks';
    f.spawn += dt * (sig ? 900 : 760);
    for (; f.spawn >= 1 && f.parts.length < 560; f.spawn--) {
      const a = rand(0, TAU), r = R + rand(-10, 10), sp = rand(sig ? 480 : 380, sig ? 1100 : 900), va = a + Math.PI + rand(-.3, .3);
      add(f, f.ox + Math.cos(a) * r, f.oy + Math.sin(a) * r, Math.cos(va) * sp, Math.sin(va) * sp, rand(.3, .6), 0,
        sig ? (Math.random() < .5 ? 4 : 1) : Math.random() * f.th.ink.length | 0, sig ? 1 : 10);
    }
    f.ring += dt;
    for (; f.ring > .09; f.ring -= .09) f.rings.push({ r: R + 40, v: -1500, age: 0, life: .45 });
  }

  function move(f, dt) {
    const rev = f.phase === 'reveal', q = out3(f.q);
    const drag = f.mode === 'out' ? Math.exp(-3 * dt) : rev ? 1 : Math.exp(-1.4 * dt);
    const keep = [];
    for (const p of f.parts) {
      p.age += dt;
      if (p.age >= p.life) continue;
      p.vx *= drag; p.vy *= drag;
      if (rev && p.k !== 11 && p.k !== 2) {                                    /* 缩回:粒子被往按钮里抽 */
        const dx = p.x - f.ox, dy = p.y - f.oy, d = Math.hypot(dx, dy) || 1, k = -2600 * q * dt / d;
        p.vx += dx * k; p.vy += dy * k;
      }
      p.x += p.vx * dt; p.y += p.vy * dt;
      keep.push(p);
    }
    f.parts = keep;
    const rings = [];
    for (const r of f.rings) { r.age += dt; if (r.age < r.life && r.r + r.v * dt > 0) { r.r += r.v * dt; rings.push(r); } }
    f.rings = rings;
  }

  function draw(f, t, fade) {
    const ctx = f.ctx, out = f.mode === 'out', rev = f.phase === 'reveal';
    const uo = out2(front(f.p)) * f.uOut, ui = out3(f.q) * f.uIn;              /* 前沿走到哪了(缩回也是快起慢收:页面立刻露出来,最后在按钮处闪一下) */
    const R = Math.max(0, out ? uo * f.maxR : rev ? (1 - ui) * f.maxR : f.maxR);   /* 前沿半径:出场变大,缩回变小 */
    const k = out ? out3(f.p) : rev ? (f.q < .7 ? .5 + f.q / .7 : 1.5 * (1 - f.q) / .3) : 1;   /* 按钮处「入口」光斑:缩到最后闪一下 */
    ctx.clearRect(0, 0, f.w, f.h);
    if (f.th.style === 'blocks') drawBlocks(f, out ? uo : rev ? ui : -.2);
    else drawDisc(f, R);
    ctx.globalCompositeOperation = 'lighter';
    if (f.th.style === 'blocks' && rev && ui > 0) {                              /* 缩回的冲击圈 */
      ctx.strokeStyle = 'rgba(255,218,157,' + (.55 * (1 - f.q)).toFixed(3) + ')';
      ctx.lineWidth = 2; ctx.setLineDash([10, 6]);
      ctx.beginPath(); ctx.arc(f.ox, f.oy, R, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    if (k > 0) drawGlow(f, t, k);
    drawRings(f, fade);
    drawParts(f, t, fade);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /* 信号站的像素幕:出场时 u 是前沿进度,方块顺着前沿由小变大盖上来,刚盖上的几格发亮;
     缩回时 u 是收回进度,离按钮最远的先缩没,轮到的格先亮一下 */
  function drawBlocks(f, u) {
    const ctx = f.ctx, out = f.mode === 'out', buckets = [[], [], [], []];
    for (const c of f.cells) {
      let shade, s = c.S;
      if (out) {
        const e = u - c.d0;
        if (e < 0) continue;
        if (e < .045) { shade = 3; s = c.S * out3(e / .045); }
        else shade = e < .1 ? 2 : e < .17 ? 1 : 0;
      } else {
        const e = u - (1 - c.d1);
        if (e >= .03) continue;
        if (e >= 0) { shade = 2; s = c.S * (1 - out3(e / .03)); }
        else shade = e >= -.025 ? 1 : 0;
      }
      buckets[shade].push(c.x + (c.S - s) / 2, c.y + (c.S - s) / 2, s);
    }
    for (let i = 0; i < 4; i++) {
      const b = buckets[i];
      if (!b.length) continue;
      ctx.fillStyle = f.th.shades[i]; ctx.beginPath();
      for (let j = 0; j < b.length; j += 3) ctx.rect(b[j], b[j + 1], b[j + 2], b[j + 2]);
      ctx.fill();
    }
  }

  /* 线稿版的图纸幕:以按钮为圆心的一张图纸,R 是圆规圈半径,边缘带一段羽化 */
  function drawDisc(f, R) {
    const ctx = f.ctx, th = f.th, ox = f.ox, oy = f.oy;
    if (R <= 1) return;
    const soft = Math.min(80, R * .9), r0 = Math.max(0, R - soft);
    const g = ctx.createRadialGradient(ox, oy, r0, ox, oy, R);
    g.addColorStop(0, th.bg); g.addColorStop(1, rgba(th.base, 0));
    ctx.fillStyle = g; ctx.fillRect(0, 0, f.w, f.h);
    ctx.save(); ctx.beginPath(); ctx.arc(ox, oy, R, 0, TAU); ctx.clip();
    ctx.strokeStyle = rgba(th.deep || th.tint, .22); ctx.lineWidth = 1; ctx.beginPath();    /* 图纸网格 */
    for (let x = 0; x <= f.w; x += th.grid) { ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, f.h); }
    for (let y = 0; y <= f.h; y += th.grid) { ctx.moveTo(0, y + .5); ctx.lineTo(f.w, y + .5); }
    ctx.stroke();
    ctx.strokeStyle = 'rgba(' + th.line + ',.3)'; ctx.beginPath();                  /* 穿过圆心的十字基准线 */
    ctx.moveTo(0, oy + .5); ctx.lineTo(f.w, oy + .5); ctx.moveTo(ox + .5, 0); ctx.lineTo(ox + .5, f.h);
    ctx.stroke();
    const band = Math.min(170, R);                                                         /* 圆规圈内侧的斜线填充 */
    const hg = ctx.createRadialGradient(ox, oy, Math.max(0, R - band), ox, oy, R);
    hg.addColorStop(0, rgba(th.tint, 0)); hg.addColorStop(1, rgba(th.tint, .42));
    ctx.strokeStyle = hg; ctx.beginPath();
    for (let x = -f.h; x < f.w; x += 13) { ctx.moveTo(x, 0); ctx.lineTo(x + f.h, f.h); }
    ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(' + th.line + ',.95)'; ctx.lineWidth = 1.5;                /* 圆规圈与刻度 */
    ctx.beginPath(); ctx.arc(ox, oy, R, 0, TAU); ctx.stroke();
    ctx.strokeStyle = 'rgba(' + th.line + ',.5)'; ctx.lineWidth = 1; ctx.beginPath();
    for (let a = 0; a < TAU; a += TAU / 36) {
      const c = Math.cos(a), s = Math.sin(a);
      ctx.moveTo(ox + c * R, oy + s * R); ctx.lineTo(ox + c * (R + 8), oy + s * (R + 8));
    }
    ctx.stroke();
  }

  function drawGlow(f, t, k) {
    const ctx = f.ctx, pulse = .78 + .22 * Math.sin(t / 90), r = f.th.halo * (1 + .3 * pulse);
    const g = ctx.createRadialGradient(f.ox, f.oy, 0, f.ox, f.oy, r);
    g.addColorStop(0, 'rgba(' + f.th.glow + ',' + Math.min(1, .6 * k * pulse).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + f.th.glow + ',0)');
    ctx.fillStyle = g; ctx.fillRect(f.ox - r, f.oy - r, r * 2, r * 2);
    ctx.fillStyle = 'rgba(255,244,230,' + Math.min(1, .9 * k).toFixed(3) + ')';
    ctx.fillRect(f.ox - 2, f.oy - 2, 4, 4);
  }

  function drawRings(f, fade) {                                                /* 从按钮处荡开、缩回时又收回的虚线波纹 */
    const ctx = f.ctx, sig = f.th.style === 'blocks';
    ctx.lineWidth = sig ? 1.5 : 1.2;
    ctx.setLineDash(sig ? [6, 9] : [3, 6]);
    for (const r of f.rings) {
      const a = clamp(fade * (1 - r.age / r.life) * 2.2 * (sig ? .85 : .8), 0, 1);
      ctx.strokeStyle = 'rgba(' + f.th.line + ',' + a.toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(f.ox, f.oy, r.r, 0, TAU); ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  function drawParts(f, t, fade) {
    const ctx = f.ctx, ink = f.th.ink;
    ctx.lineWidth = 1.5; ctx.lineCap = 'round';
    for (const p of f.parts) {
      const a = fade * Math.min(1, p.age / .05, (1 - p.age / p.life) / .35);
      if (a <= 0) continue;
      ctx.globalAlpha = a;
      if (p.k === 0) {                                                         /* 像素方块,对齐 2px 网格 */
        ctx.globalAlpha = a * (.7 + .3 * Math.sin(t / 130 + p.seed));
        ctx.fillStyle = ink[p.ci];
        ctx.fillRect(Math.round(p.x / 2) * 2 - p.size / 2, Math.round(p.y / 2) * 2 - p.size / 2, p.size, p.size);
      } else if (p.k === 1 || p.k === 10) {                                    /* 星光拖尾 / 金色笔触:顺着速度方向的短线 */
        const sp = Math.hypot(p.vx, p.vy) || 1, L = clamp(sp * (p.k === 1 ? .032 : .05), 3, 34);
        ctx.strokeStyle = ink[p.ci];
        ctx.beginPath(); ctx.moveTo(p.x - p.vx / sp * L, p.y - p.vy / sp * L); ctx.lineTo(p.x, p.y); ctx.stroke();
      } else if (p.k === 2) {                                                  /* 十字星光 */
        const tw = .5 + .5 * Math.sin(t / 105 + p.seed), arm = p.size * (.3 + .7 * tw);
        ctx.globalAlpha = a * (.45 + .55 * tw); ctx.strokeStyle = ink[p.ci];
        ctx.beginPath();
        ctx.moveTo(p.x - arm, p.y); ctx.lineTo(p.x + arm, p.y); ctx.moveTo(p.x, p.y - arm); ctx.lineTo(p.x, p.y + arm);
        ctx.stroke();
        ctx.fillStyle = ink[ink.length - 1]; ctx.fillRect(p.x - 1, p.y - 1, 2, 2);
      } else {                                                                 /* 图纸标记:+ ○ □ */
        ctx.globalAlpha = Math.min(1, a * Math.sin(Math.PI * p.age / p.life) * 1.1); ctx.strokeStyle = ink[p.ci];
        if (p.sub === 0) {
          ctx.beginPath(); ctx.moveTo(p.x - p.size, p.y); ctx.lineTo(p.x + p.size, p.y); ctx.moveTo(p.x, p.y - p.size); ctx.lineTo(p.x, p.y + p.size); ctx.stroke();
        } else if (p.sub === 1) { ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke(); }
        else ctx.strokeRect(p.x - p.size, p.y - p.size, p.size * 2, p.size * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  /* 交接:把这一瞬的粒子与波纹压成数组。只有退回真的跳转时才用得到 */
  function snapState(f) {
    const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
    return {
      v: 1, theme: f.theme, t: Date.now(), w: f.w, h: f.h, ox: r1(f.ox), oy: r1(f.oy),
      parts: f.parts.map(p => [r1(p.x), r1(p.y), r1(p.vx), r1(p.vy), r2(p.age), r2(p.life), p.size, p.ci, p.k, p.sub, r2(p.seed)]),
      rings: f.rings.map(r => [r1(r.r), r.v, r2(r.age), r.life]),
    };
  }
  function loadState(f, s) {
    f.parts = s.parts.map(a => ({ x: a[0], y: a[1], vx: a[2], vy: a[3], age: a[4], life: a[5], size: a[6], ci: a[7], k: a[8], sub: a[9], seed: a[10] }));
    f.rings = s.rings.map(a => ({ r: a[0], v: a[1], age: a[2], life: a[3] }));
  }

  window.HomeSwitch = { THEMES, addTheme, createFX, snapState, loadState };

  /* ---------- 以下是把特效接到页面上的部分 ---------- */
  const home = root.dataset.home;                                               /* 本页的风格名(<html data-home>) */
  if (!home) return;

  const KEY = 'anhappy-home-switch', GATE = 'data-home-switch', GUEST = 'data-home-guest';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let fx = null, bail = 0, btn = null;
  window.HomeSwitch.current = function () { return fx; };

  let embedded = false;
  try { embedded = window.parent !== window; } catch (e) { embedded = true; }

  /* ---------- 游客模式:本页装在另一套主页的 iframe 里 ---------- */
  if (embedded) {
    root.setAttribute(GUEST, 'hidden');                                         /* 各页样式表里都有:没显示出来时藏起本页的切换按钮 */
    const shown = () => root.getAttribute(GUEST) === 'shown';
    document.addEventListener('click', function (e) {
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (a && a.matches('.float-switch')) {                                    /* 本页自己的切换按钮:显示在外层那页里时,点它就交给外层窗口去切 */
        if (e.defaultPrevented) return;
        if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {  /* 新标签页打开:照浏览器默认行为来,只记住选择 */
          try { localStorage.setItem('anhappy-home', a.dataset.switch); } catch (err) {}
          return;
        }
        if (!shown()) return;
        e.preventDefault();
        try { if (window.top.HomeSwitch) window.top.HomeSwitch.go(a.getAttribute('href'), a.dataset.switch); } catch (err) {}
        return;
      }
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if (!a || (a.target && a.target !== '_self')) return;
      const href = a.getAttribute('href');
      if (href.charAt(0) === '#') {                                             /* 页内锚点:就在这个 iframe 里滚 */
        const el = href.length > 1 ? document.querySelector(href) : null;
        if (!el) return;
        e.preventDefault();
        el.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth' });
        if (el.hasAttribute('tabindex')) el.focus({ preventScroll: true });
        return;
      }
      if (!/^(https?:|\/)/.test(href)) return;
      e.preventDefault();
      window.top.location.href = a.href;                                        /* 其余链接交给外层窗口打开,和不在 iframe 里一样 */
    });
    return;
  }

  /* ---------- 宿主模式:本页是外层窗口,其它主页按地址各装进一个 iframe ---------- */
  /* 一页一份,装过就留着:两套主页互相指也好,三套轮着指也好,每一页的按钮指向谁就换到谁;按钮指回本页的地址就是换回本页。
     装进来的页面用「透明」而不是 visibility:hidden 藏:透明的图层浏览器照样提前画好,换过去的那一刻不用现画,画面不会定住一瞬。
     不加 will-change:把 iframe 提升成合成层以后,它里面的平滑滚动在有些环境里会卡住不动 */
  const GUEST_CSS = 'position:fixed;left:0;top:0;width:100%;height:100%;border:0;z-index:3;opacity:0;pointer-events:none';
  const BEAT = 70;                                                             /* 铺满后停的一拍 */
  const slowNet = !!(navigator.connection && (navigator.connection.saveData || /2g|3g/.test(navigator.connection.effectiveType || '')));
  function idle(fn) {                                                          /* 页面闲下来再做的事(预装);省流量或 2G/3G 下不做 */
    if (slowNet) return;
    setTimeout(function () { if (window.requestIdleCallback) requestIdleCallback(fn, { timeout: 2000 }); else fn(); }, 1200);
  }
  const pageUrl = function (href) {                                            /* 一页的身份:协议 + 主机 + 路径(去掉末尾的斜杠),不带查询串和锚点 */
    try { const u = new URL(href, location.href); return u.origin + u.pathname.replace(/\/+$/, ''); } catch (e) { return ''; }
  };
  const ownUrl = pageUrl(location.href);
  const tabOf = (d, base) => ({                                                /* 一套主页在标签页上的样子:图标、主题色(地址栏相对的图标地址换成绝对地址);标题各页写成同一个,不换 */
    icons: [...d.querySelectorAll('link[rel~="icon"]')].map(l => ({ href: new URL(l.getAttribute('href'), base).href, rel: l.getAttribute('rel'), type: l.getAttribute('type'), sizes: l.getAttribute('sizes') })),
    theme: (d.querySelector('meta[name="theme-color"]') || {}).content || '',
  });
  const ownTab = tabOf(document, location.href);
  let curTab = ownTab;
  function setTab(t) {                                                         /* 标签页图标和主题色跟着屏幕上显示的那一套主页走 */
    if (t === curTab) return;
    curTab = t;
    for (const l of document.querySelectorAll('link[rel~="icon"]')) l.remove();
    for (const it of t.icons) {
      const l = document.createElement('link');
      l.setAttribute('rel', it.rel); if (it.type) l.setAttribute('type', it.type); if (it.sizes) l.setAttribute('sizes', it.sizes);
      l.setAttribute('href', it.href); document.head.appendChild(l);
    }
    let m = document.querySelector('meta[name="theme-color"]');
    if (t.theme) {
      if (!m) { m = document.createElement('meta'); m.setAttribute('name', 'theme-color'); document.head.appendChild(m); }
      m.setAttribute('content', t.theme);
    } else if (m) m.remove();
  }
  let pages = [], shownPage = null, next = null, ownHidden = false, inerted = [];   /* pages: 装进来的各页 { url, href, theme, frame, state, timer };shownPage: 此刻显示着的那一页(null = 本页);next: 本页按钮指向的那一页 */
  let waiting = null, waitTimer = 0;                                          /* 点了要换去的那一页风格还没学到(它还没装进来):先等它装好 */
  window.HomeSwitch.host = function () {
    return { guestState: next ? next.state : 'none', guestShown: !!shownPage, shown: shownPage ? shownPage.href : '', ownHidden,
      waiting: waiting ? waiting.href : '', landing: landing ? landing.href : '', themes: Object.keys(THEMES),
      pages: pages.map(p => ({ href: p.href, theme: p.theme, state: p.state, shown: p === shownPage })) };
  };
  window.HomeSwitch.go = function (href, theme) { go(href, theme); };           /* 任何一页的切换按钮都走这里(装在里面的页面经 window.top 调用) */
  window.HomeSwitch.back = function () { go(location.href, home); };            /* 换回本页 */

  function pageFor(href, theme) {                                              /* 按地址认页:同一个地址只装一份 */
    const url = pageUrl(href);
    let p = pages.find(o => o.url === url);
    if (!p) {
      let abs = href;
      try { abs = new URL(href, location.href).href; } catch (e) {}             /* 装进 iframe 用的地址:照按钮上写的来,末尾带不带斜杠都由页面自己决定 */
      p = { url: url, href: abs, theme: theme || '', frame: null, state: 'none', timer: 0 };
      pages.push(p);
    } else if (theme && !p.theme) p.theme = theme;
    return p;
  }

  /* ---------- 进站落地:入口脚本(<head> 顶部)按记住的选择或随机,要一进来就显示别的主页 ---------- */
  /* 入口脚本已经给 <html> 打上 data-home-landing(样式表里:只铺那一页的底色,正文藏起)。这里马上把那一页装进来,
     装好就直接换显示——没有点击,也就没有粒子;地址栏自始至终是本页的。装不上、或者等太久,就撤掉闸门显示本页,
     并记下这个标签页以后进站就落在本页(入口脚本读同一个键),免得每次进来都先空等一场。 */
  let landing = null, landingTimer = 0;
  const LANDING_MAX = 3000, TAB = 'anhappy-home-landing';
  function landingDone() {
    clearTimeout(landingTimer); landingTimer = 0; landing = null;
    root.removeAttribute('data-home-landing');
    root.style.removeProperty('--home-landing-bg');
  }
  function landingGiveUp() {
    if (!landing) return;
    let kept = false;
    try { kept = localStorage.getItem('anhappy-home') === landing.theme; } catch (e) {} /* 记住的就是它:下次进来照旧再试(访客点名要这一套) */
    if (!kept) { try { sessionStorage.setItem(TAB, home); } catch (e) {} }             /* 只是随机抽到的:这个标签页以后进站就落在本页,不必每次空等 */
    landingDone();
  }
  function startLanding() {
    const href = root.getAttribute('data-home-landing-url') || '', theme = root.getAttribute('data-home-landing') || '';
    if (!href || !theme || pageUrl(href) === ownUrl) { landingDone(); return; }  /* 入口脚本没说清楚落在哪:照常显示本页 */
    landing = pageFor(href, theme);
    landingTimer = setTimeout(landingGiveUp, LANDING_MAX);
    load(landing);
  }

  function makeCanvas(w, h) {
    const dpr = Math.min(devicePixelRatio || 1, 2), c = document.createElement('canvas');
    c.setAttribute('aria-hidden', 'true');
    c.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none';
    const ctx = c.getContext('2d');
    return { canvas: c, dpr: dpr, ctx: ctx };
  }

  function loop() {
    if (!fx) return;
    const f = fx;
    try { f.tick(performance.now()); }
    catch (err) {                                                             /* 特效出错:宁可没特效,也不能让幕布把页面盖住 */
      const to = f.to;
      reset();
      if (f.swap && to !== shownPage) {                                         /* 已经铺满、正要换页:把该换的换完 */
        if (!to || to.state === 'ready') showPage(to); else location.assign(to.href);
      }
      return;
    }
    if (f.mode === 'out' && f.phase === 'covered') {                          /* 铺满了 */
      f.mode = 'in'; f.phase = 'hold'; f.hold0 = null; f.q = 0;
      if (!f.to || f.to.state === 'ready') swap(f);                            /* 换回本页:它就压在底下,不用等谁 */
      else if (f.to.state === 'failed') { crossDoc(f); return; }
      else { f.pending = true; f.waitMax = 2500; }
    } else if (f.pending) {
      if (f.timedOut || f.to.state === 'failed') { crossDoc(f); return; }
      if (f.to.state === 'ready') swap(f);
    }
    if (f.done) { reset(); return; }
    f.raf = requestAnimationFrame(loop);
  }

  function swap(f) {                                                           /* 铺满了:换成显示要去的哪一页 */
    const to = f.to;
    showPage(to);
    f.pending = false; f.hold0 = null; f.holdMin = BEAT; f.loadedAt = performance.now();
    f.onReveal = function () {                                                 /* 新页跟着幕布缩回轻轻浮出来:切过去时只淡入目标页自己的内容。
                                                                                整个 iframe 一起淡入的话,会透出压在底下的旧主页(两个主页的字标叠在一起) */
      let el = document.body;
      try { if (to) el = to.frame.contentDocument.body; } catch (e) {}
      if (el && el.animate) el.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    };
    const r = buttonRect();                                                    // 滚动条撤掉或回来,按钮跟着挪;幕布正盖着,重排看不出来
    f.resize(innerWidth, innerHeight, r.left + r.width / 2, r.top + r.height / 2);
  }

  function crossDoc(f) {                                                       /* iframe 这条路走不通:退回真的跳转,粒子交给目标页接着画 */
    try { sessionStorage.setItem(KEY, JSON.stringify(snapState(f))); } catch (e) {}
    location.assign(f.to.href);
    bail = setTimeout(function () {                                            /* 跳转没成(被拦下或网络出错):撤掉幕布,别留交接数据 */
      try { sessionStorage.removeItem(KEY); } catch (e) {}
      reset();
    }, 3000);
  }

  function reset() {                                                           /* 撤掉幕布。从往返缓存里回来时也走这里 */
    if (!fx) return;
    cancelAnimationFrame(fx.raf); clearTimeout(bail); bail = 0;
    const c = fx.canvas;
    fx = null;
    c.remove();
  }

  function load(p) {                                                           /* 把一套主页装进一个透明的 iframe */
    if (p.state !== 'none') return;
    const theme = p.theme, href = p.href;
    const frame = document.createElement('iframe');
    frame.style.cssText = GUEST_CSS;
    frame.style.background = (THEMES[theme] || {}).bg || '';                   /* 底色先铺上那一套主页的,免得它还没画出来时闪白 */
    frame.setAttribute('aria-hidden', 'true');
    frame.setAttribute('tabindex', '-1');
    frame.setAttribute('inert', '');                                           /* 透明着的时候键盘和读屏都不该进得去 */
    frame.title = 'anhappy.com 主页';
    p.frame = frame; p.state = 'loading';
    const usable = function () {
      try { return !!frame.contentDocument && frame.contentDocument.documentElement.hasAttribute('data-home'); } catch (e) { return false; }
    };
    frame.addEventListener('load', function () {
      if (p.state !== 'loading') return;
      let at = null;
      try { at = frame.contentWindow.location.href; } catch (e) {}              /* 读不出地址:装进来的是浏览器的错误页(跨源) */
      if (at === 'about:blank') return;                                         /* 刚插进文档时先为 about:blank 触发一次,那一次不算 */
      if (pageUrl(at) !== p.url || !usable()) { fail(p); return; }              /* 404 页、错误页、被拦下:都算装不上 */
      clearTimeout(p.timer);
      p.state = 'ready';
      const pause = function () { try { if (shownPage !== p) frame.contentWindow.__homePaused = true; } catch (e) {} };   /* 没显示时让它的背景动画歇着 */
      try {                                                                    /* 先让它画上几帧把图都准备好,换过去的那一刻才不用现画 */
        const de = frame.contentDocument.documentElement;
        p.theme = de.dataset.home || theme;                                    /* 风格以那一页自己声明的为准 */
        frame.title = de.dataset.homeName || 'anhappy.com 主页';
        const w = frame.contentWindow;
        w.requestAnimationFrame(function () { w.requestAnimationFrame(function () { w.requestAnimationFrame(pause); }); });
      } catch (e) { pause(); }
      try {                                                                    /* 那一页自己带来的风格(它的 window.HomeSwitchThemes)学到这边来:以后换到它,就用它的粒子 */
        const extra = frame.contentWindow.HomeSwitchThemes;
        if (extra && extra[p.theme] && !THEMES[p.theme]) THEMES[p.theme] = extra[p.theme];
      } catch (e) {}
      if (p === landing) {                                                       /* 进站落地:装好了就直接显示它,不放过场 */
        landingDone();
        showPage(p);
        try {
          const body = frame.contentDocument.body;                               /* 和切换过去时一样,内容轻轻浮出来 */
          if (!reduced.matches && body.animate) body.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
        } catch (e) {}
      }
      if (waiting === p) { clearTimeout(waitTimer); waiting = null; go(p.href, p.theme); }   /* 有人正等着换过去:风格到手了,现在过场 */
      preloadNext(p);
    });
    frame.addEventListener('error', function () { fail(p); });
    p.timer = setTimeout(function () { fail(p); }, 12000);
    frame.src = href;
    root.appendChild(frame);
  }

  function fail(p) {
    if (p.state === 'failed') return;
    p.state = 'failed'; clearTimeout(p.timer);
    if (p.frame) { p.frame.remove(); p.frame = null; }
    if (p === landing) landingGiveUp();                                          /* 进站本该落在它上面:装不上就显示本页 */
    if (waiting === p) { waiting = null; location.assign(p.href); }             /* 有人正等着换过去:装不上就照常跳转 */
  }

  function preloadNext(p) {                                                    /* 这一页的按钮还指向别的主页(三套以上轮着切):闲下来也把那一页装进来,它的风格才能提前学到 */
    let href = '', theme = '';
    try { const b = p.frame.contentDocument.querySelector('.float-switch'); if (b) { href = b.getAttribute('href'); theme = b.dataset.switch; } } catch (e) {}
    const url = pageUrl(href);
    if (!href || url === ownUrl) return;
    const q = pageFor(href, theme);
    if (q.state === 'none') idle(function () { load(q); });
  }

  function busy() {                                                            /* 等风格的那一小会儿:让屏幕上的按钮闪几下,表示点到了 */
    if (reduced.matches) return;
    let el = btn;
    if (shownPage) { try { el = shownPage.frame.contentDocument.querySelector('.float-switch') || btn; } catch (e) {} }
    try { el.animate([{ opacity: .45 }, { opacity: 1 }], { duration: 280, iterations: 4, easing: 'ease-in-out' }); } catch (e) {}
  }

  function buttonRect() {                                                      /* 屏幕上此刻看得见的那个切换按钮:显示哪一套主页就是哪一套自己的 */
    if (shownPage) {
      try { return shownPage.frame.contentDocument.querySelector('.float-switch').getBoundingClientRect(); } catch (e) {}
    }
    return btn.getBoundingClientRect();
  }

  function showPage(p) {                                                       /* 换显示:p 为 null 是本页 */
    if (p === shownPage) return;
    const from = shownPage;
    let fb = null, tb = null;
    if (from) { try { fb = from.frame.contentDocument.querySelector('.float-switch'); } catch (e) {} }
    if (p) tb = p.frame.contentDocument.querySelector('.float-switch');
    const moveFocus = from ? !!fb && from.frame.contentDocument.activeElement === fb && fb.matches(':focus-visible')
      : !!btn && document.activeElement === btn && btn.matches(':focus-visible'); /* 键盘用户刚按过按钮:焦点跟着按钮走;鼠标点的不跟,免得凭空亮出焦点框 */
    if (p) {
      if (!ownHidden) {
        ownHidden = true;
        root.style.overflow = 'hidden';                                         /* 撤掉本页的滚动条,免得里外各一条 */
        window.__homePaused = true;
      }
      hideOwn();                                                                /* 进站落地时正文可能还没解析完:按钮和后解析出来的内容在这里补上 */
    } else if (ownHidden) {
      ownHidden = false;
      window.__homePaused = false;
      for (const el of inerted) el.inert = false;
      inerted = [];
      if (btn) btn.style.display = '';
      root.style.overflow = '';
    }
    if (from) {                                                                /* 刚才显示着的那一页退到透明 */
      from.frame.style.opacity = '0'; from.frame.style.pointerEvents = 'none';
      from.frame.setAttribute('aria-hidden', 'true'); from.frame.setAttribute('tabindex', '-1'); from.frame.setAttribute('inert', '');
      try { from.frame.contentWindow.__homePaused = true; from.frame.contentDocument.documentElement.setAttribute(GUEST, 'hidden'); } catch (e) {}
    }
    if (p) {
      try {
        const w = p.frame.contentWindow;
        w.__homePaused = false; w.scrollTo({ top: 0, left: 0, behavior: 'instant' });   /* 目标页可能设了平滑滚动,这里要立刻回到顶上 */
        p.frame.contentDocument.documentElement.setAttribute(GUEST, 'shown');
      } catch (e) {}
      p.frame.style.opacity = '1'; p.frame.style.pointerEvents = 'auto';
      p.frame.removeAttribute('aria-hidden'); p.frame.removeAttribute('tabindex'); p.frame.removeAttribute('inert');
    }
    shownPage = p;
    scrollTo(0, 0);
    let tab = ownTab;
    if (p) { try { tab = tabOf(p.frame.contentDocument, p.frame.contentWindow.location.href); } catch (e) {} }
    setTab(tab);                                                               /* 标签页的图标、主题色换成所显示那一页自己的 */
    if (moveFocus) { try { const el = p ? tb : btn; if (el) el.focus({ preventScroll: true }); } catch (e) {} }
  }

  function hideOwn() {                                                          /* 本页的内容和按钮让位:另一套主页压在上面时,键盘、读屏和鼠标都进不去,按钮也不露出来
                                                                                  (显示的是另一套主页自己的按钮,样式和位置都与单独打开它时一样) */
    for (const el of document.body.children) {
      if (el.tagName !== 'SCRIPT' && !el.inert) { el.inert = true; inerted.push(el); }
    }
    if (btn) btn.style.display = 'none';
  }

  function startOut(theme, target, ox, oy) {
    const made = makeCanvas(innerWidth, innerHeight);
    const f = createFX(theme, { width: innerWidth, height: innerHeight, ox: ox, oy: oy, canvas: made.canvas, dpr: made.dpr, mode: 'out' });
    if (!f.ctx) {                                                              /* 连画布都建不出来:不出特效,直接换 */
      if (!target || target.state === 'ready') showPage(target); else location.assign(target.href);
      return;
    }
    f.to = target; f.swap = true;
    fx = f;
    f.resize(innerWidth, innerHeight, ox, oy);
    root.appendChild(made.canvas);
    loop();
  }

  function startIn(data) {                                                     /* 真的跳转过来的那一路:闸门脚本已经把正文藏起来了 */
    const made = makeCanvas(innerWidth, innerHeight);
    const f = createFX(data.theme, { width: innerWidth, height: innerHeight, ox: clamp(data.ox, 0, innerWidth), oy: clamp(data.oy, 0, innerHeight), canvas: made.canvas, dpr: made.dpr, mode: 'in' });
    if (!f.ctx || !Array.isArray(data.parts) || !Array.isArray(data.rings)) { root.removeAttribute(GATE); return; }
    loadState(f, data);
    f.isLoaded = function () { return document.readyState === 'complete'; };
    f.onReveal = function () {                                                 /* 正文跟着幕布缩回轻轻浮出来 */
      if (document.body && document.body.animate) document.body.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 320, easing: 'ease-out' });
    };
    fx = f;
    f.resize(innerWidth, innerHeight, f.ox, f.oy);
    f.tick(performance.now());                                                 /* 先画好整幅幕布,再放开正文:中间不会闪一下 */
    root.appendChild(made.canvas);
    root.removeAttribute(GATE);
    loop();
  }

  function go(href, theme) {                                                   /* 换到按钮指向的那一页;就是本页的地址则换回本页 */
    if (fx) return;                                                            /* 上一次过场还没放完 */
    const target = href && pageUrl(href) !== ownUrl ? pageFor(href, theme) : null;   /* 按钮指回本页的地址,就是换回本页 */
    const name = target ? target.theme : home;
    try { localStorage.setItem('anhappy-home', name); } catch (err) {}         /* 入口脚本(<head> 顶部)读同一个键 */
    if (target && target.state !== 'failed') load(target);                      /* 装过没装上就不再试:这一下照常跳转,别让人对着幕布等 */
    if (!THEMES[name]) {                                                        /* 那一页的风格还没学到(它还没装进来):等它装好,学到风格再过场 */
      if (!target || target.state === 'ready') { showPage(target); return; }      /* 已经在眼前却仍没有风格:那一页没带风格定义,不出特效,直接换 */
      if (target.state === 'failed') { location.assign(target.href); return; }
      waiting = target; clearTimeout(waitTimer);
      waitTimer = setTimeout(function () { if (waiting === target) { waiting = null; location.assign(target.href); } }, 2500);
      busy();
      return;
    }
    if (reduced.matches) {                                                     /* 减少动态效果:不出特效。那一页已经在了就直接换,否则照常跳转 */
      if (!target || target.state === 'ready') showPage(target); else location.assign(target.href);
      return;
    }
    const r = buttonRect();                                                     /* 粒子从屏幕上看得见的那个按钮处出发 */
    startOut(name, target, r.left + r.width / 2, r.top + r.height / 2);
  }

  function onClick(e) {                                                        /* 本页自己的按钮:只有本页显示着的时候才点得到 */
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) {  /* 新标签页打开:照浏览器默认行为来 */
      try { if (next) localStorage.setItem('anhappy-home', next.theme); } catch (err) {}
      return;
    }
    e.preventDefault();
    if (next) go(next.href, next.theme);
  }

  function hook() {
    btn = document.querySelector('.float-switch');
    if (!btn) { document.addEventListener('DOMContentLoaded', hook, { once: true }); return; }   /* 本文件在 <body> 开头,按钮还没解析到 */
    if (ownHidden) hideOwn();                                                    /* 进站落在了别的主页上,本页的按钮这时才解析出来:照样让位 */
    const href = btn.getAttribute('href');
    if (href) next = pageFor(href, btn.dataset.switch);                        /* 本页按钮指向的那一页 */
    if (next) btn.addEventListener('click', onClick);
    const preload = function () { if (next && next.url !== ownUrl) load(next); };
    idle(preload);                                                             /* 页面空闲时先把按钮指向的那一页装好,点的时候才不用等 */
    for (const ev of ['pointerenter', 'focus', 'pointerdown']) btn.addEventListener(ev, preload);
  }

  window.addEventListener('pageshow', function (e) { if (e.persisted) reset(); });   /* 从往返缓存里回来:幕布若还挂着就撤掉 */

  const data = window.__homeSwitchIn;                                          /* 闸门脚本(<head> 里)留下的交接数据:这一趟是退回真的跳转过来的 */
  window.__homeSwitchIn = null;
  if (data && data.v === 1 && data.theme === home && root.getAttribute(GATE) === 'in' && !reduced.matches) startIn(data);
  else if (root.hasAttribute(GATE)) root.removeAttribute(GATE);
  if (root.hasAttribute('data-home-landing')) startLanding();                   /* 入口脚本说这一趟该落在别的主页上 */
  hook();
})();
