import { describe, expect, it } from 'vitest';
import { composeMoon, moonAt } from '../src/scene/astro/moon';
import { LOOK } from '../src/scene/look';
import { createUniforms, setAurora, setMoon } from '../src/scene/shaders/uniforms';

// LS-1: the page's still has no moon or aurora. The live scene must start the same, or the switch shows.
describe('the moon and aurora arriving after the load', () => {
  const full = composeMoon(moonAt(new Date('2027-03-22T03:15:00Z')), 26, 206);

  it('starts with neither, nor any moonlight', () => {
    const u = createUniforms(LOOK);
    setMoon(u, full, 0);
    setAurora(u, 9, 0);
    expect([u.moonShown.value, u.moonlight.value, u.auroraGain.value]).toEqual([0, 0, 0]);
  });

  it('ends at their full strength, and passes half way', () => {
    const u = createUniforms(LOOK);
    setMoon(u, full);
    setAurora(u, 9);
    const [moon, light, aurora] = [u.moonShown.value, u.moonlight.value, u.auroraGain.value];
    expect(Math.min(moon, light, aurora)).toBeGreaterThan(0.9);
    setMoon(u, full, 0.5);
    setAurora(u, 9, 0.5);
    expect(u.moonlight.value).toBeCloseTo(light / 2);
    expect(u.auroraGain.value).toBeCloseTo(aurora / 2);
  });
});
