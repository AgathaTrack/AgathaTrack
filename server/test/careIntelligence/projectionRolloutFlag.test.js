import {
  isProjectionV2Enabled,
  mayWriteInboxProjections,
} from '../../lib/careIntelligence/projectionRolloutFlag.js';

describe('projectionRolloutFlag (FR-03 class b)', () => {
  it('is off unless CARE_INTELLIGENCE_PROJECTION_V2=true', () => {
    expect(isProjectionV2Enabled({})).toBe(false);
    expect(mayWriteInboxProjections({})).toBe(false);
    expect(isProjectionV2Enabled({ CARE_INTELLIGENCE_PROJECTION_V2: 'true' })).toBe(true);
    expect(mayWriteInboxProjections({ CARE_INTELLIGENCE_PROJECTION_V2: 'true' })).toBe(true);
  });
});