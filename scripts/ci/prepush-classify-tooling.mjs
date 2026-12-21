#!/usr/bin/env node
import { classifyChangedPaths } from './prepush-routing.mjs';

const changed = (process.env.PREPUSH_CHANGED_PATHS ?? '')
  .split('\n')
  .map((l) => l.trim())
  .filter(Boolean);
const ctx = classifyChangedPaths(changed);
process.exit(ctx.toolingWorkflowOnly ? 0 : 1);