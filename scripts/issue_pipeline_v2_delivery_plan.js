'use strict';

const METHODS = ['PR', 'light-plan', 'execute-plan'];

/** Ready/DoR message when delivery is still labelled execute-plan (PIPE-V2-D-CLOSE-005 phase 1). */
const EXECUTE_PLAN_METHOD_OWNER_ONLY_MESSAGE =
  '`Method: execute-plan` is owner-run (`/execute-plan` on a control issue) until PIPE-V2-D-CLOSE-005 **phase 2** lands. ' +
  'Remove `Method: execute-plan` from this issue\'s delivery plan, or wait for phase 2.';

function buildMethodOwnerOnlyComment() {
  return `<!-- v2:method-owner-only -->\n${EXECUTE_PLAN_METHOD_OWNER_ONLY_MESSAGE}`;
}

/** `Method:` line of the Delivery plan section; a task with none is delivered by plain PR. */
function deliveryMethod(body) {
  const lines = String(body || '').split(/\r?\n/);
  const start = lines.findIndex((line) => /^#{1,4}\s*Delivery plan\s*$/i.test(line));
  if (start < 0) {
    return 'PR';
  }
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,4}\s/.test(line));
  const section = end < 0 ? rest : rest.slice(0, end);
  const field =
    /^\s*(?:[-*+]\s+|\d+[.)]\s+|>\s*)?\|?\s*[*_]*(?:method|mechanism)[*_]*\s*[:|][*_\s`|]*(light-plan|execute-plan|PR)(?![\w-])/i;
  for (const line of section) {
    const match = field.exec(line);
    if (match) {
      return METHODS.find((method) => method.toLowerCase() === match[1].toLowerCase());
    }
  }
  return 'PR';
}

module.exports = {
  METHODS,
  deliveryMethod,
  EXECUTE_PLAN_METHOD_OWNER_ONLY_MESSAGE,
  buildMethodOwnerOnlyComment,
};