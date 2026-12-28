// Refraction for the fixed header panes. CSS owns the live centre and every control.
(() => {
  const root = document.documentElement;
  const panes = [...document.querySelectorAll('.glass-header .nav-lens canvas')];
  const content = [...document.querySelectorAll('.profile, #academic-content, .mountain-footer')];
  const opaque = matchMedia('(prefers-reduced-transparency:reduce), (prefers-contrast:more), (forced-colors:active)');
  if (!panes.length || !window.ResizeObserver ||
      !(CSS.supports('backdrop-filter','blur(9px)') || CSS.supports('-webkit-backdrop-filter','blur(9px)'))) return;

  const band = 9, depth = 18, index = 1.47;
  const span = 160, bleed = 12, tileLimit = 5;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const smooth = t => t*t*(3-2*t);
  const tiles = new Map();
  const scene = document.createElement('canvas');
  const blurred = document.createElement('canvas');
  const ink = scene.getContext('2d', {alpha:false, willReadFrequently:true});
  const soft = blurred.getContext('2d', {willReadFrequently:true});
  if (!ink || !soft) return;

  // The source is a short strip in document coordinates, shared by the visible panes.
  // Only visit subtrees that cross it. No viewport capture or full-page bitmap.
  function sceneForNavigation(left, top, width, height) {
    if (scene.width !== width || scene.height !== height) {
      scene.width = blurred.width = width;
      scene.height = blurred.height = height;
    }
    ink.fillStyle = getComputedStyle(root).getPropertyValue('--page').trim();
    ink.fillRect(0, 0, width, height);
    const photos = [];
    const range = document.createRange();
    const intersects = b => b.right > left && b.left < left+width && b.bottom > top && b.top < top+height;

    function drawText(node) {
      const text = node.data;
      if (!text.trim()) return;
      range.selectNodeContents(node);
      const rows = range.getClientRects();
      if (![...rows].some(intersects)) return;
      const style = getComputedStyle(node.parentElement);
      const size = parseFloat(style.fontSize);
      ink.font = style.fontStyle+' '+style.fontWeight+' '+style.fontSize+' '+style.fontFamily;
      ink.fillStyle = style.color;
      if ('letterSpacing' in ink) ink.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
      function draw(value, box) {
        if (box.width && intersects(box)) {
          ink.fillText(value, box.left-left, box.top-top+box.height/2+size*.325, box.width+.25);
        }
      }
      if (rows.length === 1) return draw(text.replace(/\s+/g, ' '), rows[0]);
      // Browser ranges retain real line breaks, including mixed English and Chinese.
      for (const word of text.matchAll(/[a-zA-Z0-9’'.-]+|[^\s]/gu)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index+word[0].length);
        draw(word[0], range.getBoundingClientRect());
      }
    }

    function drawImage(el, box, style) {
      const img = el instanceof HTMLImageElement;
      if (img && (!el.complete || !el.naturalWidth || !el.currentSrc ||
          new URL(el.currentSrc).origin !== location.origin)) return;
      const w = img ? el.naturalWidth : el.width, h = img ? el.naturalHeight : el.height;
      if (!w || !h) return;
      const x = box.left-left, y = box.top-top;
      let dw = box.width, dh = box.height;
      const figure = el.closest('.zoom-figure');
      const radius = parseFloat(figure ? getComputedStyle(figure).borderRadius : style.borderRadius) || 0;
      ink.save();
      ink.beginPath();
      if (radius && ink.roundRect) ink.roundRect(x,y,dw,dh,radius);
      else ink.rect(x,y,dw,dh);
      ink.clip();
      if (figure) {
        ink.fillStyle = getComputedStyle(figure).backgroundColor;
        ink.fillRect(x,y,dw,dh);
      }
      if (style.objectFit === 'cover' || style.objectFit === 'contain') {
        const scale = (style.objectFit === 'cover' ? Math.max : Math.min)(dw/w, dh/h);
        dw = w*scale;
        dh = h*scale;
      }
      const [fx, fy] = style.objectPosition.split(' ').map(value => value.endsWith('%') ? parseFloat(value)/100 : .5);
      ink.drawImage(el, x+(box.width-dw)*fx, y+(box.height-dh)*fy, dw, dh);
      ink.restore();
      if (Math.min(box.width, box.height) >= 40) photos.push({x,y,right:x+box.width,bottom:y+box.height});
    }

    function visit(el) {
      if (el.hidden || el.matches('script,style,template,dialog,svg')) return;
      const box = el.getBoundingClientRect();
      if (box.width && box.height) {
        if (!intersects(box)) return;
      } else if (getComputedStyle(el).display !== 'contents') return;
      const style = getComputedStyle(el);
      if (style.visibility !== 'visible' || style.opacity === '0') return;
      if (el.matches('img,canvas.dock-lens')) return drawImage(el,box,style);
      for (const child of el.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) drawText(child);
        else if (child.nodeType === Node.ELEMENT_NODE) visit(child);
      }
    }
    content.forEach(visit);

    function blur(radius) {
      soft.clearRect(0,0,width,height);
      if ('filter' in soft) {
        soft.filter = 'blur('+radius+'px)';
        soft.drawImage(scene,0,0);
      } else {
        // Older WebKit has no Canvas filter. Downsample just this strip instead.
        const w = Math.ceil(width/(radius*2)), h = Math.ceil(height/(radius*2));
        soft.imageSmoothingQuality = 'high';
        soft.drawImage(scene,0,0,w,h);
        soft.drawImage(blurred,0,0,w,h,0,0,width,height);
      }
      return soft.getImageData(0,0,width,height).data;
    }
    const haze = blur(3.25);
    return {width, photos, haze, fine:photos.length ? blur(1.1) : haze};
  }

  // Cache only the shoulder rays. Geometry and highlights do not depend on scrollY.
  function rimPaths(canvas, rect, left, top, scale, night) {
    const {width, height} = rect;
    // A capsule has a line as its inner core. The 14px corners of the
    // square mark leave a rectangle, so clamp along both axes.
    const corner = parseFloat(getComputedStyle(canvas.parentElement).borderTopLeftRadius);
    const radius = Math.min(corner, width/2, height/2);
    const W = canvas.width = Math.round(width*scale);
    const H = canvas.height = Math.round(height*scale);
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(W,H);
    const rays = new Float32Array(2*(W+H)*Math.ceil(band*scale)*7);
    let end = 0;
    for (let j=0; j<H; j++) {
      const y = (j+.5)*height/H, dy = y-clamp(y,radius,height-radius);
      for (let i=0; i<W; i++) {
        const x = (i+.5)*width/W, dx = x-clamp(x,radius,width-radius);
        const r = Math.hypot(dx,dy), d = radius-r;
        if (d<0 || d>=band) continue;
        const nx = dx/r, ny = dy/r, u = d/band;
        const slope = (1-u)**1.20;
        const angle = Math.asin(slope)-Math.asin(slope/index);
        const travel = depth*(.64+.36*Math.sqrt(1-slope*slope))*Math.tan(angle);
        const bx = nx+.43*(2*x/width-1)*(1-Math.abs(nx))*slope;
        const shift = travel/Math.hypot(bx,ny);
        const light = Math.max(0,-.59*nx-.807*ny)**4;
        const grazing = Math.max(0,.86*nx+.51*ny)**6;
        const cap = 1-.67*Math.abs(nx);
        const facing = Math.max(0,-.58*nx-.81*ny);
        rays[end++] = (j*W+i)*4;
        rays[end++] = rect.left-left+x-bx*shift-.5;
        rays[end++] = rect.top-top+y-ny*shift-.5;
        rays[end++] = (night ? .42 : .52)+(.205+.09*slope)*(1-u);
        rays[end++] = .96*(1-smooth(u))*(1-.32*Math.max(0,ny));
        rays[end++] = (night ? .38 : .62)*cap*(light*(1-.78*x/width)+.27*grazing)*Math.exp(-d*1.75);
        rays[end++] = (night ? .013 : .038)*Math.exp(-(((d-1.6)/1.18)**2))*(.16+.84*facing);
      }
    }
    return {ctx, image, rays:rays.subarray(0,end)};
  }

  function paintLens({width, fine, haze, photos}, offset, {edges,tint}) {
    const stride = width*4, channels = [0,0,0];
    for (const {ctx, image, rays} of edges) {
      const out = image.data;
      for (let k=0; k<rays.length; k+=7) {
        const pos = rays[k], x = rays[k+1], y = rays[k+2]+offset;
        const a = x|0, b = y|0, l = x-a, t = y-b, base = b*stride+a*4;
        const w0 = (1-l)*(1-t), w1 = l*(1-t), w2 = (1-l)*t, w3 = l*t;
        let photo = 0;
        for (const box of photos) {
          const inside = Math.min(x-box.x,box.right-x,y-box.y,box.bottom-y);
          photo = Math.max(photo, smooth(clamp((inside+4)/7,0,1)));
        }
        // Sharpen only imagery. Keep displaced body text diffuse even at the rim.
        for (let ch=0; ch<3; ch++) {
          const p = base+ch, q = p+stride;
          const h = haze[p]*w0+haze[p+4]*w1+haze[q]*w2+haze[q+4]*w3;
          if (photo) {
            const f = fine[p]*w0+fine[p+4]*w1+fine[q]*w2+fine[q+4]*w3;
            channels[ch] = h+(.04+.8*photo)*(f-h);
          } else channels[ch] = h;
        }
        const luma = .213*channels[0]+.715*channels[1]+.072*channels[2];
        const transmission = rays[k+3]-(1-photo)*.115;
        const specular = rays[k+5], brightness = (1-rays[k+6])*(1-specular);
        for (let ch=0; ch<3; ch++) {
          const c = clamp(luma+(channels[ch]-luma)*1.42,0,255);
          out[pos+ch] = (c*transmission+tint[ch]*(1-transmission))*brightness+255*specular;
        }
        out[pos+3] = 255*rays[k+4]*(.72+.28*photo);
      }
      ctx.putImageData(image,0,0);
    }
  }

  function geometry(scale) {
    // The monogram is hidden on phones. Keep the other lenses active.
    const visible = panes.filter(canvas => canvas.parentElement.offsetWidth);
    if (!visible.length) return null;
    const rects = visible.map(canvas => canvas.parentElement.getBoundingClientRect());
    const left = Math.floor(Math.min(...rects.map(r => r.left)))-bleed;
    const top = Math.min(...rects.map(r => r.top));
    const width = Math.ceil(Math.max(...rects.map(r => r.right))-left)+bleed;
    const height = Math.ceil(Math.max(...rects.map(r => r.bottom))-top)+span+2*bleed;
    const night = root.dataset.theme === 'dark';
    const edges = visible.map((canvas,i) => rimPaths(canvas,rects[i],left,top,scale,night));
    return {edges, left, top, width, height, scale, tint:night ? [18,21,28] : [255,255,255]};
  }

  let layout, frame = 0, failed = false;
  let slowFrames = 0, resume = 0;
  function clear() {
    tiles.clear();
    layout = null;
    for (const canvas of panes) canvas.width = 0;
  }
  function render() {
    frame = 0;
    if (opaque.matches) return;
    const before = performance.now();
    try {
      // Some display changes expose a new DPR before firing resize or media events.
      const scale = clamp(devicePixelRatio,1,2);
      if (!layout || layout.scale !== scale) layout = geometry(scale);
      if (!layout) return;
      const {left,top,width,height} = layout;
      const y = scrollY+top;
      // Overlap includes the entire lens and a blur gutter, even across tile seams.
      const start = Math.floor(y/span)*span-bleed;
      let tile = tiles.get(start);
      if (!tile) {
        tile = sceneForNavigation(left,start-scrollY,width,height);
        if (tiles.size >= tileLimit) tiles.delete(tiles.keys().next().value);
        tiles.set(start,tile);
      }
      paintLens(tile,y-start,layout);
      // On a slow device favour the native blur until the user stops scrolling.
      slowFrames = performance.now()-before > 14 ? slowFrames+1 : 0;
      if (slowFrames >= 3) {
        slowFrames = 0;
        for (const {ctx} of layout.edges) ctx.clearRect(0,0,ctx.canvas.width,ctx.canvas.height);
        deferUntilStill();
      }
    } catch {
      // Keep the native CSS glass on unsupported or unreadable canvas surfaces.
      failed = true;
      clear();
    }
  }
  function deferUntilStill() {
    clearTimeout(resume);
    resume = setTimeout(() => {
      resume = 0;
      scheduleOptics();
    }, 130);
  }
  function scheduleOptics() {
    if (frame || failed || document.hidden || opaque.matches) return;
    if (resume) return deferUntilStill();
    frame = requestAnimationFrame(render);
  }
  function refreshContent() {
    if (opaque.matches) return;
    tiles.clear();
    scheduleOptics();
  }
  function resize() {
    if (opaque.matches) return clear();
    layout = null;
    refreshContent();
  }
  function watchScale() {
    matchMedia('(resolution: '+devicePixelRatio+'dppx)').addEventListener('change', () => {
      watchScale();
      resize();
    }, {once:true});
  }
  watchScale();
  const size = new ResizeObserver(resize);
  for (const canvas of panes) size.observe(canvas.parentElement);
  const contentSize = new ResizeObserver(refreshContent);
  const changes = new MutationObserver(refreshContent);
  const portrait = document.querySelector('.portrait-frame > img');
  if (portrait) changes.observe(portrait, {attributes:true, attributeFilter:['style']});
  for (const section of content) {
    contentSize.observe(section);
    changes.observe(section, {subtree:true, childList:true, characterData:true, attributes:true,
      attributeFilter:['hidden','class','src','srcset','open']});
    section.addEventListener('load', refreshContent, true);
    section.addEventListener('error', refreshContent, true);
    section.addEventListener('animationend', event => {
      if (event.animationName === 'hero-arrive') refreshContent();
    });
  }
  new MutationObserver(resize).observe(root, {attributes:true, attributeFilter:['data-theme','lang','data-xmas']});
  document.fonts?.addEventListener('loadingdone', refreshContent);
  document.addEventListener('visibilitychange', scheduleOptics);
  opaque.addEventListener('change', resize);
  addEventListener('resize', resize);
  addEventListener('pageshow', resize);
  addEventListener('focus', scheduleOptics);
  addEventListener('scroll', scheduleOptics, {passive:true});
  scheduleOptics();
})();
