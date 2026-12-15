'use strict';

const functionDocs = require('./function-docs');

const addressPattern = '(?:IQ|GM|SM|SR|DR|I|Q|M|R)\\d+\\.\\d+(?:\\.(?:\\d+|Lo|Hi))?';
const declarationPattern = new RegExp(
  '^\\s*!\\s*(' + addressPattern + ')\\s*=\\s*([\\p{L}_][\\p{L}\\p{N}_.]*)\\s*(?:;\\s*(.*))?$',
  'iu'
);
const wordCharacter = /[\p{L}\p{N}_.]/u;

function linesOf(text) {
  return text.split(/\r\n|\n|\r/);
}

function codeEnd(line) {
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < line.length; i++) {
    const character = line[i];
    if (quoted) {
      if (character === '"' && !escaped) quoted = false;
      escaped = character === '\\' && !escaped;
    } else if (character === '"') {
      quoted = true;
    } else if (character === ';') {
      return i;
    }
  }
  return line.length;
}

function isInString(line, offset) {
  let quoted = false;
  let escaped = false;
  for (let i = 0; i < offset; i++) {
    const character = line[i];
    if (quoted) {
      if (character === '"' && !escaped) quoted = false;
      escaped = character === '\\' && !escaped;
    } else if (character === '"') {
      quoted = true;
    }
  }
  return quoted;
}

function analyze(text) {
  const lines = linesOf(text);
  const symbols = new Map();
  const diagnostics = [];
  const parentheses = [];

  lines.forEach((line, lineNumber) => {
    const declaration = declarationPattern.exec(line);
    if (declaration) {
      const key = declaration[2].toLocaleUpperCase('en-US');
      const definitions = symbols.get(key) || [];
      definitions.push({
        address: declaration[1],
        comment: declaration[3] || '',
        line: lineNumber,
        character: line.indexOf(declaration[2], line.indexOf('=') + 1),
        length: declaration[2].length
      });
      symbols.set(key, definitions);
    }

    if (/^\s*[!#$;]/.test(line)) return;
    const end = codeEnd(line);
    for (let i = 0; i < end; i++) {
      if (line[i] !== '(' && line[i] !== ')') continue;
      if (isInString(line, i)) continue;
      if (line[i] === '(') {
        parentheses.push({ line: lineNumber, character: i });
      } else if (parentheses.length) {
        parentheses.pop();
      } else {
        diagnostics.push({ line: lineNumber, character: i, message: "Unmatched ')'." });
      }
    }
  });

  for (const position of parentheses) {
    diagnostics.push({ ...position, message: "Unmatched '('." });
  }
  return { lines, symbols, diagnostics };
}

function hoverAt(analysis, lineNumber, character) {
  const line = analysis.lines[lineNumber];
  if (line === undefined || character < 0 || character >= line.length ||
      character >= codeEnd(line) || isInString(line, character)) return undefined;
  if (/^\s*[!#$]/.test(line) && !declarationPattern.test(line)) return undefined;
  if (!wordCharacter.test(line[character])) return undefined;
  let start = character;
  let end = character + 1;
  while (start > 0 && wordCharacter.test(line[start - 1])) start--;
  while (end < line.length && wordCharacter.test(line[end])) end++;
  const word = line.slice(start, end);

  if (/^SM\d+\.12$/i.test(word)) {
    return {
      start, end, kind: 'system', word,
      description: 'System memory bit indicating division by zero.',
      reference: 'ABB Pluto Programming Manual, v14C, p. 105.'
    };
  }
  const definitions = analysis.symbols.get(word.toLocaleUpperCase('en-US'));
  if (definitions) return { start, end, kind: 'symbol', word, definitions };
  const functionDoc = functionDocs.get(word.toLocaleUpperCase('en-US'));
  if (functionDoc) {
    return {
      start, end, kind: 'function', word,
      description: functionDoc.description,
      reference: functionDoc.reference ||
        `ABB Pluto Safety-PLC Description of Function Blocks, Func06.fps (English v9A), p. ${functionDoc.page}.`
    };
  }
  return undefined;
}

module.exports = { analyze, hoverAt };
