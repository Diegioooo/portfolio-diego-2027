/* Small interactive dots inspired by the Wiemer waitlist, drawn without dependencies. */
(() => {
  const canvas = document.getElementById('portfolio-dots');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const hover = matchMedia('(hover: hover) and (pointer: fine)');
  const spacing = 21;
  const waveCanvas = document.createElement('canvas');
  waveCanvas.id = 'portfolio-shockwave';
  waveCanvas.setAttribute('aria-hidden', 'true');
  document.body.appendChild(waveCanvas);
  const waveCtx = waveCanvas.getContext('2d');
  let waves = [];
  function startProjectWave({x, y}) {
    if (reduced.matches || !waveCtx) return;
    const reach = Math.max(Math.hypot(x,y),Math.hypot(width-x,y),Math.hypot(x,height-y),Math.hypot(width-x,height-y));
    waves.push({x,y,reach:reach+60,start:performance.now(),duration:1200});
    waves = waves.slice(-3);
    wake();
  }
  window.addEventListener('portfolio-project-open', event => startProjectWave(event.detail));
  // Keep the existing touch/keyboard navigation; decorate its normal link activation.
  document.addEventListener('click', event => {
    const link=event.target.closest('a[download], a[href^="/work/"]');
    if (!link || (!link.hasAttribute('download') && !document.querySelector('[data-namespace="home"]')) || event.button!==0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const rect=link.getBoundingClientRect();
    startProjectWave({x:event.detail?event.clientX:rect.left+rect.width/2,y:event.detail?event.clientY:rect.top+rect.height/2});
  }, {capture:true});
  let dots = [], width = 0, height = 0, frame = 0, previous = 0;
  let pointer = { x: -1000, y: -1000, time: 0 };

  function build() {
    width = innerWidth; height = innerHeight;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    waveCanvas.width=canvas.width; waveCanvas.height=canvas.height;
    waveCtx?.setTransform(dpr,0,0,dpr,0,0);
    dots = [];
    // Alternate rows are offset by half a cell, matching the supplied reference.
    for (let row = 0, y = 7; y < height; row++, y += spacing) {
      for (let x = 10 + (row % 2) * spacing / 2; x < width; x += spacing) {
        dots.push({ x, y, dx: 0, dy: 0, vx: 0, vy: 0, glow: 0 });
      }
    }
    wake();
  }
  function wake() {
    if (!frame && !document.hidden) frame = requestAnimationFrame(draw);
  }
  function draw(now) {
    frame = 0;
    const dt = Math.min((now - previous) / 16.667 || 1, 2);
    previous = now;
    ctx.clearRect(0, 0, width, height);
    let moving = false;
    for (const dot of dots) {
      if (reduced.matches) {
        dot.dx = dot.dy = dot.vx = dot.vy = dot.glow = 0;
      } else {
        dot.vx = (dot.vx - dot.dx * .045 * dt) * Math.pow(.84, dt);
        dot.vy = (dot.vy - dot.dy * .045 * dt) * Math.pow(.84, dt);
        dot.dx += dot.vx * dt; dot.dy += dot.vy * dt;
        const distance = Math.hypot(dot.x - pointer.x, dot.y - pointer.y);
        const target = Math.max(0, 1 - distance / 65);
        dot.glow += (target - dot.glow) * Math.min(1, .2 * dt);
      }
      moving ||= Math.abs(dot.vx) + Math.abs(dot.vy) + Math.abs(dot.dx) + Math.abs(dot.dy) > .035 || Math.abs(dot.glow - Math.max(0, 1 - Math.hypot(dot.x - pointer.x, dot.y - pointer.y) / 65)) > .005;
      const t = dot.glow;
      ctx.fillStyle = `rgb(${Math.round(19 + 236*t)},${Math.round(19 + 18*t)},${Math.round(19 - 19*t)})`;
      ctx.beginPath(); ctx.arc(dot.x + dot.dx, dot.y + dot.dy, 2 + t * .45, 0, Math.PI * 2); ctx.fill();
    }
    if (waveCtx) {
      waveCtx.clearRect(0,0,width,height);
      waves = reduced.matches ? [] : waves.filter(wave => now-wave.start < wave.duration);
      for (const wave of waves) {
        const progress=Math.max(0,(now-wave.start)/wave.duration);
        const radius=wave.reach*progress;
        const fade=Math.min(1,(1-progress)*5);
        for (const dot of dots) {
          const dx=dot.x-wave.x,dy=dot.y-wave.y,distance=Math.hypot(dx,dy);
          const band=Math.abs(distance-radius);
          if (band>45) continue;
          const strength=Math.pow(1-band/45,2)*fade;
          const push=Math.sin((distance-radius)/45*Math.PI)*8*strength;
          waveCtx.globalAlpha=strength;
          waveCtx.fillStyle='#ff2500';
          waveCtx.beginPath();
          waveCtx.arc(dot.x+(distance?dx/distance*push:0),dot.y+(distance?dy/distance*push:0),2+strength*.9,0,Math.PI*2);
          waveCtx.fill();
        }
      }
      waveCtx.globalAlpha=1;
    }
    if ((moving || waves.length) && !reduced.matches) wake();
  }
  window.addEventListener('pointermove', event => {
    if (!hover.matches || event.pointerType === 'touch' || reduced.matches) return;
    const now = performance.now(), dt = Math.max(now - pointer.time, 16);
    const speed = pointer.time ? Math.min(Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)/dt, 3) : 0;
    pointer = {x:event.clientX,y:event.clientY,time:now};
    for (const dot of dots) {
      const dx=dot.x-pointer.x, dy=dot.y-pointer.y, distance=Math.hypot(dx,dy);
      if (distance < 85 && distance > 0) {
        const force=(1-distance/85)*speed*1.6;
        dot.vx += dx/distance*force; dot.vy += dy/distance*force;
      }
    }
    wake();
  }, {passive:true});
  function leave() { pointer = {x:-1000,y:-1000,time:0}; wake(); }
  document.documentElement.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);
  window.addEventListener('click', event => {
    if (reduced.matches || event.target.closest('a,button,input,textarea,select,label,[data-no-ripple]')) return;
    for (const dot of dots) {
      const dx=dot.x-event.clientX, dy=dot.y-event.clientY, distance=Math.hypot(dx,dy);
      if (distance < 160 && distance > 0) {
        const force=(1-distance/160)*12;
        dot.vx += dx/distance*force; dot.vy += dy/distance*force;
        dot.glow = Math.max(dot.glow, 1-distance/160);
      }
    }
    wake();
  });
  window.addEventListener('resize', build, {passive:true});
  document.addEventListener('visibilitychange', () => { if (document.hidden) { cancelAnimationFrame(frame); frame=0; } else { previous=0; wake(); } });
  reduced.addEventListener('change', build);
  build();
})();

// The document title follows tab visibility independently of route changes.
(() => {
  const portfolioTitle = 'Diego Cogliati - Portfolio';
  function updateTitle() {
    document.title = document.hidden ? '👀 Nooo! Come Back!' : portfolioTitle;
  }
  document.addEventListener('visibilitychange', updateTitle);
  window.addEventListener('pageshow', updateTitle);
  updateTitle();
})();

// Mount the self-contained badge on About, including client-side navigation.
(() => {
  let modulePromise, currentRoot = null, controller = null, pending = 0;
  async function syncBadge() {
    const root = document.querySelector('[data-about-badge]');
    if (root === currentRoot) return;
    const ticket = ++pending;
    controller?.dispose(); controller = null; currentRoot = root;
    if (!root) return;
    try {
      modulePromise ??= import('/badge/badge.js?v=20261204-16');
      const module = await modulePromise;
      if (ticket !== pending || !root.isConnected) return;
      const badge = await module.mountBadge(root);
      if (ticket !== pending || !root.isConnected) badge?.dispose();
      else controller = badge;
    } catch (error) {
      // A readable, branded card remains if WebGL or WASM is unavailable.
      console.warn('The interactive badge could not start.', error);
      root.dataset.badgeUnavailable = 'true';
      root.querySelector('.about-badge-hint').hidden = true;
    }
  }
  const observer = new MutationObserver(records => {
    const changed = records.some(record => [...record.addedNodes, ...record.removedNodes].some(node => node.nodeType === 1 && (node.matches('[data-about-badge]') || node.querySelector('[data-about-badge]'))));
    if (changed) syncBadge();
  });
  let leavingAbout=false;
  window.addEventListener('click', async event => {
    const link=event.target.closest('a[href="/"]');
    if(!link||!currentRoot||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();event.stopImmediatePropagation();if(leavingAbout)return;leavingAbout=true;
    try{
      if(controller?.retract)await controller.retract();
      else await currentRoot.animate([{transform:'translateY(0)'},{transform:'translateY(-115%)'}],{duration:720,easing:'cubic-bezier(.65,0,.35,1)',fill:'forwards'}).finished;
      if(window.router?.navigate)window.router.navigate('/');else location.assign('/');
    }finally{leavingAbout=false}
  },{capture:true});
  observer.observe(document.body, { childList:true, subtree:true });
  syncBadge();
})();
