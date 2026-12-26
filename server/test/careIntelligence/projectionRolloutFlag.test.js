import {
  isInboxProjectionDisabled,
  mayWriteInboxProjections,
} from '../../lib/careIntelligence/projectionRolloutFlag.js';

describe('projectionRolloutFlag (FR-03 class b)', () => {
  it('projects by default and stops only when CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION=true', () => {
    expect(isInboxProjectionDisabled({})).toBe(false);
    expect(mayWriteInboxProjections({})).toBe(true);
    expect(mayWriteInboxProjections({ CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION: 'true' })).toBe(false);
    expect(mayWriteInboxProjections({ CARE_INTELLIGENCE_DISABLE_INBOX_PROJECTION: '1' })).toBe(false);
  });
});