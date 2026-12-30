// Keep a real watch-page link for no script, modified clicks and older browsers.
const opener = document.querySelector('.film-open');
const dialog = document.querySelector('.film-dialog');
if (opener && dialog?.showModal) {
  const video = dialog.querySelector('video');
  const status = dialog.querySelector('[role="status"]');
  video.addEventListener('playing', () => { status.textContent = ''; });
  video.addEventListener('pause', () => { status.textContent = ''; });
  video.addEventListener('error', () => {
    if (dialog.open) status.textContent = '视频暂时无法播放，可以直接打开 MP4 或看图文。';
  });
  const release = () => {
    status.textContent = '';
    video.pause();
    video.removeAttribute('src');
    video.querySelector('track')?.remove();
    video.load();
  };
  opener.addEventListener('click', event => {
    if (event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    dialog.showModal();
    event.preventDefault();
    const track = document.createElement('track');
    track.kind = 'captions';
    track.label = '中文';
    track.srclang = 'zh';
    track.src = new URL('zh.vtt',opener.href);
    video.append(track);
    video.poster = opener.querySelector('img').src;
    status.textContent = '正在载入短片…';
    video.src = new URL('tour.mp4',opener.href);
    video.play().catch(error => {
      if (dialog.open && error.name === 'NotAllowedError') status.textContent = '请按播放器里的播放键。';
    });
  });
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open) release();
  });
  window.addEventListener('pagehide', () => {
    if (dialog.open) { dialog.close(); video.pause(); }
  });
}

const movie = document.querySelector('#film-player video');
if (movie) {
  for (const link of document.querySelectorAll('[data-chapter]')) {
    link.addEventListener('click', event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      // The media element remembers a pending seek before metadata has arrived.
      movie.currentTime = Number(link.dataset.chapter);
      movie.play().catch(() => {});
      movie.scrollIntoView({block:'center'});
      movie.focus({preventScroll:true});
    });
  }
}
