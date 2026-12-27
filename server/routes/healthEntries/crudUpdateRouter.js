import { asyncHandler } from '../../lib/http/asyncHandler.js';
import { careItemWire, commandResponse, isItemClosed } from '../../lib/care/item/index.js';
import { getHealthEntryForUser } from '../../lib/health/healthEntryReadService.js';
import {
  parseFieldPatch,
  patchFieldsCommand,
  sendCareCommandError,
} from '../../lib/care/occurrence/index.js';
import { parseSettingsPatch } from '../../lib/health/entrySettingsPatch.js';
import { previewToWire } from '../../lib/care/occurrence/previewCommand.js';
import { updateEntrySettings, updateHealthEntry } from '../../lib/health/healthEntryWriteService.js';
import { extractUserId } from './shared.js';
import { handleCommand, sendManagementRequired } from './occurrenceHttpBridge.js';
import { userCanManageCareItems } from '../../lib/petAccess.js';

export function registerCrudUpdateRoutes(router, pool) {
  router.patch('/:id', asyncHandler((req, res) => handleCommand(pool, req, res, {
    manage: true,
    command: (ctx) => patchFieldsCommand(ctx, parseFieldPatch(req.body)),
    audit: (out) => ({
      action: 'health_entry.fields_updated',
      metadata: { fields: out.changedFields },
      activity: out.changedFields.length ? 'update' : null,
    }),
    respond: async (out) => ({ body: await commandResponse(pool, out, req) }),
  })));

  /** Runs `save` for someone who manages this open item, and answers with the item or the refusal. */
  const saveItem = (save) => asyncHandler(async (req, res) => {
    const userId = extractUserId(req);
    if (!userId) return res.status(401).json({ error: 'Unauthorized' });
    try {
      const existing = await getHealthEntryForUser(pool, userId, req.params.id);
      if (existing.error) {
        return res.status(existing.status).json({ error: existing.error });
      }
      if (!(await userCanManageCareItems(pool, existing.row.pet_id, userId))) {
        return sendManagementRequired(res);
      }
      if (isItemClosed(existing.row)) {
        return res.status(409).json({
          error: 'This care is closed',
          code: 'care_item_closed',
        });
      }
      const out = await save(userId, req);
      if (out.error) {
        return res.status(out.status).json({
          error: out.error,
          ...(out.code ? { code: out.code } : {}),
        });
      }
      if (out.preview) return res.json(previewToWire(out.preview));
      return res.json(await careItemWire(pool, out.entry, req, {
        openRows: out.openRows,
        asOf: out.asOf,
      }));
    } catch (err) {
      if (sendCareCommandError(res, err)) return undefined;
      throw err;
    }
  });

  router.patch('/:id/settings', saveItem((userId, req) => updateEntrySettings(
    pool,
    userId,
    req.params.id,
    parseSettingsPatch(req.body),
    req,
    { preview: req.query?.preview === 'true' },
  )));

  router.put('/:id', saveItem((userId, req) => updateHealthEntry(
    pool,
    userId,
    req.params.id,
    req.body,
    req,
  )));
}
