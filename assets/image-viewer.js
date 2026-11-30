(() => {
  const images = [...document.images];
  if (!images.length) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'image-viewer';
  dialog.setAttribute('aria-labelledby', 'viewer-caption');
  dialog.innerHTML = `<header><p id="viewer-caption" class="viewer-caption"></p>
    <button type="button" data-out aria-label="缩小">−</button>
    <button type="button" data-in aria-label="放大">＋</button>
    <button type="button" data-close autofocus>关闭</button></header>
    <div class="viewer-stage"><img alt="" draggable="false"></div>`;
  const stage = dialog.querySelector('.viewer-stage');
  const full = stage.querySelector('img');
  const caption = dialog.querySelector('.viewer-caption');
  const smaller = dialog.querySelector('[data-out]');
  const larger = dialog.querySelector('[data-in]');
  const pointers = new Map();
  let opener, scale = 1, x = 0, y = 0;
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

  function draw() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const fit = Math.min(w / (full.naturalWidth || w), h / (full.naturalHeight || h));
    const boundX = Math.max(0, (full.naturalWidth * fit * scale - w) / 2);
    const boundY = Math.max(0, (full.naturalHeight * fit * scale - h) / 2);
    x = clamp(x, -boundX, boundX);
    y = clamp(y, -boundY, boundY);
    full.style.transform = `translate(${x}px,${y}px) scale(${scale})`;
    stage.toggleAttribute('data-zoomed', scale > 1);
    smaller.disabled = scale <= 1;
    larger.disabled = scale >= 6;
  }
  function zoom(value, point = {x: 0, y: 0}, previous = point) {
    const next = clamp(value, 1, 6);
    x = point.x - (previous.x - x) * next / scale;
    y = point.y - (previous.y - y) * next / scale;
    scale = next;
    draw();
  }
  function imageUrl(img) {
    const link = img.closest('a[href]');
    if (link && /\.(webp|jpe?g|png|avif|gif|svg)$/i.test(new URL(link.href).pathname)) return link.href;
    const sets = [img, ...(img.closest('picture')?.querySelectorAll('source[srcset]') || [])];
    const candidates = sets.flatMap(el => (el.getAttribute('srcset') || '').split(',')
      .map(pair => pair.trim().split(/\s+/)).filter(pair => pair.length === 2));
    candidates.sort((a, b) => parseFloat(b[1]) - parseFloat(a[1]));
    return candidates[0]?.[0] || img.currentSrc || img.src;
  }
  function open(img) {
    opener = img.closest('a[href]') || img;
    scale = 1; x = 0; y = 0;
    caption.textContent = img.alt || '图片预览';
    full.alt = img.alt;
    full.src = imageUrl(img);
    document.body.append(dialog);
    dialog.showModal();
    draw();
  }
  images.forEach(img => {
    img.dataset.enlarge = '';
    const trigger = img.closest('a[href]') || img;
    trigger.setAttribute('aria-haspopup', 'dialog');
    if (trigger === img) {
      img.tabIndex = 0;
      img.setAttribute('role', 'button');
      img.setAttribute('aria-label', '放大查看' + (img.alt || '图片'));
    }
  });
  document.addEventListener('click', event => {
    if (dialog.open || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    let img = target.closest('img[data-enlarge]') || target.closest('a[href]')?.querySelector('img[data-enlarge]');
    const compare = target.closest('.compare');
    if (compare && event.detail > 0) {
      if (compare.dataset.dragged === 'true' || target.closest('.knob, .bar')) return;
      const rect = compare.getBoundingClientRect();
      const split = parseFloat(getComputedStyle(compare).getPropertyValue('--x')) || 0;
      img = compare.querySelector((event.clientX - rect.left) / rect.width * 100 < split ? '.top' : '.bot');
    }
    const stack = img?.closest('.frames');
    if (stack && getComputedStyle(img).position === 'absolute') {
      img = [...stack.querySelectorAll('img')].reverse().find(el => +getComputedStyle(el).opacity >= .5) || img;
    }
    if (img) { event.preventDefault(); open(img); }
  });
  document.addEventListener('keydown', event => {
    const img = event.target.closest('img[data-enlarge][role="button"]');
    if (!dialog.open && img && (event.key === 'Enter' || event.key === ' ')) {
      event.preventDefault(); open(img);
    }
  });
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('close', () => {
    pointers.clear();
    full.removeAttribute('src');
    dialog.remove();
    opener?.focus({preventScroll: true});
  });
  full.onload = draw;
  full.onerror = () => {
    if (!dialog.open) return;
    const img = opener?.matches('img') ? opener : opener?.querySelector('img');
    if (img?.currentSrc && full.src !== img.currentSrc) full.src = img.currentSrc;
  };
  window.addEventListener('resize', () => { if (dialog.open) draw(); });
  larger.onclick = () => zoom(scale * 1.6);
  smaller.onclick = () => zoom(scale / 1.6);
  function point(event) {
    const rect = stage.getBoundingClientRect();
    return {x: event.clientX - rect.left - rect.width / 2, y: event.clientY - rect.top - rect.height / 2};
  }
  stage.addEventListener('wheel', event => {
    event.preventDefault();
    zoom(scale * Math.exp(-Math.sign(event.deltaY) * .17), point(event));
  }, {passive: false});
  stage.addEventListener('dblclick', event => zoom(scale > 1 ? 1 : 2.5, point(event)));
  stage.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, point(event));
  });
  function gesture() {
    const [a,b] = [...pointers.values()];
    if (!b) return {center: a, distance: 1};
    return {center: {x: (a.x+b.x)/2, y: (a.y+b.y)/2}, distance: Math.hypot(b.x-a.x,b.y-a.y)};
  }
  stage.addEventListener('pointermove', event => {
    if (!pointers.has(event.pointerId)) return;
    const before = gesture();
    pointers.set(event.pointerId, point(event));
    const after = gesture();
    zoom(scale * after.distance / Math.max(1,before.distance), after.center, before.center);
  });
  stage.addEventListener('lostpointercapture', event => pointers.delete(event.pointerId));
  stage.addEventListener('pointercancel', event => pointers.delete(event.pointerId));
})();
