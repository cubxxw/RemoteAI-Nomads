// One honest fallback for every failed image: SSR placeholders cover cities
// without a photo, this covers runtime load errors on server-rendered and
// dynamic surfaces alike (ranking rows, command palette, compare picker).
// A failed real city photo is never swapped for another city's photo; the
// fallback keeps the city name and states the gap. Guard flags make the
// fallback single-shot so a fallback can never loop back into loading.
export function photoFallbackLabel(img) {
  return String(img?.getAttribute?.('data-photo-label') || img?.alt || '').replace(/(城市风景|城市实景|城市照片)$/, '').trim();
}

export function photoFallbackNode(img, doc) {
  const label = photoFallbackLabel(img);
  const scene = img?.getAttribute?.('data-editorial-scene') === '1';
  const node = doc.createElement('div');
  node.setAttribute('class', 'photo-placeholder');
  node.setAttribute('role', 'img');
  node.setAttribute('aria-label', label ? `${label}（${scene ? '场景图片' : '城市图像'}待补）` : '图片暂不可用');
  node.setAttribute('data-photo-fallback', '1');
  const name = doc.createElement('span');
  name.textContent = label || '图片';
  const note = doc.createElement('small');
  note.textContent = scene ? '场景图片待补' : label ? '城市图像待补' : '图片暂不可用';
  node.append(name, note);
  return node;
}

export function installPhotoFallback(doc) {
  const replaceFailed = img => {
    if (img?.tagName !== 'IMG' || img.dataset?.fallbackApplied === 'true') return;
    // Only retry full-size city files. The thumbnail cannot match this pattern.
    const src = img.getAttribute('src') || '';
    if (img.closest?.('.rank-photo') && /^\/(?:nomads\/)?images\/city-[a-z0-9-]+\.webp$/.test(src)) {
      img.setAttribute('src',src.replace(/\.webp$/,'.thumb.webp'));
      return;
    }
    if (img.dataset) img.dataset.fallbackApplied = 'true';
    // Keep the failed element out of the loading loop before replacing it.
    img.removeAttribute('srcset');
    img.removeAttribute('src');
    img.replaceWith(photoFallbackNode(img, doc));
  };
  doc.addEventListener('error', event => replaceFailed(event.target), true);
  // A module can load after an eager image has already failed. Pending lazy
  // images remain untouched; a selected URL and a completed zero-width image
  // identify a real failure rather than an image that has not loaded yet.
  for (const img of Array.from(doc.images || [])) {
    if ((img.currentSrc || img.getAttribute('src') || img.getAttribute('srcset')) && img.complete && img.naturalWidth === 0) replaceFailed(img);
  }
}

// Native lazy loading may start several screens of photos during the first
// layout and again when a sort animates the rows. Keep those URLs inert until
// the card settles near the viewport. No-script readers get a normal lazy img.
export function observeRankPhotos(list) {
  const pending = new Map();
  const activate = link => {
    pending.delete(link);
    const source = link.querySelector('template[data-rank-image]');
    if (!source || !list.contains(link)) return;
    const image = source.content.firstElementChild;
    image.fetchPriority = 'low';
    link.replaceChildren(image);
  };
  const observer = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      clearTimeout(pending.get(target));
      pending.delete(target);
      if (!isIntersecting) continue;
      pending.set(target, setTimeout(() => {
        observer.unobserve(target);
        activate(target);
      }, 180));
    }
  }, {rootMargin: '64px 0px'});

  return () => {
    if (observer) observer.disconnect();
    for (const timer of pending.values()) clearTimeout(timer);
    pending.clear();
    for (const source of list.querySelectorAll('template[data-rank-image]')) {
      const link = source.parentElement;
      if (observer) observer.observe(link);
      else activate(link);
    }
  };
}
