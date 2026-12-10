import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isNativeCode, nativeCodeGroup, nativeCodeText } from '../lib/native-code.mjs';

const source = JSON.parse(readFileSync(new URL('../content/raw/java-native.json', import.meta.url)));
const tab = id => source.tabs.find(tab => tab.tabId === id).body.content;

test('Java examples keep their exact source indentation and paragraph newlines', () => {
  const blocks = tab('java-thread-coordination');
  const group = nativeCodeGroup(blocks, 46);
  assert.equal(group.end, 99, 'The complete multi-class example ends before the next explanation');
  assert.equal(group.code, blocks.slice(46, group.end).map(nativeCodeText).join(''));
  assert.match(group.code, /\n    private int number = 1;\n/);
  assert.match(group.code, /\n\n/);
  assert.ok(group.code.endsWith('\n'));
});

test('code in normal and bold fonts is recognized without swallowing explanations', () => {
  for (const [id, indices] of [
    ['java-thread-coordination', [24,25,26,27,28,29,34,35,36,39,40,41,42,43]],
    ['java-locks-parallel-sums', [513,514,515]],
    ['java-parallel-processing', [303,304,305,306,308,309,311,312,313,314,315,317,318,320,322]],
    ['java-scheduled-executors', [342,345,413,414,415,416,417,418,419,420]],
    ['java-deadlocks-exceptions', [205,207,208,209,210,211,212,213,214,215,247,248,249,250,251,252,253,254,255,256]],
    ['java-reference-topics', [28,29,31,32,33,34,36,37,38,40,41,42,43,45,46,47,48,50,51,52,53,54,55,57,58,60,62,64,65,67,68,70,71,73,74,75,76,77]],
  ]) for (const index of indices) assert.ok(isNativeCode(tab(id)[index]), `${id}: paragraph ${index}`);
  for (const [id, indices] of [
    ['java-thread-coordination', [0,1,32,44,45]],
    ['java-blocking-queues', [107]],
    ['java-locks-parallel-sums', [503]],
    ['java-scheduled-executors', [204,262]],
    ['java-deadlocks-exceptions', [184,185,186,193,194,195]],
    ['java-reentrant-locks-futures', [5,6,10,23,26,28,34,39,40,44,45,50,56,66,69,75,82,88]],
  ]) for (const index of indices) assert.ok(!isNativeCode(tab(id)[index]), `${id}: prose paragraph ${index}`);
});

test('code grouping preserves every source character and leaves tables and images in order', () => {
  for (const chapter of source.tabs) {
    const blocks = chapter.body.content;
    let projected = '';
    for (let i = 0; i < blocks.length; i++) {
      const group = nativeCodeGroup(blocks, i);
      if (group) {
        assert.ok(blocks.slice(i, group.end).every(block => block.paragraph && !block.paragraph.bullet && block.paragraph.elements.every(element => element.textRun)));
        projected += group.code;
        i = group.end - 1;
      } else projected += nativeCodeText(blocks[i]);
    }
    assert.equal(projected, blocks.map(nativeCodeText).join(''), chapter.tabId);
  }
});

test('multiline constructor signatures retain every normally formatted parameter', () => {
  const blocks = tab('java-scheduled-executors');
  for (const [start, end] of [[336,343], [362,371]]) {
    const group = nativeCodeGroup(blocks, start);
    assert.ok(group && group.end >= end, `Constructor at paragraph ${start} must remain complete`);
    assert.ok(group.code.includes(blocks.slice(start,end).map(nativeCodeText).join('')));
  }
});

test('strict Google Docs mode keeps monospace/ellipsis code blocks and ignores 1-line prose', () => {
  const mk = (text, opts = {}) => ({
    startIndex: opts.start || 1,
    paragraph: {
      elements: [{ textRun: { content: text, textStyle: { ...(opts.bold ? { bold: true } : {}), ...(opts.mono ? { weightedFontFamily: { fontFamily: 'Roboto Mono' } } : {}) } } }],
    },
  });
  const docBlocks = [
    mk('Lifecycle.PER_METHOD(default)\n', { start: 1, bold: true }),
    mk('Not supported; redesign to read the base table.\n', { start: 2 }),
    mk('Mockito.mockitoSession()\n', { start: 3 }),
    mk('…\n', { start: 4 }),
    mk('.startMocking();\n', { start: 5 }),
    mk('}\n', { start: 6 }),
    mk('Explanation paragraph.\n', { start: 7 }),
    mk('2024-06-02 INFO started\n', { start: 8, mono: true }),
    mk('username: qaUsername\n', { start: 9, mono: true, bold: true }),
    mk('2024-06-02 INFO ready\n', { start: 10, mono: true }),
  ];
  assert.equal(nativeCodeGroup(docBlocks, 0, { strict: true }), null);
  assert.equal(nativeCodeGroup(docBlocks, 1, { strict: true }), null);
  const g1 = nativeCodeGroup(docBlocks, 2, { strict: true });
  assert.equal(g1?.end, 6);
  const g2 = nativeCodeGroup(docBlocks, 7, { strict: true });
  assert.equal(g2?.end, 10);
});

test('SQL mode groups multi-line Arial queries and ignores monospace prose sentences', () => {
  const mk = (text, opts = {}) => ({
    startIndex: opts.start || 1,
    paragraph: {
      elements: [{ textRun: { content: text, textStyle: { ...(opts.bold ? { bold: true } : {}), ...(opts.mono ? { weightedFontFamily: { fontFamily: 'Roboto Mono' } } : {}) } } }],
    },
  });
  const sqlBlocks = [
    mk('JOINS, the tool that lets you combine rows from different tables using matching keys.\n', { start: 1, mono: true }),
    mk('CREATE TABLE orders (\n', { start: 2 }),
    mk('  order_id INT PRIMARY KEY,\n', { start: 3 }),
    mk('  amount DECIMAL(10,2)\n', { start: 4 }),
    mk(') ENGINE=InnoDB;\n', { start: 5 }),
    mk('Query the orders table.\n', { start: 6 }),
    mk('SELECT o.order_id,\n', { start: 7 }),
    mk('  c.name AS customer_name\n', { start: 8 }),
    mk('FROM orders o\n', { start: 9 }),
    mk('LEFT JOIN customers c ON o.customer_id = c.customer_id;\n', { start: 10 }),
    mk('Note: Orders without customers still appear.\n', { start: 11 }),
  ];
  assert.equal(nativeCodeGroup(sqlBlocks, 0, { strict: true, sql: true }), null);
  const ddl = nativeCodeGroup(sqlBlocks, 1, { strict: true, sql: true });
  assert.equal(ddl?.end, 5);
  assert.equal(nativeCodeGroup(sqlBlocks, 5, { strict: true, sql: true }), null);
  const query = nativeCodeGroup(sqlBlocks, 6, { strict: true, sql: true });
  assert.equal(query?.end, 10);
  assert.match(query?.code || '', /LEFT JOIN customers c/);
});
