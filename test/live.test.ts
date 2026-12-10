import { expect, it } from 'vitest';
import { sameBlocks, wantedBlocks } from '../src/live.js';

const isIn = (sockets: string[], item = 'a') => `<xml><block type="lists_is_in" id="1">${sockets.map((s) => `<value name="${s}"><block type="text"><field name="TEXT">${s === 'ITEM' ? item : 'b'}</field></block></value>`).join('')}</block></xml>`;

it('treats blocks as equal if only the order of their sockets differs', () => {
  expect(sameBlocks(isIn(['ITEM', 'LIST']), isIn(['LIST', 'ITEM']))).toBe(true);
  expect(sameBlocks(isIn(['ITEM', 'LIST']), isIn(['LIST', 'ITEM'], 'c'))).toBe(false);
});

it('ignores the mode that App Inventor adds to text_split, but not its field', () => {
  const split = (op: string, mutation = '') => `<xml><block type="text_split" id="1">${mutation}<field name="OP">${op}</field></block></xml>`;
  expect(sameBlocks(split('SPLIT'), split('SPLIT', '<mutation mode="SPLIT"></mutation>'))).toBe(true);
  expect(sameBlocks(split('SPLIT'), split('SPLITATFIRST', '<mutation mode="SPLITATFIRST"></mutation>'))).toBe(false);
});

it('makes everything again that calls a changed procedure, called ones first', () => {
  const call = (name: string) => `<block type="procedures_callnoreturn"><field name="PROCNAME">${name}</field></block>`;
  const def = (name: string, calls: string, x = 'a') => `<block type="procedures_defnoreturn" id="${name}"><field name="NAME">${name}</field><statement name="STACK">${calls || `<block type="text"><field name="TEXT">${x}</field></block>`}</statement></block>`;
  const all = (x: string) => `<xml><block type="component_event" id="event"><statement name="DO">${call('top')}</statement></block>${def('top', call('middle'))}${def('middle', call('low'))}${def('low', '', x)}${def('other', '')}</xml>`;
  expect(wantedBlocks(all('a'), all('b')).map((b) => [b.id, b.same])).toEqual([['low', false], ['middle', false], ['top', false], ['event', false], ['other', true]]);
  expect(wantedBlocks(all('a'), all('a')).every((b) => b.same)).toBe(true);
});
