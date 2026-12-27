import { describe, expect, it } from 'vitest';
import { cleanPath, route, startRoute, type RouteEvent, type RouteState } from '../src/sky/router';
import { Glide, GLIDE_FADE_SECONDS, GLIDE_SECONDS } from '../src/sky/glide';

const A = '/research/formality-bias';
const B = '/projects/thing';

/** Runs events in order, collecting every effect. */
function run(s: RouteState, ...events: RouteEvent[]) {
  const effects = [];
  for (const e of events) {
    const r = route(s, e);
    s = r.state;
    effects.push(...r.effects);
  }
  return { state: s, effects };
}

describe('sky router (SN-3, SN-4, PG-3)', () => {
  const sky = startRoute('/sky', null, 'sky');

  it('opening a star from the sky pushes its URL and shows its panel', () => {
    const { state, effects } = run(sky, { type: 'open', href: A });
    expect(effects).toEqual([{ type: 'show', href: A }, { type: 'push', url: A }]);
    expect(state).toMatchObject({ path: A, open: A, pushed: true });
  });

  it('opening another star while one is open swaps the panel without a new entry', () => {
    const { state, effects } = run(sky, { type: 'open', href: A }, { type: 'open', href: B });
    expect(effects.slice(2)).toEqual([{ type: 'show', href: B }, { type: 'replace', url: B }]);
    expect(state).toMatchObject({ path: B, open: B, pushed: true });
  });

  it('opening the open star again does nothing', () => {
    expect(run(sky, { type: 'open', href: A }, { type: 'open', href: A }).effects).toHaveLength(2);
  });

  it('close (or Esc) after opening goes back; Back then has nothing more to do', () => {
    const { state, effects } = run(sky, { type: 'open', href: A }, { type: 'close' }, { type: 'pop', path: '/sky', target: null, pushed: false });
    expect(effects.slice(2)).toEqual([{ type: 'hide' }, { type: 'back' }]);
    expect(state).toMatchObject({ path: '/sky', open: null });
  });

  it('close on a direct visit replaces the URL with /sky', () => {
    const { state, effects } = run(startRoute(A, A, 'sky'), { type: 'close' });
    expect(effects).toEqual([{ type: 'hide' }, { type: 'replace', url: '/sky' }]);
    expect(state).toMatchObject({ path: '/sky', open: null, pushed: false });
  });

  it('a direct visit, then another star: replace, and close still replaces', () => {
    const { effects } = run(startRoute(A, A, 'sky'), { type: 'open', href: B }, { type: 'close' });
    expect(effects).toEqual([{ type: 'show', href: B }, { type: 'replace', url: B }, { type: 'hide' }, { type: 'replace', url: '/sky' }]);
  });

  it('close with nothing open does nothing', () => {
    expect(run(sky, { type: 'close' }).effects).toEqual([]);
  });

  it('Back from an open panel hides it; Forward shows it again', () => {
    const opened = run(sky, { type: 'open', href: A }).state;
    const back = run(opened, { type: 'pop', path: '/sky', target: null, pushed: false });
    expect(back.effects).toEqual([{ type: 'hide' }]);
    const forward = run(back.state, { type: 'pop', path: A, target: A, pushed: true });
    expect(forward.effects).toEqual([{ type: 'show', href: A }]);
    expect(forward.state).toMatchObject({ open: A, pushed: true });
  });

  it('looking up and down replaces / and /sky', () => {
    const ground = startRoute('/night', null, 'ground');
    const up = run(ground, { type: 'arrive', place: 'sky' });
    expect(up.effects).toEqual([{ type: 'replace', url: '/sky' }]);
    const down = run(up.state, { type: 'down' }, { type: 'arrive', place: 'ground' });
    expect(down.effects).toEqual([{ type: 'fall' }, { type: 'replace', url: '/night' }]);
    expect(down.state).toMatchObject({ path: '/night', place: 'ground' });
  });

  it('looking down with a panel open closes it and goes to the ground', () => {
    const { state, effects } = run(sky, { type: 'open', href: A }, { type: 'down' }, { type: 'arrive', place: 'ground' });
    expect(effects.slice(2)).toEqual([{ type: 'hide' }, { type: 'replace', url: '/night' }, { type: 'fall' }]);
    expect(state).toMatchObject({ path: '/night', open: null, pushed: false, place: 'ground' });
  });

  it('opening from the ground (the menu, SW-1) pushes, shows and looks up', () => {
    const { state, effects } = run(startRoute('/night', null, 'ground'), { type: 'open', href: A });
    expect(effects).toEqual([{ type: 'show', href: A }, { type: 'push', url: A }, { type: 'rise' }]);
    expect(state).toMatchObject({ path: A, open: A, pushed: true });
    // Arriving in the sky keeps the page's URL; Back closes it and looks down again.
    const up = run(state, { type: 'arrive', place: 'sky' });
    expect(up.effects).toEqual([]);
    const back = run(up.state, { type: 'pop', path: '/night', target: null, pushed: false });
    expect(back.effects).toEqual([{ type: 'hide' }, { type: 'fall' }]);
  });

  it('Back to an item from the ground looks up and opens it', () => {
    const { effects } = run(startRoute('/night', null, 'ground'), { type: 'pop', path: A, target: A, pushed: true });
    expect(effects).toEqual([{ type: 'show', href: A }, { type: 'rise' }]);
  });

  it('cleans trailing slashes', () => {
    expect(cleanPath('/research/x/')).toBe('/research/x');
    expect(cleanPath('/')).toBe('/');
  });
});

describe('glide (SN-3)', () => {
  const steps = (g: Glide, seconds: number) => {
    for (let t = 0; t < seconds; t += 1 / 60) g.step(1 / 60);
  };

  it('flies straight in to a star over GLIDE_SECONDS, then out', () => {
    const g = new Glide(false);
    g.to({ u: 0.2, v: 0.3, zoom: 1 });
    expect(g.focus).toEqual({ u: 0.2, v: 0.3, zoom: 0 });
    steps(g, GLIDE_SECONDS / 2);
    expect(g.focus.zoom).toBeGreaterThan(0.3);
    expect(g.focus.zoom).toBeLessThan(0.7);
    steps(g, GLIDE_SECONDS);
    expect(g.focus).toEqual({ u: 0.2, v: 0.3, zoom: 1 });
    expect(g.moving).toBe(false);
    g.home();
    steps(g, GLIDE_SECONDS + 0.1);
    expect(g.focus).toEqual({ u: 0.2, v: 0.3, zoom: 0 });
  });

  it('a new target mid-glide starts from where the view is', () => {
    const g = new Glide(false);
    g.to({ u: 0.2, v: 0.3, zoom: 1 });
    steps(g, GLIDE_SECONDS / 2);
    const mid = g.focus.zoom;
    g.home();
    g.step(1 / 60);
    expect(Math.abs(g.focus.zoom - mid)).toBeLessThan(0.02);
  });

  it('with reduced motion it cuts under a fade, never gliding', () => {
    const g = new Glide(true, { u: 0.2, v: 0.3, zoom: 1 });
    g.to({ u: 0.7, v: 0.6, zoom: 1 });
    steps(g, GLIDE_FADE_SECONDS * 0.9);
    expect(g.focus).toEqual({ u: 0.2, v: 0.3, zoom: 1 });
    expect(g.curtain).toBeGreaterThan(0.8);
    steps(g, GLIDE_FADE_SECONDS * 0.2);
    expect(g.focus).toEqual({ u: 0.7, v: 0.6, zoom: 1 });
    steps(g, GLIDE_FADE_SECONDS);
    expect(g.curtain).toBe(0);
    expect(g.moving).toBe(false);
  });
});
