const LAYOUT_KEY = 'nomads-ranking-layout-v1';

export function initRankingPresentation(root, storage) {
  const festival = root.querySelector('#spring-festival');
  if (festival) {
    const openFestival = () => {
      if (location.hash === '#spring-festival') festival.open = true;
    };
    openFestival();
    window.addEventListener('hashchange', openFestival);
  }
  const presentation = document.documentElement.dataset;
  const buttons = [...root.querySelectorAll('[data-ranking-layout]')];
  function select(layout, remember = false) {
    presentation.rankingLayout = layout === 'list' ? 'list' : 'cards';
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.rankingLayout === presentation.rankingLayout));
    if (remember) {
      try { storage.setItem(LAYOUT_KEY, presentation.rankingLayout); } catch {}
    }
  }
  // On a phone the expanded introduction already has a budget shortcut.
  // Keep currency and layout next to the title instead of adding a full row.
  const toolbar=root.querySelector('.rank-results-toolbar');
  const options=root.querySelector('.rank-display-options');
  const heading=root.querySelector('.rank-heading');
  if (options && heading && toolbar && presentation.rankingIntro!=='compact' && root.querySelector('[data-hero]')?.dataset.compact==='false') {
    const phone=matchMedia('(max-width: 600px)');
    const place=()=> (phone.matches ? heading : toolbar).append(options);
    place();
    phone.addEventListener('change',place);
  }
  select(presentation.rankingLayout);
  for (const button of buttons) button.addEventListener('click', () => select(button.dataset.rankingLayout, true));
}
