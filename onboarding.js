const welcomeKey = 'one-shot.welcome.v1';

// Do not interrupt deep links, category navigation or authentication returns.
export function shouldShowWelcome(storage, href) {
  try {
    const url = new URL(href);
    if (url.hash || ['shot', 'category', 'signin'].some(key => url.searchParams.has(key))) return false;
    return storage.getItem(welcomeKey) !== 'seen';
  } catch { return false; }
}

export function rememberWelcome(storage) {
  try { storage.setItem(welcomeKey, 'seen'); return true; }
  catch { return false; }
}
