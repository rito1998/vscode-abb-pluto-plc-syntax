'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');

const grammar = JSON.parse(readFileSync('syntaxes/sps.tmLanguage.json', 'utf8'));
const packageJson = JSON.parse(readFileSync('package.json', 'utf8'));

test('highlights identifiers used as function calls', () => {
  const rule = grammar.repository.functions.patterns.find(({ name }) => name === 'support.function.sps');
  const expression = new RegExp(rule.match.replace('(?i:', '(?:'), 'iu');
  assert.ok(expression.test('TC1SIM('));
  assert.ok(expression.test('ton ('));
  assert.ok(expression.test('R(Q0.0)'));
  assert.equal(expression.test('ordinaryVariable'), false);
});

test('assigns a visible default color to function calls', () => {
  const defaults = packageJson.contributes.configurationDefaults['[sps]'];
  const rules = defaults['editor.tokenColorCustomizations'].textMateRules;
  assert.ok(rules.some(({ scope, settings }) =>
    scope === 'support.function.sps' && settings.foreground && settings.fontStyle === 'bold'));
});
