// Saved tests of an app: what a person would do, and what must be on the screen afterwards.
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Action, Devices, Screen } from './device.js';
import { exclusive, exists } from './project.js';
import type { Language } from './studio.js';

export type Step = Action | { op: 'see' | 'notSee'; text: string; part?: boolean };
export interface Flow { name: string; steps: Step[] }
export interface FlowResult { name: string; passed: boolean; seconds: number; failedStep?: number; problem?: string; visible?: string[] }

export const isCheck = (s: Step): s is Extract<Step, { op: 'see' | 'notSee' }> => s.op === 'see' || s.op === 'notSee';

/** The name under which the tests of an .aia file are kept. */
export function fileKey(full: string): string {
  const normal = process.platform === 'win32' ? full.toLowerCase() : full;
  return `file-${createHash('sha1').update(normal).digest('hex').slice(0, 16)}`;
}

export class FlowStore {
  constructor(private readonly dataDir: string) {}
  private file(id: string): string {
    if (!/^(\d+|file-[0-9a-f]{16})$/.test(id)) throw new Error('id must be a project id from list_projects.');
    return path.join(this.dataDir, 'tests', `${id}.json`);
  }

  async list(id: string): Promise<Flow[]> {
    const file = this.file(id);
    return await exists(file) ? JSON.parse(await fs.readFile(file, 'utf8')) as Flow[] : [];
  }

  /** Adds tests, replacing those with the same name. */
  save(id: string, flows: Flow[], remove: string[] = []): Promise<Flow[]> {
    const names = flows.map((f) => f.name);
    if (new Set(names).size !== names.length) throw new Error('Every test needs its own name.');
    for (const f of flows) if (!f.steps.some(isCheck)) throw new Error(`The test "${f.name}" checks nothing. Add a "see" or "notSee" step.`);
    const file = this.file(id);
    return exclusive(file, async () => {
      const old = await this.list(id);
      const unknown = remove.find((n) => !old.some((f) => f.name === n));
      if (unknown !== undefined) throw new Error(`There is no test "${unknown}". Tests: ${old.map((f) => f.name).join(', ') || 'none'}.`);
      // A replaced test keeps its place.
      const all = [...old.filter((f) => !remove.includes(f.name)).map((f) => flows.find((n) => n.name === f.name) ?? f),
        ...flows.filter((f) => remove.includes(f.name) || !old.some((o) => o.name === f.name))];
      await fs.mkdir(path.dirname(file), { recursive: true });
      await fs.writeFile(file, JSON.stringify(all, null, 1));
      return all;
    });
  }
}

/** A step in words, for the window that shows the test. */
export function describeStep(s: Step, language: Language): string {
  const zh = language === 'zh-TW';
  switch (s.op) {
    case 'tap': {
      const what = s.text !== undefined ? (zh ? `「${s.text}」` : `"${s.text}"`) : (zh ? `位置 (${s.x}, ${s.y})` : `position (${s.x}, ${s.y})`);
      return zh ? `點${s.nth ? `第 ${s.nth} 個` : ''}${what}` : `Tap ${what}${s.nth ? `, number ${s.nth}` : ''}`;
    }
    case 'type': return zh ? `輸入「${s.text}」` : `Type "${s.text}"`;
    case 'clear': return zh ? '清空輸入框' : 'Empty the text box';
    case 'key': return s.key === 'back' ? (zh ? '按返回鍵' : 'Press back') : (zh ? '按 Enter 鍵' : 'Press enter');
    case 'swipe': return zh ? `向${{ up: '上', down: '下', left: '左', right: '右' }[s.direction]}滑` : `Swipe ${s.direction}`;
    case 'wait': return zh ? `等 ${s.seconds} 秒` : `Wait ${s.seconds} s`;
    case 'see': return zh ? `確認畫面有「${s.text}」` : `Check that "${s.text}" is shown`;
    case 'notSee': return zh ? `確認畫面沒有「${s.text}」` : `Check that "${s.text}" is not shown`;
  }
}

/** The usual reasons in the user's language. Anything else stays as it is. */
export function describeProblem(result: FlowResult, flow: Flow, language: Language): string {
  const problem = result.problem ?? '';
  if (language === 'en') return problem;
  const step = flow.steps[(result.failedStep ?? 1) - 1];
  if (problem.startsWith('The app crashed')) return 'App 當掉了。';
  if (problem.startsWith('The app shows a runtime error')) return 'App 出現執行錯誤。';
  if (/^The app is not in front/.test(problem)) return 'App 被關掉，或被其他畫面蓋住了。';
  if (step && 'text' in step && /^".*" is not on the screen\./s.test(problem)) return `畫面上找不到「${step.text}」。`;
  if (step && 'text' in step && /^".*" is still on the screen\./s.test(problem)) return `「${step.text}」還在畫面上。`;
  return problem;
}

const texts = (screen: Screen) => screen.items.flatMap((t) => t.text ?? []);

/** Runs one test on an app that has just been started. `onStep` is told which step begins. */
export async function runFlow(devices: Devices, device: string, flow: Flow, options: { pause?: number; patience?: number; onStep?: (index: number) => Promise<void> } = {}): Promise<FlowResult> {
  const { pause = 0, patience = 8000, onStep } = options;
  const started = Date.now();
  const rest = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const result = (more: Omit<FlowResult, 'name' | 'seconds' | 'passed'> = {}): FlowResult => ({ name: flow.name, passed: !more.problem, seconds: Math.round((Date.now() - started) / 1000), ...more });
  const broken = (screen: Screen) => screen.crash ? `The app crashed: ${screen.crash}`
    : !screen.inFront ? 'The app is not in front any more.'
      : texts(screen).some((t) => /^(Runtime Error|執行錯誤|执行错误)/i.test(t)) ? 'The app shows a runtime error.' : undefined;
  let index = 0;
  try {
    for (const [i, step] of flow.steps.entries()) {
      index = i;
      await onStep?.(i);
      if (pause) await rest(pause);
      if (!isCheck(step)) {
        for (const end = Date.now() + patience; ; await rest(Math.min(300, patience))) {
          const missing = await devices.perform(step, device).then(() => undefined, (e: Error) => e);
          if (!missing) break;
          // The control may be about to appear.
          if (!/is not on the screen/.test(missing.message) || Date.now() > end) throw missing;
        }
        continue;
      }
      const found = (s: Screen) => texts(s).some((t) => step.part ? t.includes(step.text) : t === step.text);
      for (const end = Date.now() + patience; ; await rest(Math.min(300, patience))) {
        const screen = await devices.screen(device);
        const problem = broken(screen) ?? screen.note;
        // A busy screen can settle, but a crash is final.
        if (!problem && found(screen) === (step.op === 'see')) break;
        if ((problem && problem !== screen.note) || Date.now() > end) {
          return result({ failedStep: i + 1, problem: problem ?? (step.op === 'see' ? `"${step.text}" is not on the screen.` : `"${step.text}" is still on the screen.`), visible: texts(screen) });
        }
      }
    }
    const last = await devices.screen(device);
    const problem = broken(last);
    return problem ? result({ failedStep: flow.steps.length, problem, visible: texts(last) }) : result();
  } catch (e) {
    const screen = await devices.screen(device).catch(() => undefined);
    return result({ failedStep: index + 1, problem: (screen && broken(screen)) ?? (e as Error).message, ...screen && { visible: texts(screen) } });
  }
}
