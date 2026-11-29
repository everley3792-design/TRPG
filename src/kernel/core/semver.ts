/**
 * Minimal semantic-version parsing and range matching, sufficient for content
 * packs and mod manifests. Supported range syntax (space = AND, "||" = OR):
 *   1.2.3   =1.2.3   >1.2.3   >=1.2.3   <2.0.0   <=1.4.0   ^1.2.3   ~1.2.3   *
 * Pre-release tags are compared lexically after the numeric core.
 */
export interface SemVer { major: number; minor: number; patch: number; pre: string }

const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function parseSemver(v: string): SemVer | null {
  const m = SEMVER_RE.exec(v.trim());
  if (!m) return null;
  return { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? '' };
}

export function compareSemver(a: SemVer, b: SemVer): number {
  if (a.major !== b.major) return a.major - b.major;
  if (a.minor !== b.minor) return a.minor - b.minor;
  if (a.patch !== b.patch) return a.patch - b.patch;
  if (a.pre === b.pre) return 0;
  if (a.pre === '') return 1; // release > pre-release
  if (b.pre === '') return -1;
  return a.pre < b.pre ? -1 : 1;
}

function matchComparator(v: SemVer, comp: string): boolean {
  if (comp === '*' || comp === '') return true;
  const m = /^(\^|~|>=|<=|>|<|=)?(.+)$/.exec(comp);
  if (!m) return false;
  const op = m[1] ?? '=';
  const target = parseSemver(m[2] ?? '');
  if (!target) return false;
  const c = compareSemver(v, target);
  switch (op) {
    case '=': return c === 0;
    case '>': return c > 0;
    case '>=': return c >= 0;
    case '<': return c < 0;
    case '<=': return c <= 0;
    case '~': return c >= 0 && v.major === target.major && v.minor === target.minor;
    case '^':
      if (c < 0) return false;
      if (target.major > 0) return v.major === target.major;
      if (target.minor > 0) return v.major === 0 && v.minor === target.minor;
      return v.major === 0 && v.minor === 0 && v.patch === target.patch;
    default: return false;
  }
}

export function isValidRange(range: string): boolean {
  return range.split('||').every((alt) =>
    alt.trim().split(/\s+/).every((c) => c === '*' || c === '' || /^(\^|~|>=|<=|>|<|=)?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(c)),
  );
}

export function satisfies(version: string, range: string): boolean {
  const v = parseSemver(version);
  if (!v) return false;
  return range.split('||').some((alt) => alt.trim().split(/\s+/).every((c) => matchComparator(v, c)));
}
