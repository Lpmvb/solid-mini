// The installed DevTools responds to App.* but not Page.* RPCs from SDK 0.12.1.
// Use the SDK's public evaluate API; rendering checks still query real WXML.
export async function bounded(promise, label, milliseconds = 20000) {
  let timer;
  try {
    return await Promise.race([promise, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${label} timed out after ${milliseconds} ms`)), milliseconds);
    })]);
  } finally { clearTimeout(timer); }
}

export async function current(mini) {
  return bounded(mini.evaluate(() => {
    const page = getCurrentPages().slice(-1)[0];
    return page ? { route: page.route, data: page.data, ready: page.__renderReady } : null;
  }), 'AppService current page');
}

export async function navigate(mini, url) {
  await bounded(mini.evaluate(() => {
    for (const page of getCurrentPages()) page.__renderReady = false;
  }), 'Mark previous page before navigation');
  // Navigation replaces the evaluation context, so its Promise cannot carry
  // completion back. The public App.callWxMethod channel survives that change.
  await bounded(mini.callWxMethod('reLaunch', { url }), `AppService reLaunch ${url}`);
  for (let attempt = 0; attempt < 100; attempt++) {
    const page = await current(mini);
    if (page?.route === url.replace(/^\//, '').split('?')[0] && page.ready) return page;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Route did not become active: ${url}`);
}

export async function call(mini, method, ...args) {
  return bounded(mini.evaluate((method, args) => {
    const page = getCurrentPages().slice(-1)[0];
    if (!page || typeof page[method] !== 'function') throw new Error(`Page method missing: ${method}`);
    return page[method](...args);
  }, method, args), `AppService ${method}`, 60000);
}
