import { buildGithubIssueBody } from '../../lib/support/outbox/issueContent.js';

function body(overrides) {
  return buildGithubIssueBody({
    reference: 'AT-ZZZZZZZZ',
    category: 'account',
    description: 'plain text',
    context: {},
    ...overrides,
  });
}

describe('customer text cannot leave its code block', () => {
  it('uses a three-backtick fence for ordinary text', () => {
    expect(body({})).toContain('\n```\n**Category:** account\n\nplain text\n```\n');
  });

  it('uses a fence longer than any backtick run in the description', () => {
    const description = 'a\n`````\n@someone\n`````';
    expect(body({ description })).toContain(
      `\n\`\`\`\`\`\`\n**Category:** account\n\n${description}\n\`\`\`\`\`\`\n`,
    );
  });

  it('fences client-supplied context values too', () => {
    expect(body({ context: { route_name: '/x\n```\n@someone' } })).toContain(
      '\n````\n- route_name: /x\n```\n@someone\n````\n',
    );
  });
});
