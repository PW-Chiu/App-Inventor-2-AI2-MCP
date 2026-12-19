// Runs an .aia file in the AI Companion without the App Inventor website, and keeps the app
// up to date while the file changes. The website does the same for projects in the account.
import { createHash } from 'node:crypto';
import { CompanionConnection, type Net } from './companion.js';
import type { Project, Problem } from './project.js';
import { screenYail } from './yail.js';

export class DirectSession {
  /** The screens the app has opened, the one shown last. */
  private readonly stack: string[] = ['Screen1'];
  private readonly sent = new Map<string, string>();
  private uploaded = false;
  private queue: Promise<unknown> = Promise.resolve();
  /** Errors the app reported while running, since the last look. */
  private readonly errors: string[] = [];

  private constructor(readonly file: string, private readonly connection: CompanionConnection, private project: Project) {
    connection.onValue((v) => {
      if (v.type === 'error') this.errors.push(v.value);
      // The app opened or closed a screen: give the Companion that screen, as the website does.
      else if (v.type === 'pushScreen') this.switch(() => this.stack.push((v as { screen?: string }).screen ?? 'Screen1'));
      else if (v.type === 'popScreen') this.switch(() => { if (this.stack.length > 1) this.stack.pop(); });
    });
  }

  /** Connects to the Companion that `enter` gives the code to, and shows Screen1 of the project. */
  static async start(file: string, project: Project, enter: (code: string) => Promise<void>, wait?: number, net?: Net): Promise<{ session: DirectSession; problems: Problem[] }> {
    const connection = await CompanionConnection.open(enter, net, wait);
    const session = new DirectSession(file, connection, project);
    try {
      return { session, problems: await session.load(project) };
    } catch (e) {
      await connection.close();
      throw e;
    }
  }

  get closed(): boolean {
    return this.connection.closed;
  }

  get screen(): string {
    return this.stack.at(-1)!;
  }

  /** Errors the app reported since the last call. */
  takeErrors(): string[] {
    return this.errors.splice(0);
  }

  /** Gives the Companion what changed in the project, and shows the current screen again. */
  update(project: Project): Promise<Problem[]> {
    return this.serial(() => this.load(project));
  }

  /**
   * Starts the app afresh on Screen1, which is much faster than a new connection. Returns undefined
   * if that is not possible, because the app is on another screen.
   */
  restart(): Promise<Problem[] | undefined> {
    return this.serial(async () => (this.stack.length > 1 ? undefined : this.show(this.project, 'Screen1')));
  }

  close(): Promise<void> {
    return this.connection.close();
  }

  private async load(project: Project): Promise<Problem[]> {
    this.project = project;
    const files = project.runtimeFiles().filter((f) => {
      const hash = createHash('sha1').update(f.data).digest('hex');
      if (this.sent.get(f.name) === hash) return false;
      this.sent.set(f.name, hash);
      return true;
    });
    if (files.length || !this.uploaded) await this.connection.upload(files, project.extensions());
    this.uploaded = true;
    if (!project.screens().includes(this.screen)) this.stack.splice(1);
    return this.show(project, this.screen);
  }

  private async show(project: Project, screen: string): Promise<Problem[]> {
    const yail = screenYail(screen, project.design(screen), project.blocks(screen), project.catalog);
    return (await this.connection.show(yail)).map((p) => ({ level: 'error', screen, message: `The AI Companion reports: ${p.message}`, ...p.blockId && { blockId: p.blockId } }));
  }

  private switch(change: () => void): void {
    void this.serial(async () => {
      change();
      const problems = await this.show(this.project, this.screen);
      for (const p of problems) this.errors.push(p.message);
    }).catch((e: unknown) => this.errors.push((e as Error).message));
  }

  private serial<T>(run: () => Promise<T>): Promise<T> {
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}
