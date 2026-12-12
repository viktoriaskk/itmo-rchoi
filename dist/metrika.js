const counterId = 114508649;
const studyOrigin = 'https://na-uzhin-itmo.mouracjavonih6.chatgpt.site';
const studyCampaigns = new Set(['rchoi_recipe_test', 'rchoi_recipe_qa']);
let initialized = false;

export function trackMetrika(name) {
  if (!counterId || window.location.origin !== studyOrigin) return;
  const campaign = new URLSearchParams(window.location.search).get('utm_campaign');
  if (!studyCampaigns.has(campaign)) return;

  if (!initialized) initializeCounter();
  window.ym(counterId, 'reachGoal', name);
}

function initializeCounter() {
  if (!window.ym) {
    const queue = function () { queue.a.push(arguments); };
    queue.a = [];
    queue.l = Date.now();
    window.ym = queue;

    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.append(script);
  }

  window.ym(counterId, 'init', {
    clickmap: false,
    trackLinks: false,
    trackHash: false,
    accurateTrackBounce: false,
    webvisor: false,
    disableYtm: true,
  });
  initialized = true;
}
