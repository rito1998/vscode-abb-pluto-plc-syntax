'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { analyze, hoverAt } = require('../src/analysis');

test('finds symbolic names and comments case-insensitively, including repeated declarations', () => {
  const text = [
    '! I10.0=Sensor ; Front door',
    '! Q11.2=SENSOR ; Other unit',
    'sensor=I10.0',
    '; sensor',
    '#Include <sensor.fps>',
    'Name="sensor"'
  ].join('\r\n');
  const result = analyze(text);
  const hover = hoverAt(result, 2, 2);
  assert.equal(hover.word, 'sensor');
  assert.deepEqual(hover.definitions.map(({ address, comment }) => [address, comment]), [
    ['I10.0', 'Front door'], ['Q11.2', 'Other unit']
  ]);
  assert.deepEqual(hover.definitions.map(({ line, character, length }) => [line, character, length]), [
    [0, 8, 6], [1, 8, 6]
  ]);
  assert.deepEqual([hover.start, hover.end], [0, 6]);
  assert.equal(hoverAt(result, 3, 3), undefined);
  assert.equal(hoverAt(result, 4, 12), undefined);
  assert.equal(hoverAt(result, 5, 8), undefined);
  assert.equal(hoverAt(result, 2, 6), undefined);
});

test('provides a hover only for the documented system memory bit', () => {
  const result = analyze('SM10.12=SM3.11 ; SM10.12\n"SM10.12"');
  assert.match(hoverAt(result, 0, 3).description, /division by zero/);
  assert.equal(hoverAt(result, 0, 11), undefined);
  assert.equal(hoverAt(result, 0, 19), undefined);
  assert.equal(hoverAt(result, 1, 3), undefined);
});

test('provides case-insensitive documentation for Func06 library functions', () => {
  const result = analyze('Safety=tc1sim(In1, In2)\nOther=NotAFunction');
  const hover = hoverAt(result, 0, 10);
  assert.equal(hover.kind, 'function');
  assert.equal(hover.word, 'tc1sim');
  assert.match(hover.description, /simultaneous activation within DeltaTime/);
  assert.match(hover.reference, /Func06\.fps.*p\. 9/);
  assert.equal(hoverAt(result, 1, 8), undefined);
});

test('prefers a declared symbol over a library function with the same name', () => {
  const result = analyze('! I1.0=TC1SIM ; Local symbol\nTC1SIM=I1.0');
  assert.equal(hoverAt(result, 1, 2).kind, 'symbol');
});

test('documents built-in timer and reset instructions', () => {
  const result = analyze('Q0.0=I0.0*TON(2s0)\nR(Q0.0)=I0.1');
  const timer = hoverAt(result, 0, 10);
  const reset = hoverAt(result, 1, 0);
  assert.match(timer.description, /On-delay timer/);
  assert.match(timer.reference, /Programming Manual.*p\. 102/);
  assert.match(reset.description, /Resets a latched output or memory/);
  assert.match(reset.reference, /pp\. 100, 109/);
});

test('detects unmatched parentheses while ignoring comments, strings and directives', () => {
  const result = analyze([
    '#Include <test(.fps>',
    '! I1.0=Sensor ; (',
    'X=TON(1) ; )',
    'X="("+) ; )',
    'Y=(A+(B)',
    'Z="escaped \\" ) ("'
  ].join('\n'));
  assert.deepEqual(result.diagnostics, [
    { line: 3, character: 6, message: "Unmatched ')'." },
    { line: 4, character: 2, message: "Unmatched '('." }
  ]);
});

test('matches parentheses across lines and retains UTF-16 document offsets', () => {
  const buffer = Buffer.from('\ufeff! I1.0=Sensor ; Door\r\nX=😀(Sensor\r\n)\r\nY=)', 'utf16le');
  const result = analyze(buffer.toString('utf16le'));
  assert.equal(hoverAt(result, 1, 6).definitions[0].address, 'I1.0');
  assert.equal(hoverAt(result, 1, 6).definitions[0].character, 8);
  assert.deepEqual(result.diagnostics, [
    { line: 3, character: 2, message: "Unmatched ')'." }
  ]);
});
