'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { register } = require('../src/extension');

test('registers, updates, and clears language features with document lifecycle', () => {
  const events = {};
  const published = new Map();
  let provider;
  let definitionProvider;
  class Range {
    constructor(startLine, startCharacter, endLine, endCharacter) {
      Object.assign(this, { startLine, startCharacter, endLine, endCharacter });
    }
  }
  class Diagnostic {
    constructor(range, message, severity) {
      Object.assign(this, { range, message, severity });
    }
  }
  class MarkdownString {
    constructor() { this.parts = []; }
    appendText(text) { this.parts.push(['text', text]); }
    appendMarkdown(text) { this.parts.push(['markdown', text]); }
    appendCodeblock(text) { this.parts.push(['code', text]); }
  }
  class Hover {
    constructor(contents, range) { Object.assign(this, { contents, range }); }
  }
  class Location {
    constructor(uri, range) { Object.assign(this, { uri, range }); }
  }
  const disposable = { dispose() {} };
  const collection = {
    set(uri, value) { published.set(uri.toString(), value); },
    delete(uri) { published.delete(uri.toString()); },
    dispose() {}
  };
  const vscode = {
    Range, Diagnostic, MarkdownString, Hover, Location,
    DiagnosticSeverity: { Warning: 1 },
    languages: {
      createDiagnosticCollection: () => collection,
      registerHoverProvider(language, value) {
        assert.equal(language, 'sps');
        provider = value;
        return disposable;
      },
      registerDefinitionProvider(language, value) {
        assert.equal(language, 'sps');
        definitionProvider = value;
        return disposable;
      }
    },
    workspace: {
      textDocuments: [],
      onDidOpenTextDocument(handler) { events.open = handler; return disposable; },
      onDidChangeTextDocument(handler) { events.change = handler; return disposable; },
      onDidCloseTextDocument(handler) { events.close = handler; return disposable; }
    }
  };
  const uri = { toString: () => 'file:///test.sps' };
  let text = '! I1.0=Sensor ; <door>\nSensor=)';
  const document = { uri, languageId: 'sps', version: 1, getText: () => text };
  const context = { subscriptions: [] };
  register(vscode, context);
  events.open(document);
  assert.equal(published.get(uri.toString()).length, 1);
  assert.deepEqual(published.get(uri.toString())[0].range, new Range(1, 7, 1, 8));
  const hover = provider.provideHover(document, { line: 1, character: 2 });
  assert.deepEqual(hover.range, new Range(1, 0, 1, 6));
  assert.ok(hover.contents.parts.some(part => part[0] === 'text' && part[1].includes('<door>')));
  assert.deepEqual(definitionProvider.provideDefinition(document, { line: 1, character: 2 }), [
    new Location(uri, new Range(0, 7, 0, 13))
  ]);
  assert.equal(definitionProvider.provideDefinition(document, { line: 0, character: 17 }), undefined);
  assert.equal(definitionProvider.provideDefinition(document, { line: 1, character: 7 }), undefined);

  text = '! I1.1=Sensor\n! Q1.0=SENSOR\nSensor=(A)';
  document.version++;
  events.change({ document });
  assert.equal(published.get(uri.toString()).length, 0);
  assert.ok(provider.provideHover(document, { line: 2, character: 2 })
    .contents.parts.some(part => part[1].includes('I1.1')));
  assert.deepEqual(definitionProvider.provideDefinition(document, { line: 2, character: 2 }), [
    new Location(uri, new Range(0, 7, 0, 13)),
    new Location(uri, new Range(1, 7, 1, 13))
  ]);
  text = 'TC1SIM';
  document.version++;
  events.change({ document });
  const functionHover = provider.provideHover(document, { line: 0, character: 2 });
  assert.ok(functionHover.contents.parts.some(part =>
    part[0] === 'text' && part[1].includes('simultaneous activation within DeltaTime')));
  assert.ok(functionHover.contents.parts.some(part =>
    part[0] === 'text' && part[1].includes('Func06.fps')));
  events.close(document);
  assert.equal(published.has(uri.toString()), false);
  assert.equal(context.subscriptions.length, 6);
});
