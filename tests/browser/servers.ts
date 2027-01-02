/**
 * Two studios of their own for the browser tests, serving the build in `.next`:
 * a public one, which keeps projects in the browser and writes nothing to disk,
 * and a personal one, for what a public studio does not offer. Neither is given
 * a database, so nobody's saved projects are read or changed.
 *
 * The build is the one `./start.sh --prod` serves. One older than the code would
 * test yesterday's studio and pass, so it is refused.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    publicStudio: string;
    personalStudio: string;
  }
}

const PORTS = { public: 3021, personal: 3022 };
const READY_MS = 30_000;

function newest(dir: string): number {
  return Math.max(0, ...readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile() && !entry.name.endsWith('.test.ts'))
    .map(entry => statSync(path.join(entry.parentPath, entry.name)).mtimeMs));
}

function checkBuild() {
  const built = statSync('.next/BUILD_ID', { throwIfNoEntry: false })?.mtimeMs;
  if (!built) throw new Error('No build to test. Run `npm run build` first.');
  if (newest('src') > built) throw new Error('The build is older than the code in src/. Run `npm run build` first.');
}

async function answers(url: string): Promise<boolean> {
  return fetch(url).then(res => res.ok, () => false);
}

/** `url` once the studio there answers, asked again every fifth of a second for as long as `waiting`. */
async function ready(url: string, waiting: () => boolean): Promise<string> {
  if (await answers(`${url}/api/studio`)) return url;
  if (!waiting()) throw new Error(`The studio did not start on ${url}.`);
  await new Promise(resolve => setTimeout(resolve, 200));
  return ready(url, waiting);
}

async function serve(mode: keyof typeof PORTS, running: ChildProcess[]): Promise<string> {
  const url = `http://127.0.0.1:${PORTS[mode]}`;
  if (await answers(`${url}/api/studio`)) throw new Error(`Port ${PORTS[mode]} is already in use.`);
  const server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', String(PORTS[mode])], {
    // Empty rather than unset: an unset one would be filled in from .env.local.
    env: { ...process.env, NODE_ENV: 'production', STUDIO_MODE: mode, DATABASE_URL: '', STUDIO_TOKEN: '' },
    stdio: 'ignore',
  });
  running.push(server);
  const until = Date.now() + READY_MS;
  return ready(url, () => Date.now() < until && server.exitCode === null);
}

export default async function setup(project: TestProject) {
  checkBuild();
  const running: ChildProcess[] = [];
  const stop = () => { for (const server of running) server.kill(); };
  try {
    const [open, own] = await Promise.all([serve('public', running), serve('personal', running)]);
    project.provide('publicStudio', open);
    project.provide('personalStudio', own);
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}
