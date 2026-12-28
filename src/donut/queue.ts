import { Job, jobFor, SliceId } from './slices';

export type FileResult =
  | { status: 'saved'; output: string; savedBytes: number }
  | { status: 'notSmaller' };

export interface Tally {
  total: number;
  done: number;
  saved: number;
  savedBytes: number;
  small: number;
  failed: string[];
  skipped: string[];
}

const empty = (): Tally => ({ total: 0, done: 0, saved: 0, savedBytes: 0, small: 0, failed: [], skipped: [] });

/** Something was written and nothing went wrong. */
export const isSuccess = (tally: Tally) => tally.saved > 0 && tally.failed.length === 0;

/** One file at a time; drops made while busy join the end. */
export function createQueue(
  process: (path: string, job: Job) => Promise<FileResult>,
  onChange: (tally: Tally, busy: boolean) => void
) {
  let tally = empty();
  let busy = false;
  let chain = Promise.resolve();
  let pending = 0;

  const emit = () => onChange({ ...tally, failed: [...tally.failed], skipped: [...tally.skipped] }, busy);

  async function run(path: string, job: Job) {
    try {
      const result = await process(path, job);
      if (result.status === 'saved') {
        tally.saved++;
        tally.savedBytes += result.savedBytes;
      } else {
        tally.small++;
      }
    } catch (e) {
      tally.failed.push(String(e));
    }
    tally.done++;
    busy = --pending > 0;
    emit();
  }

  return {
    add(slice: SliceId, paths: string[]) {
      if (!busy) tally = empty();
      for (const path of paths) {
        const job = jobFor(slice, path);
        if (!job) {
          tally.skipped.push(path.slice(path.lastIndexOf('/') + 1));
          continue;
        }
        tally.total++;
        pending++;
        busy = true;
        chain = chain.then(() => run(path, job));
      }
      emit();
    },
    idle: () => chain,
    /** Forget the counts once the result has been seen. */
    reset() {
      if (!busy) tally = empty();
    },
  };
}
