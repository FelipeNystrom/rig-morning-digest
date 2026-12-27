import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DigestRow, ReadNight, RunStatus } from './types.js';

type Run = { at: string; job: string; owner: string | null; status: RunStatus; error?: string };
type Job = { row: DigestRow; firstTime: number; lastTime: number; errorTime: number };

function isRun(value: unknown): value is Run {
  if (typeof value !== 'object' || value === null) return false;
  const run = value as Record<string, unknown>;
  return typeof run.at === 'string'
    && typeof run.job === 'string' && run.job.length > 0
    && (typeof run.owner === 'string' || run.owner === null)
    && (run.status === 'ok' || run.status === 'retry' || run.status === 'fail')
    && (run.error === undefined || typeof run.error === 'string');
}

export const readNight: ReadNight = (runsDir, night) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(night)) return null;
  const date = new Date(night);
  if (!Number.isFinite(date.valueOf()) || !date.toISOString().startsWith(night)) return null;

  let source: string;
  try {
    source = readFileSync(join(runsDir, `${night}.jsonl`), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }

  const jobs = new Map<string, Job>();
  const counts = { ok: 0, retry: 0, fail: 0 };
  let badLines = 0;

  for (let start = 0; start < source.length;) {
    const newline = source.indexOf('\n', start);
    const end = newline === -1 ? source.length : newline;
    const line = source.slice(start, end);
    start = end + 1;

    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      badLines++;
      continue;
    }
    if (!isRun(value)) {
      badLines++;
      continue;
    }
    const time = Date.parse(value.at);
    if (!Number.isFinite(time)) {
      badLines++;
      continue;
    }

    const { at, job, owner, status, error } = value;
    counts[status]++;
    const existing = jobs.get(job);
    if (!existing) {
      jobs.set(job, {
        row: {
          job, owner, runs: 1, retries: Number(status === 'retry'), lastStatus: status,
          lastError: error ?? null, firstAt: at, lastAt: at, failed: status === 'fail',
        },
        firstTime: time,
        lastTime: time,
        errorTime: error === undefined ? -Infinity : time,
      });
      continue;
    }

    const { row } = existing;
    row.runs++;
    if (status === 'retry') row.retries++;
    if (status === 'fail') row.failed = true;
    if (time < existing.firstTime) {
      existing.firstTime = time;
      row.firstAt = at;
    }
    if (time >= existing.lastTime) {
      existing.lastTime = time;
      row.lastAt = at;
      row.lastStatus = status;
      row.owner = owner;
    }
    if (error !== undefined && time >= existing.errorTime) {
      existing.errorTime = time;
      row.lastError = error;
    }
  }

  const rows = Array.from(jobs.values(), ({ row }) => row);
  rows.sort((a, b) => a.job < b.job ? -1 : a.job > b.job ? 1 : 0);
  return { rows, counts, badLines };
};
