/**
 * Brings a panel's map (TrailMap.astro) to life: the route draws itself, in CSS, once most of the map is
 * on screen (BW-3). The stage calls this for every panel it shows. With reduced motion, or without
 * JavaScript, the finished route is simply there.
 *
 * `data-state` on the figure: "waiting", "drawing" or "done".
 */
export function mountTrail(panel: HTMLElement, reduced: boolean): () => void {
  const figure = panel.querySelector<HTMLElement>('[data-trail]');
  if (!figure) return () => undefined;
  if (reduced) {
    figure.dataset.state = 'done';
    return () => undefined;
  }
  figure.dataset.state = 'waiting';
  const seen = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      figure.dataset.state = 'drawing';
      figure.querySelector('.end')?.addEventListener('animationend', () => (figure.dataset.state = 'done'), { once: true });
    },
    { threshold: 0.6 },
  );
  seen.observe(figure.querySelector('.frame') ?? figure);
  return () => seen.disconnect();
}
