/**
 * Travel graph built from location definitions, plus shortest-path search.
 * Pure and immutable: built once per ContentRegistry and cached.
 */
import type { ContentRegistry } from '../../content/registry';
import type { LocationDef, TravelMode } from '../../content/schema';

export interface Edge { to: string; minutes: number; mode: TravelMode; fare: number; service?: [number, number] }

export interface Route {
  /** Locations after the origin, in travel order; the last is the destination. */
  hops: { to: string; minutes: number; mode: TravelMode; fare: number }[];
  minutes: number;
}

export class TravelGraph {
  private readonly adj = new Map<string, Edge[]>();
  readonly locations: ReadonlyMap<string, LocationDef>;

  constructor(defs: readonly LocationDef[]) {
    this.locations = new Map(defs.map((d) => [d.id, d]));
    const add = (from: string, e: Edge) => this.adj.set(from, [...(this.adj.get(from) ?? []), e]);
    for (const d of defs) {
      for (const c of d.connections) {
        const extra = { fare: c.fare ?? 0, ...(c.service ? { service: c.service } : {}) };
        add(d.id, { to: c.to, minutes: c.minutes, mode: c.mode, ...extra });
        if (c.bidirectional) add(c.to, { to: d.id, minutes: c.minutes, mode: c.mode, ...extra });
      }
    }
    for (const list of this.adj.values()) list.sort((a, b) => a.minutes - b.minutes || a.to.localeCompare(b.to));
  }

  edges(from: string): readonly Edge[] { return this.adj.get(from) ?? []; }

  /**
   * Cheapest route from `from` to `to` passing only through locations for which
   * `passable` is true (the destination must be passable too). Ties break by
   * location id, so routes are deterministic.
   */
  route(from: string, to: string, passable: (id: string) => boolean, usable: (e: Edge) => boolean = () => true): Route | null {
    if (from === to || !this.locations.has(to) || !passable(to)) return null;
    const dist = new Map<string, number>([[from, 0]]);
    const prev = new Map<string, { node: string; edge: Edge }>();
    const heap = new MinHeap();
    heap.push(0, from);
    while (heap.size) {
      const { cost, id } = heap.pop()!;
      if (cost > (dist.get(id) ?? Infinity)) continue;
      if (id === to) break;
      for (const e of this.edges(id)) {
        if (!passable(e.to) || !usable(e)) continue;
        const nd = cost + e.minutes;
        const old = dist.get(e.to);
        if (old === undefined || nd < old || (nd === old && id < prev.get(e.to)!.node)) {
          dist.set(e.to, nd);
          prev.set(e.to, { node: id, edge: e });
          heap.push(nd, e.to);
        }
      }
    }
    if (!prev.has(to)) return null;
    const hops: Route['hops'] = [];
    for (let cur = to; cur !== from; ) {
      const p = prev.get(cur)!;
      hops.unshift({ to: cur, minutes: p.edge.minutes, mode: p.edge.mode, fare: p.edge.fare });
      cur = p.node;
    }
    return { hops, minutes: dist.get(to)! };
  }
}

class MinHeap {
  private readonly items: { cost: number; id: string }[] = [];
  get size() { return this.items.length; }
  private less(a: { cost: number; id: string }, b: { cost: number; id: string }) { return a.cost < b.cost || (a.cost === b.cost && a.id < b.id); }
  push(cost: number, id: string) {
    const it = this.items;
    it.push({ cost, id });
    for (let i = it.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (!this.less(it[i]!, it[p]!)) break;
      [it[i], it[p]] = [it[p]!, it[i]!];
      i = p;
    }
  }
  pop() {
    const it = this.items;
    const top = it[0];
    const last = it.pop();
    if (it.length && last) {
      it[0] = last;
      for (let i = 0; ; ) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < it.length && this.less(it[l]!, it[m]!)) m = l;
        if (r < it.length && this.less(it[r]!, it[m]!)) m = r;
        if (m === i) break;
        [it[i], it[m]] = [it[m]!, it[i]!];
        i = m;
      }
    }
    return top;
  }
}

const cache = new WeakMap<ContentRegistry, TravelGraph>();
export function graphFor(content: ContentRegistry): TravelGraph {
  let g = cache.get(content);
  if (!g) cache.set(content, (g = new TravelGraph(content.list('location'))));
  return g;
}
