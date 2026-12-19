import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ElicitRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { backUp, writeProject } from '../src/project.js';
import { createServer } from '../src/server.js';

const todo = JSON.parse(await fs.readFile(path.join(import.meta.dirname, '../examples/todo-list.json'), 'utf8'));
let dir: string;
let file: string;
let client: Client;

async function connect(elicit?: () => boolean): Promise<Client> {
  const c = new Client({ name: 'test', version: '1' }, { capabilities: elicit ? { elicitation: {} } : {} });
  if (elicit) c.setRequestHandler(ElicitRequestSchema, async () => ({ action: 'accept' as const, content: { proceed: elicit() } }));
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([createServer().connect(a), c.connect(b)]);
  return c;
}
async function call(name: string, args: Record<string, unknown> = {}, c = client): Promise<any> {
  const r: any = await c.callTool({ name, arguments: args });
  const text = r.content[0].text;
  if (r.isError) throw new Error(text);
  try { return JSON.parse(text); } catch { return text; }
}

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ai2-'));
  file = path.join(dir, 'TodoList.aia');
  client = await connect();
  await call('create_project', { file, title: todo.title });
});
afterEach(async () => { await client.close(); await fs.rm(dir, { recursive: true, force: true }); });

const button = (name: string) => ({ op: 'add', type: 'Button', name });
const onClick = (name: string) => ({ op: 'add', blocks: [{ event: `${name}.Click`, do: [] }] });

it('builds the to-do list from scratch without problems', async () => {
  expect((await call('edit_components', { file, operations: todo.components })).problems).toEqual([]);
  const edited = await call('edit_blocks', { file, operations: [{ op: 'add', blocks: todo.blocks }] });
  expect(edited.problems).toEqual([]);
  const { blocks } = await call('read_blocks', { file });
  expect(blocks.map(({ id, x, y, ...b }: any) => b)).toEqual(todo.blocks);

  const entries = unzipSync(new Uint8Array(await fs.readFile(file)));
  const src = 'src/appinventor/ai_user/TodoList/Screen1';
  expect(Object.keys(entries).sort()).toEqual([`${src}.bky`, `${src}.scm`, 'youngandroidproject/project.properties']);
  expect(new TextDecoder().decode(entries[`${src}.scm`])).toContain('\\u5f85\\u8fa6\\u6e05\\u55ae');
});

it('replaces and deletes blocks, keeping id and position', async () => {
  await call('edit_components', { file, operations: [button('B')] });
  const { ids } = await call('edit_blocks', { file, operations: [onClick('B')] });
  const before = (await call('read_blocks', { file })).blocks[0];
  await call('edit_blocks', { file, operations: [{ op: 'replace', id: ids[0], block: { event: 'B.Click', do: [{ set: 'B.Text', to: 'hi' }] } }] });
  expect((await call('read_blocks', { file })).blocks).toEqual([{ ...before, do: [{ set: 'B.Text', to: 'hi' }] }]);
  await call('edit_blocks', { file, operations: [{ op: 'delete', ids }] });
  expect((await call('read_blocks', { file })).blocks).toEqual([]);
});

it('keeps blocks in step with renamed and deleted components', async () => {
  await call('edit_components', { file, operations: [button('B')] });
  await call('edit_blocks', { file, operations: [onClick('B')] });
  expect((await call('edit_components', { file, operations: [{ op: 'rename', name: 'B', newName: '按鈕' }] })).problems).toEqual([]);
  expect((await call('read_blocks', { file })).blocks[0].event).toBe('按鈕.Click');
  await expect(call('edit_components', { file, operations: [{ op: 'rename', name: '按鈕', newName: 'C' }, { op: 'delete', name: 'C' }] })).rejects.toThrow(/still use C/);
});

it('changes nothing when one operation fails', async () => {
  const before = await fs.readFile(file);
  await expect(call('edit_components', { file, operations: [button('B'), { op: 'add', type: 'Buton' }] })).rejects.toThrow(/operations\[1\].*Nothing was changed/);
  expect(await fs.readFile(file)).toEqual(before);
  expect((await call('list_backups', { file })).backups).toEqual([]);
});

it.each([
  [{ op: 'add', type: 'TinyDB', parent: 'Row' }, /must be the screen/],
  [{ op: 'add', type: 'Ball' }, /must be placed in a Canvas/],
  [{ op: 'add', type: 'Button', name: 'has space' }, /not a valid name/],
  [{ op: 'add', type: 'Button', properties: { Colour: 'red' } }, /no designer property/],
  [{ op: 'add', type: 'Button', properties: { BackgroundColor: 'red' } }, /must be a color/],
  [{ op: 'add', type: 'Label', properties: { FontTypeface: 'Georgia' } }, /FontTypeface must be 0 \(default\)/],
  [{ op: 'move', name: 'Row', parent: 'Inner' }, /into itself/],
])('rejects the invalid design change %j', async (operation, message) => {
  const setup = [{ op: 'add', type: 'HorizontalArrangement', name: 'Row' }, { op: 'add', type: 'VerticalArrangement', name: 'Inner', parent: 'Row' }];
  await expect(call('edit_components', { file, operations: [...setup, operation] })).rejects.toThrow(message);
});

it('turns font names into the codes App Inventor uses, and keeps font files', async () => {
  const fonts = { Serif: '2', 'Sans Serif': '1', monospace: '3', '0': '0', 'Brand.ttf': 'Brand.ttf' };
  await call('edit_components', { file, operations: Object.keys(fonts).map((f, i) => ({ op: 'add', type: 'Label', name: `L${i}`, properties: { FontTypeface: f } })) });
  const { screens } = await call('inspect_project', { file });
  expect(screens[0].children.map((c: { properties: Record<string, string> }) => c.properties.FontTypeface)).toEqual(Object.values(fonts));
});

it('does not lose changes made at the same time', async () => {
  await Promise.all(Array.from({ length: 10 }, (_, i) => call('edit_components', { file, operations: [button(`B${i}`)] })));
  expect((await call('inspect_project', { file })).screens[0].children).toHaveLength(10);
  expect((await call('list_backups', { file })).backups).toHaveLength(1);
});

it('restores a backup', async () => {
  const { backup } = await call('edit_components', { file, operations: [button('B')] });
  await expect(call('restore_backup', { file })).rejects.toThrow(/confirm: true/);
  expect((await call('restore_backup', { file, confirm: true })).restored).toBe(backup);
  expect((await call('inspect_project', { file })).screens[0].children).toBeUndefined();
  await call('restore_backup', { file, confirm: true }); // Undoes the undo.
  expect((await call('inspect_project', { file })).screens[0].children).toHaveLength(1);
});

it('keeps one backup, and not one of a change that failed or did nothing', async () => {
  await expect(call('restore_backup', { file, confirm: true })).rejects.toThrow(/no backup/);
  await call('edit_components', { file, operations: [button('A')] });
  const { backup } = await call('edit_components', { file, operations: [button('B')] });
  await expect(call('edit_components', { file, operations: [button('B')] })).rejects.toThrow();
  const { backups } = await call('list_backups', { file });
  expect(backups).toEqual([backup]);
  await expect(writeProject(path.join(dir, 'x.aia'), new Uint8Array([1])).then(() => backUp(path.join(dir, 'x.aia'), new Uint8Array([1])))
    .then(() => backUp(path.join(dir, 'x.aia'), new Uint8Array([2]), () => Promise.reject(new Error('disk full'))))).rejects.toThrow('disk full');
  expect((await fs.readdir(path.join(dir, '.appinventor-backups'))).filter((f) => f.startsWith('x.'))).toHaveLength(1);
});

it('needs consent to delete or overwrite', async () => {
  await call('add_screen', { file, name: 'Second' });
  await expect(call('delete_screen', { file, name: 'Second' })).rejects.toThrow(/confirm: true/);
  await expect(call('create_project', { file })).rejects.toThrow(/already exists/);
  expect((await call('delete_screen', { file, name: 'Second', confirm: true })).screens).toEqual(['Screen1']);
  await expect(call('delete_screen', { file, name: 'Screen1', confirm: true })).rejects.toThrow(/cannot be deleted/);
});

it('asks the user directly when the client can, whatever the model claims', async () => {
  let agree = false;
  const c = await connect(() => agree);
  await call('add_screen', { file, name: 'Second' }, c);
  await expect(call('delete_screen', { file, name: 'Second', confirm: true }, c)).rejects.toThrow(/did not approve/);
  agree = true;
  expect((await call('delete_screen', { file, name: 'Second' }, c)).screens).toEqual(['Screen1']);
  await c.close();
});

it('manages assets and reports missing ones', async () => {
  const source = path.join(dir, 'cat.png');
  await fs.writeFile(source, 'png');
  const image = { op: 'add', type: 'Image', name: 'Cat', properties: { Picture: 'cat.png' } };
  expect((await call('edit_components', { file, operations: [image] })).problems[0].message).toMatch(/not in the project/);
  expect(await call('add_asset', { file, source })).toMatchObject({ assets: [{ name: 'cat.png', size: 3 }], problems: [] });
  await expect(call('add_asset', { file, source })).rejects.toThrow(/would be replaced/);
  expect((await call('delete_asset', { file, name: 'cat.png', confirm: true })).assets).toEqual([]);
});

it('reports duplicate handlers and empty sockets', async () => {
  await call('edit_components', { file, operations: [button('B')] });
  const { problems } = await call('edit_blocks', { file, operations: [onClick('B'), onClick('B'), { op: 'add', blocks: [{ global: 'g', value: { block: 'text_length', inputs: {} } }] }] });
  expect(problems.map((p: any) => p.message)).toEqual(['Duplicate event handler B.Click.', expect.stringMatching(/text_length has an empty socket/)]);
});

it('understands extensions bundled in a project', async () => {
  const entries = unzipSync(new Uint8Array(await fs.readFile(file)));
  entries['assets/external_comps/com.example.adder/components.json'] = strToU8(JSON.stringify([{
    type: 'com.example.adder.Adder', name: 'Adder', version: '2', helpString: 'Adds <b>two</b> numbers.', nonVisible: 'true', properties: [], events: [], blockProperties: [],
    methods: [{ name: 'Add', params: [{ name: 'a', type: 'number' }, { name: 'b', type: 'number' }], returnType: 'number' }],
  }]));
  await fs.writeFile(file, zipSync(entries));
  await call('edit_components', { file, operations: [{ op: 'add', type: 'Adder' }] });
  const result = await call('edit_blocks', { file, operations: [{ op: 'add', blocks: [{ event: 'Screen1.Initialize', do: [{ set: 'Screen1.Title', to: { call: 'Adder1.Add', args: [1, 2] } }] }] }] });
  expect(result.problems).toEqual([]);
  expect((await call('inspect_project', { file })).extensions).toEqual([{ extension: 'com.example.adder', components: [{ type: 'Adder', about: 'Adds two numbers.' }] }]);
});

it('rejects files that are not projects', async () => {
  const bad = path.join(dir, 'bad.aia');
  await fs.writeFile(bad, 'nope');
  await expect(call('inspect_project', { file: bad })).rejects.toThrow(/Not a valid \.aia/);
  await expect(call('inspect_project', { file: 'relative.aia' })).rejects.toThrow(/absolute path/);
  await expect(call('create_project', { file: path.join(dir, 'x.txt') })).rejects.toThrow(/must end in \.aia/);
});

it('adds extensions and rejects damaged ones', async () => {
  const file = path.join(dir, 'Ext.aia');
  const aix = (name: string) => path.resolve('test/fixtures/aix', `${name}.aix`);
  await call('create_project', { file });
  for (const [name, reason] of [['Bad-Extension', /Not a valid/], ['Corrupt-Extension', /empty or damaged/], ['test.EmptyComponentDescriptor', /empty or damaged/],
    ['test.NoComponentDescriptor', /no component description/], ['package.Component', /no component description/]] as const) {
    await expect(call('add_extension', { file, source: aix(name) })).rejects.toThrow(reason);
  }
  const source = aix('Extension-Bundle-With-2-Extensions');
  expect(await call('add_extension', { file, source })).toMatchObject({ extensions: ['edu.mit.appinventor.aix_test'], newTypes: ['AIXTestExtension', 'AIXTestExtension2'] });
  await expect(call('add_extension', { file, source })).rejects.toThrow(/would be replaced/);
  await call('edit_components', { file, operations: [{ op: 'add', type: 'AIXTestExtension', name: 'Ext' }] });
  expect(await call('edit_blocks', { file, operations: [{ op: 'add', blocks: [{ event: 'Screen1.Initialize', do: [{ call: 'Ext.TestFunction', args: [3] }] }] }] })).toMatchObject({ problems: [] });

  // com.example contains com.example.Bar too.
  await call('add_extension', { file, source: aix('BarOld') });
  await expect(call('add_extension', { file, source: aix('FooBar') })).rejects.toThrow(/com\.example\.Bar is already in the project/);
});

it('tests a project of the account or an .aia file, never both', async () => {
  await expect(call('connect_companion', {})).rejects.toThrow(/either id.*or file/);
  await expect(call('connect_companion', { id: '1', file })).rejects.toThrow(/either id.*or file/);
  await expect(call('save_tests', { tests: [] })).rejects.toThrow(/either id.*or file/);
});

it('reads APPINVENTOR_WEBSITE', async () => {
  const { websiteSetting } = await import('../src/server.js');
  expect([websiteSetting('off'), websiteSetting('0'), websiteSetting('On'), websiteSetting('yes'), websiteSetting(undefined), websiteSetting('')]).toEqual(['file', 'file', 'website', 'website', undefined, undefined]);
});

it('asks about Chrome before opening it, and keeps it closed without the website', async () => {
  const { AppInventorBrowser } = await import('../src/browser.js');
  const open = async (website?: 'website' | 'file') => {
    const browser = new AppInventorBrowser({ dataDir: dir });
    const c = new Client({ name: 'test', version: '1' });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([createServer(browser, undefined, undefined, undefined, undefined, website).connect(a), c.connect(b)]);
    return { browser, c };
  };
  const asked = await open();
  expect(asked.c.getInstructions()).toMatch(/^Before the first other tool.*choose_mode/);
  await expect(call('list_projects', {}, asked.c)).rejects.toThrow(/Ask the user first.*Chrome window/);
  // .aia files work before the user has answered.
  expect((await call('inspect_project', { file }, asked.c)).screens).toBeDefined();
  expect((await call('check_setup', {}, asked.c)).website).toBe('not chosen yet');
  expect((await call('choose_mode', { website: false }, asked.c)).mode).toBe('file');
  await expect(call('connect_app_inventor', {}, asked.c)).rejects.toThrow(/chose to work without Chrome/);
  await expect(call('inspect_project', { file: 'project:123' }, asked.c)).rejects.toThrow(/chose to work without Chrome/);
  expect((await call('choose_mode', { website: true }, asked.c)).mode).toBe('website');
  expect(() => asked.browser.allow()).not.toThrow();
  await asked.c.close();

  const off = await open('file');
  expect(off.c.getInstructions()).not.toMatch(/^Before the first other tool/);
  await expect(call('list_projects', {}, off.c)).rejects.toThrow(/chose to work without Chrome/);
  await off.c.close();
});
