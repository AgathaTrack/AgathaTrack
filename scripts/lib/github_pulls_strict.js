'use strict';

function parseNextLink(header) {
  if (!header || typeof header !== 'string') return null;
  const part = header.split(',').map((s) => s.trim()).find((s) => s.endsWith('rel="next"'));
  if (!part) return null;
  const m = part.match(/<([^>]+)>/);
  return m ? m[1] : null;
}

/** Strict open-PR pagination for delivery close-out gates (fails closed). */
async function listOpenPullsStrict(send, repoPath, { pageCap = 50 } = {}) {
  const items = [];
  let target = `${repoPath}/pulls?state=open&per_page=100`;
  for (let page = 0; page < pageCap && target; page += 1) {
    const res = await send('GET', target);
    if (!res || res.status < 200 || res.status >= 300) {
      throw new Error(`listOpenPullsStrict: http-${res?.status}`);
    }
    if (!Array.isArray(res.data)) {
      throw new Error('listOpenPullsStrict: missing-pull-array');
    }
    items.push(...res.data);
    const next = parseNextLink(res.headers.get('link'));
    if (next && res.data.length === 100) {
      target = next;
    } else {
      target = null;
    }
    if (res.data.length < 100) {
      break;
    }
  }
  if (target) {
    throw new Error('listOpenPullsStrict: page-cap-exceeded');
  }
  return items;
}

module.exports = { listOpenPullsStrict };