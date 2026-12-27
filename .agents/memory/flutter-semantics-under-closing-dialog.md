---
name: Accessibility nodes go stale under a closing dialog
description: Content resized while a dialog is still closing on top of it can lose its buttons for screen readers and Playwright.
---

**Symptom:** a button is on screen but missing from the semantics tree, usually right after a date picker or
confirmation closed and the sheet below grew.

**Cause (Flutter 3.44):** a closing dialog still hides the route below from semantics. Flutter drops geometry updates
for hidden nodes, so the lower node keeps its old height and children outside it are clipped away.

**Fix:** change the layout after the dialog has left the screen: `showCalendarDatePicker(awaitClosed: true)`, or
await the dialog route's `completed` future. Do not remove clips; positions stay wrong.

**Test:** `tester.ensureSemantics()` with `find.semantics.byLabel(...)`. A key finder still passes.
