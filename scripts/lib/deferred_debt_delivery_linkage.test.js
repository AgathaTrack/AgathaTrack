'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  isDeferredDebtIssue,
  issueHasExplicitDeliveryPlan,
  acceptsDeliveryPrLinkage,
} = require('./deferred_debt_delivery_linkage');

test('isDeferredDebtIssue matches [DEBT] title prefix only', () => {
  assert.equal(isDeferredDebtIssue({ title: '[DEBT] Remove flag' }), true);
  assert.equal(isDeferredDebtIssue({ title: '[debt] x' }), true);
  assert.equal(isDeferredDebtIssue({ title: '[TASK] Care-first' }), false);
  assert.equal(isDeferredDebtIssue({ title: 'DEBT: cleanup' }), false);
});

test('acceptsDeliveryPrLinkage for deferred debt without delivery plan', () => {
  const issue = {
    title: '[DEBT] Care-first compact — remove rollout flag',
    body: '### Summary\n\nRemove provider once shipped.\n\nRefs #2973',
  };
  assert.equal(issueHasExplicitDeliveryPlan(issue.body), false);
  assert.equal(acceptsDeliveryPrLinkage(issue), false);
});

test('acceptsDeliveryPrLinkage when deferred debt later gains delivery plan', () => {
  const issue = {
    title: '[DEBT] Remove flag',
    body: '### Delivery plan\n\nMethod: PR\n',
  };
  assert.equal(acceptsDeliveryPrLinkage(issue), true);
});

test('non-debt issues always accept linkage', () => {
  assert.equal(acceptsDeliveryPrLinkage({ title: '[TASK] x', body: '' }), true);
});