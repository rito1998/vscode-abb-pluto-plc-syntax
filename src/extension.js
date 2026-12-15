'use strict';

const { analyze, hoverAt } = require('./analysis');

function register(vscode, context) {
  const diagnostics = vscode.languages.createDiagnosticCollection('pluto');
  const documents = new Map();

  function update(document) {
    if (document.languageId !== 'sps') return;
    const result = analyze(document.getText());
    documents.set(document.uri.toString(), { version: document.version, result });
    diagnostics.set(document.uri, result.diagnostics.map(item => {
      const range = new vscode.Range(item.line, item.character, item.line, item.character + 1);
      return new vscode.Diagnostic(range, item.message, vscode.DiagnosticSeverity.Warning);
    }));
  }

  function analysisFor(document) {
    let cached = documents.get(document.uri.toString());
    if (!cached || cached.version !== document.version) {
      update(document);
      cached = documents.get(document.uri.toString());
    }
    return cached && cached.result;
  }

  context.subscriptions.push(
    diagnostics,
    vscode.workspace.onDidOpenTextDocument(update),
    vscode.workspace.onDidChangeTextDocument(event => update(event.document)),
    vscode.workspace.onDidCloseTextDocument(document => {
      documents.delete(document.uri.toString());
      diagnostics.delete(document.uri);
    }),
    vscode.languages.registerHoverProvider('sps', {
      provideHover(document, position) {
        const analysis = analysisFor(document);
        if (!analysis) return undefined;
        const result = hoverAt(analysis, position.line, position.character);
        if (!result) return undefined;

        const markdown = new vscode.MarkdownString();
        markdown.appendCodeblock(result.word, 'sps');
        if (result.kind === 'system') {
          markdown.appendText(result.description);
          markdown.appendMarkdown('\n\n');
          markdown.appendText(result.reference);
        } else if (result.kind === 'function') {
          markdown.appendText(result.description);
          markdown.appendMarkdown('\n\n');
          markdown.appendText(result.reference);
        } else {
          for (const definition of result.definitions) {
            markdown.appendText(`Address: ${definition.address} (line ${definition.line + 1})`);
            if (definition.comment) markdown.appendText(` — ${definition.comment}`);
            markdown.appendMarkdown('\n\n');
          }
        }
        return new vscode.Hover(
          markdown,
          new vscode.Range(position.line, result.start, position.line, result.end)
        );
      }
    }),
    vscode.languages.registerDefinitionProvider('sps', {
      provideDefinition(document, position) {
        const analysis = analysisFor(document);
        if (!analysis) return undefined;
        const result = hoverAt(analysis, position.line, position.character);
        if (!result || result.kind !== 'symbol') return undefined;
        return result.definitions.map(definition => new vscode.Location(
          document.uri,
          new vscode.Range(
            definition.line, definition.character,
            definition.line, definition.character + definition.length
          )
        ));
      }
    })
  );
  vscode.workspace.textDocuments.forEach(update);
}

function activate(context) {
  register(require('vscode'), context);
}

module.exports = { activate, register };
