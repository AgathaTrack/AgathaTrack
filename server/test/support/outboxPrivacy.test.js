import { createGithubSupportIssue } from '../../lib/support/outbox/githubApi.js';
import { resetSupportIssueFieldCatalogForTests } from '../../lib/support/outbox/issueFieldCatalog.js';

const realFetch = global.fetch;
const REPO_PATH = '/repos/AgathaTrack/AgathaTrackPrivate';

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function field(id, name, options) {
  return { id, name, options: options.map((option) => ({ name: option })) };
}

function githubFetch(repoResponse) {
  return jest.fn(async (url, init) => {
    const path = String(url).replace('https://api.github.com', '');
    if (path === REPO_PATH) return repoResponse;
    if (path.endsWith('/issue-types')) {
      return response(200, [{ name: 'Support Bug' }, { name: 'Support Question' }]);
    }
    if (path.endsWith('/issue-fields')) {
      return response(200, [
        field(1, 'Support Category', ['Suggestion', 'Account', 'Billing']),
        field(2, 'Environment', ['UAT', 'Prod']),
        field(3, 'Source', ['form']),
        field(4, 'Website or App', ['Website']),
      ]);
    }
    const sent = JSON.parse(init.body);
    return response(201, {
      number: 7,
      type: { name: sent.type },
      issue_field_values: sent.issue_field_values,
    });
  });
}

function createIssue() {
  return createGithubSupportIssue({
    title: '[AT-ZZZZZZZZ] bug: Crash',
    body: 'private text',
    classification: { type: 'Support Bug', fields: [{ name: 'Source', value: 'form' }] },
  });
}

function requests() {
  return global.fetch.mock.calls.map(
    ([url, init]) => `${init?.method || 'GET'} ${String(url).replace('https://api.github.com', '')}`,
  );
}

beforeEach(() => {
  resetSupportIssueFieldCatalogForTests();
  process.env.SUPPORT_GITHUB_REPO = 'AgathaTrack/AgathaTrackPrivate';
  process.env.SUPPORT_GITHUB_TOKEN = 'test-token';
});

afterEach(() => {
  global.fetch = realFetch;
  delete process.env.SUPPORT_GITHUB_REPO;
  delete process.env.SUPPORT_GITHUB_TOKEN;
});

describe('support issue creation checks repo privacy every time', () => {
  it.each([
    ['public', response(200, { private: false }), 'repo is not private'],
    ['unreadable', response(500, {}), 'repo metadata HTTP 500'],
  ])('sends nothing and blocks when the repo is %s', async (_label, repoResponse, message) => {
    global.fetch = githubFetch(repoResponse);

    expect(await createIssue()).toEqual({ ok: false, retryable: false, blocked: true, message });
    expect(requests().some((request) => request.startsWith('POST'))).toBe(false);
  });

  it('checks immediately before each create', async () => {
    global.fetch = githubFetch(response(200, { private: true }));

    expect(await createIssue()).toEqual({ ok: true, number: 7 });
    expect(await createIssue()).toEqual({ ok: true, number: 7 });
    expect(requests().slice(-4)).toEqual([
      `GET ${REPO_PATH}`,
      `POST ${REPO_PATH}/issues`,
      `GET ${REPO_PATH}`,
      `POST ${REPO_PATH}/issues`,
    ]);
  });
});
