/** The demo project: everything ModXigen supports, in the shape a reader of the site sees it. */
import { beforeAll, describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Block, Compound, Inline, Member } from '../../src/model/types';
import { readProject, type Project } from './doxygen';
import { invariants, membersOf } from './invariants';

let fixture: Project;
beforeAll(async () => {
  fixture = await readProject('fixture', resolve(import.meta.dir, '../fixture'));
});

const page = (url: string): Compound => {
  const found = Object.values(fixture.site.compounds).find((compound) => compound.url === url);
  if (!found) throw new Error(`there is no ${url}`);
  return found;
};
const member = (url: string): Member => {
  const [at = '', anchor] = url.split('#');
  return membersOf(page(at)).find((item) => item.anchor === anchor)!;
};
const text = (inlines: Inline[]): string =>
  inlines.map((inline) => (inline.t === 'text' ? inline.v : 'c' in inline ? text(inline.c) : inline.t === 'math' ? inline.tex : '')).join('');
const all = (blocks: Block[]): Block[] => blocks.flatMap((block) => [
  block,
  ...('body' in block ? all(block.body) : []),
  ...('items' in block ? block.items.flatMap((item) => all(item.body)) : []),
  ...('rows' in block ? block.rows.flat().flatMap((cell) => all(cell.body)) : []),
]);
const blocksOf = <T extends Block['t']>(compound: Compound, t: T): Extract<Block, { t: T }>[] =>
  all(compound.doc.body).filter((block): block is Extract<Block, { t: T }> => block.t === t);
const inlinesOf = (compound: Compound): Inline[] => {
  const flatten = (inlines: Inline[]): Inline[] => inlines.flatMap((inline) => [inline, ...('c' in inline ? flatten(inline.c) : [])]);
  return all(compound.doc.body).flatMap((block) => ('c' in block ? flatten(block.c) : []));
};

describe('the demo project', () => {
  test('Doxygen has nothing to complain about', () => {
    expect(fixture.warnings).toBe('');
  });

  test('project data comes from the Doxyfile', () => {
    const { project, generator, stats } = fixture.site;
    expect(project).toEqual({ name: 'Tempo', number: '1.2.0', brief: 'Tasks on a beat, for C++20', logo: 'logo.svg', lang: 'en' });
    expect(existsSync(join(fixture.assetsDir, 'logo.svg'))).toBe(true);
    expect(generator).toEqual({ doxygen: expect.stringMatching(/^1\./), modxigen: 'test' });
    expect(stats.files).toBe(13);
  });

  test('the README is the home page', () => {
    const home = page('/');
    expect(fixture.site.home).toBe(home.id);
    expect(home.title).toBe('Tempo');
    expect(home.outline.map((item) => item.id)).toEqual(['why-another-scheduler', 'where-to-go-next']);
    expect(fixture.site.roots.pages).not.toContain(home.id);
  });

  test('images are copied and keep their text', () => {
    expect(inlinesOf(page('/')).find((inline) => inline.t === 'image')).toEqual({
      t: 'image', src: '/assets/logo.svg', alt: 'Three beats on a line', caption: 'Three beats on a line',
    });
    expect(inlinesOf(page('/api/tempo/Scheduler/')).find((inline) => inline.t === 'image')).toMatchObject({
      src: '/assets/timeline.svg', width: '640px',
    });
    expect(existsSync(join(fixture.assetsDir, 'timeline.svg'))).toBe(true);
  });

  test('checkboxes are one list, and a table keeps its alignment', () => {
    const lists = blocksOf(page('/'), 'list');
    expect(lists.map((list) => [list.ordered, list.items.map((item) => item.checked)])).toEqual([
      [false, [true, true, false]], [true, [undefined, undefined, undefined]],
    ]);
    const [table] = blocksOf(page('/'), 'table');
    expect(table!.rows[0]!.map((cell) => [cell.header, cell.align])).toEqual([[true, 'left'], [true, 'center'], [true, 'right']]);
  });

  test('links to Markdown files go to their pages', () => {
    const targets = inlinesOf(page('/')).filter((inline) => inline.t === 'ref').map((inline) => fixture.site.urls[(inline as { id: string }).id]);
    expect(targets).toEqual(expect.arrayContaining([
      '/guide/getting-started/', '/guide/scheduling-guide/', '/groups/scheduling/', '/examples/blink.cpp/',
    ]));
  });

  test('guides have sections, nested pages and a table with spans', () => {
    const guide = page('/guide/scheduling-guide/');
    expect(guide.outline).toEqual([
      { id: 'life', level: 2, text: 'The life of a task' },
      { id: 'one-call-to-poll', level: 3, text: 'One call to poll' },
      { id: 'ties', level: 2, text: 'Ties' },
    ]);
    expect(page('/guide/storage-guide/').parent).toBe(guide.id);
    const [table] = blocksOf(guide, 'table');
    expect(table!.caption).toEqual([{ t: 'anchor', id: 'ties-table' }, { t: 'text', v: 'Order of two tasks that are due together' }]);
    expect(table!.rows[1]![0]!.rowspan).toBe(2);
    expect(table!.rows[3]![1]).toMatchObject({ colspan: 2, align: 'center' });
    expect(guide.doc.see).toHaveLength(1);
  });

  test('formulas are TeX that KaTeX understands', () => {
    const math = inlinesOf(page('/guide/scheduling-guide/')).filter((inline) => inline.t === 'math');
    expect(math[0]).toEqual({ t: 'math', tex: 'p', display: false });
    expect(math.filter((inline) => inline.t === 'math' && inline.display)).toHaveLength(2);
    expect(JSON.stringify(math)).not.toContain('eqnarray');
  });

  test('the four kinds of diagram keep their source', () => {
    const diagrams = blocksOf(page('/guide/scheduling-guide/'), 'diagram');
    expect(diagrams.map((diagram) => [diagram.engine, diagram.caption])).toEqual([
      ['dot', 'States of a task and what moves it between them'],
      ['plantuml', 'What happens inside poll()'],
      ['mermaid', undefined],
      ['msc', 'Cancelling from inside a task'],
    ]);
    expect(diagrams[0]!.source).toStartWith('digraph lifecycle {');
    expect(diagrams[1]!.source).toMatch(/^@startuml\n[^]*->[^]*\n@enduml$/);
    expect(blocksOf(page('/api/tempo/RingBuffer/'), 'diagram')[0]!.engine).toBe('dot');
  });

  test('notes stay where the author wrote them', () => {
    const kinds = blocksOf(page('/guide/scheduling-guide/'), 'note').map((note) => [note.kind, text(note.title ?? [])]);
    expect(kinds).toEqual([['warning', ''], ['attention', ''], ['important', ''], ['remark', ''], ['custom', 'Why not a heap?']]);
    const kindsOf = (item: Member | Compound): string[] => item.doc.body.flatMap((block) => (block.t === 'note' ? [block.kind] : []));
    expect(kindsOf(member('/api/tempo/SchedulerBase/#run_due'))).toEqual(['todo', 'bug']);
    // Doxygen 1.18 also writes the text of [[deprecated("…")]].
    expect(new Set(kindsOf(member('/api/tempo/Scheduler/#spin')))).toEqual(new Set(['deprecated']));
    expect(kindsOf(page('/api/tempo/ManualClock/'))).toEqual(['test']);
    expect(kindsOf(page('/api/tempo/Scheduler/'))).toEqual(['custom']);
  });

  test('code is highlighted only when Doxygen knows the language', () => {
    const blocks = blocksOf(page('/guide/getting-started/'), 'codeblock').map((block) => [block.lang, block.highlighted]);
    expect(blocks).toEqual([['cmake', false], ['sh', false], ['cpp', true], ['cpp', true], ['cpp', true], ['json', false]]);
    const shell = blocksOf(page('/guide/getting-started/'), 'codeblock')[1]!;
    expect(shell.lines[1]).toEqual({ spans: [{ s: './blink --beats 4' }] });
  });

  test('definition lists, raw HTML, collapsible parts, quotes and emoji survive', () => {
    const storage = page('/guide/storage-guide/');
    expect(blocksOf(storage, 'terms')[0]!.items.map((item) => text(item.term))).toEqual(['Entry', 'Slot']);
    expect(blocksOf(storage, 'html')[0]!.html).toContain('<meter min="0"');
    expect(blocksOf(storage, 'codeblock')[0]!.lines[1]!.spans[0]!.s).toBe('due   10   10   20  ---');
    expect(blocksOf(page('/guide/getting-started/'), 'details').map((block) => text(block.summary))).toEqual([
      'The task never runs', 'The beats come late',
    ]);
    expect(blocksOf(page('/'), 'quote')).toHaveLength(1);
    expect(blocksOf(page('/'), 'rule')).toHaveLength(1);
    expect(text(page('/guide/getting-started/').doc.body.flatMap((block) => (block.t === 'para' ? block.c : [])))).toContain('💡');
  });

  test('a function has its signature apart from its documentation', () => {
    const add = member('/api/tempo/SchedulerBase/#add');
    expect(text(add.type)).toBe('TaskId');
    expect(add.params.map((param) => [text(param.type), param.name, text(param.default ?? [])])).toEqual([
      ['std::unique_ptr<Task>', 'task', ''], ['Ticks', 'first', ''], ['Ticks', 'period', ''], ['Priority', 'priority', 'Priority::Normal'],
    ]);
    expect(add.doc.params.map((param) => [param.name, param.direction])).toEqual([
      ['task', 'in'], ['first', 'in'], ['period', 'in'], ['priority', 'in'],
    ]);
    expect(add.doc.throws.map((item) => item.name)).toEqual(['CapacityError', 'std::invalid_argument']);
    expect(add.location).toMatchObject({ file: 'include/tempo/scheduler.hpp', bodyFile: 'src/scheduler.cpp' });

    const push = member('/api/tempo/RingBuffer/#push');
    expect(push.doc.retvals.map((item) => item.name)).toEqual(['true', 'false']);
    expect(text(push.doc.other[0]!.title)).toBe('Complexity');

    const advance = member('/api/tempo/ManualClock/#advance');
    expect([advance.doc.pre.length, advance.doc.post.length, advance.suffix]).toEqual([2, 1, 'noexcept']);
    expect(member('/api/tempo/Trace/#longest_gap')).toBeDefined();
    expect(member('/api/tempo/#operator-shl').doc.params[0]!.direction).toBe('inout');
  });

  test('modifiers are badges, not text', () => {
    expect(member('/api/tempo/Task/#run').modifiers).toEqual(['virtual', '= 0']);
    expect(member('/api/tempo/Task/#operator-assign').modifiers).toContain('= delete');
    expect(member('/api/tempo/ManualClock/#now')).toMatchObject({ modifiers: ['inline', 'nodiscard'], suffix: 'const noexcept' });
    expect(member('/api/tempo/RingBuffer/#capacity').modifiers).toEqual(['static', 'constexpr']);
    expect(page('/api/tempo/OneShotTask/').modifiers).toEqual(['final']);
    expect(member('/api/tempo/OneShotTask/#run').suffix).toBe('override');
  });

  test('inheritance works both ways', () => {
    const task = page('/api/tempo/Task/');
    const periodic = page('/api/tempo/PeriodicTask/');
    expect(task.derived).toEqual([{ id: periodic.id, name: 'tempo::PeriodicTask', access: 'public', virtual: false }]);
    expect(periodic.bases[0]!.id).toBe(task.id);
    expect(member('/api/tempo/PeriodicTask/#run').reimplements).toEqual([member('/api/tempo/Task/#run').id]);
    const graph = task.graphs.inheritance!;
    expect(graph.nodes.find((node) => node.key === graph.root)!.id).toBe(task.id);
    expect(graph.edges).toContainEqual(expect.objectContaining({ to: graph.root, relation: 'public-inheritance' }));
  });

  test('templates, specializations and concepts', () => {
    expect(page('/api/tempo/RingBuffer/').template).toEqual([
      { type: [{ t: 'text', v: 'typename' }], name: 'T' },
      { type: [{ t: 'text', v: 'std::size_t' }], name: 'Capacity', default: [{ t: 'text', v: '16' }] },
    ]);
    expect(page('/api/tempo/RingBuffer-T-0/').name).toBe('tempo::RingBuffer<T, 0>');
    const clock = page('/api/tempo/Clock/');
    expect(clock.kind).toBe('concept');
    expect(clock.initializer![0]!.spans).toContainEqual({ s: 'template', k: 'keyword' });
    expect(member('/api/tempo/Scheduler/#every').template![0]).toMatchObject({ name: 'F' });
  });

  test('an enum documents its values', () => {
    const priority = member('/api/tempo/#Priority');
    expect(priority).toMatchObject({ kind: 'enum', strong: true });
    expect(text(priority.type)).toBe('std::uint8_t');
    expect(priority.enumValues.map((value) => [value.name, value.anchor, value.initializer, text(value.doc.brief)])).toEqual([
      ['High', 'Priority-High', '= 0', 'Before everything else.'],
      ['Normal', 'Priority-Normal', '= 1', 'The default.'],
      ['Low', 'Priority-Low', '= 2', 'When there is nothing better to do.'],
    ]);
  });

  test('groups link to what the namespace documents', () => {
    const group = page('/groups/scheduling/');
    const listed = membersOf(group).find((item) => item.name === 'Priority')!;
    expect(listed.owner).toBe(page('/api/tempo/').id);
    expect(listed.url).toBe('/api/tempo/#Priority');
    expect(group.inner.groups).toEqual([page('/groups/storage/').id]);
    expect(fixture.site.roots.groups).toEqual([page('/groups/time/').id, group.id]);
  });

  test('author-made sections keep their title and text', () => {
    const section = page('/api/tempo/RingBuffer/').sections.find((item) => item.kind === 'custom')!;
    expect(section.title).toBe('Access by position');
    expect(section.members.map((item) => item.anchor)).toEqual(['operator-subscript', 'operator-subscript-2']);
    expect(section.description).toHaveLength(2);
  });

  test('macros have arguments and a value', () => {
    const macro = member('/files/include/tempo/version.hpp/#TEMPO_AT_LEAST');
    expect(macro.kind).toBe('define');
    expect(macro.params.map((param) => param.name)).toEqual(['major', 'minor']);
    expect(text(macro.initializer!)).toContain('TEMPO_VERSION_MAJOR');
  });

  test('unnamed namespaces are told apart by their file', () => {
    expect(page('/api/tempo/anonymous-trace.cpp/')).toMatchObject({ anonymous: true, title: '(anonymous: trace.cpp)' });
    expect(member('/api/tempo/anonymous-trace.cpp/#kTimeWidth').qualified).toBe('tempo::kTimeWidth');
    expect(text(member('/api/tempo/anonymous-trace.cpp/#totals').type)).toBe('struct {…}');
  });

  test('files and folders make a tree, with their includes', () => {
    const folder = page('/files/include/tempo/');
    expect(folder.parent).toBe(page('/files/include/').id);
    expect(folder.inner.files.map((id) => fixture.site.compounds[id]!.title)).toEqual([
      'clock.hpp', 'ring_buffer.hpp', 'scheduler.hpp', 'task.hpp', 'trace.hpp', 'version.hpp',
    ]);
    const header = page('/files/include/tempo/task.hpp/');
    expect(header.includes).toContainEqual({ name: 'tempo/clock.hpp', id: page('/files/include/tempo/clock.hpp/').id, local: true });
    expect(header.graphs.includes!.nodes.length).toBeGreaterThan(3);
  });

  test('source lines link to what they use and to what they define', () => {
    const source = Object.values(fixture.site.sources).find((item) => item.path === 'src/trace.cpp')!;
    expect(source.url).toBe('/source/src/trace.cpp/');
    const record = source.lines.find((line) => line.spans.some((span) => span.s === 'Trace::record'))!;
    expect(source.defines).toContainEqual({ id: member('/api/tempo/Trace/#record').id, line: record.n! });
    // @relatesalso gives it two entries.
    expect(source.defines.filter(({ id }) => fixture.site.names[id]!.endsWith('longest_gap'))).toHaveLength(1);
    expect(record.n).toBe(26);
  });

  test('an example has its brief description once, and its code', () => {
    const example = page('/examples/blink.cpp/');
    expect(text(example.doc.brief)).toStartWith('A light that blinks');
    expect(example.doc.body.map((block) => block.t)).toEqual(['codeblock']);
  });

  invariants(() => fixture);
});
