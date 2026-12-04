// Runtime initializer for the design-taste-frontend kit scripts in /public/assets.
// Uses new Function('u', 'return import(u)') so Vite dev server does not intercept
// /assets/* with ?import and inject an error overlay.

const runtimeImport = new Function('u', 'return import(u)') as (path: string) => Promise<any>;

export async function initTasteKit(): Promise<() => void> {
  let cancelled = false;
  let momentsMod: any = null;

  try {
    const [sys, motion, layout, dg] = await Promise.all([
      runtimeImport('/assets/system.js'),
      runtimeImport('/assets/motion/motion.js'),
      runtimeImport('/assets/layout/layout.js'),
      runtimeImport('/assets/diagrams/diagram.js'),
    ]);

    if (cancelled) return () => {};

    if (sys?.default?.init) {
      sys.default.init();
    }
    if (motion?.default?.init) {
      motion.default.init();
    }
    if (layout?.default?.init) {
      layout.default.init();
    }
    if (dg?.default?.auto) {
      dg.default.auto(document);
    }

    if (document.querySelector('[data-moment]')) {
      momentsMod = await runtimeImport('/assets/moments/moments.js');
      if (!cancelled && momentsMod?.mountAll) {
        await momentsMod.mountAll(document);
      }
    }
  } catch (err) {
    console.warn('tasteKit init:', err);
  }

  return () => {
    cancelled = true;
    try {
      momentsMod?.unmountAll?.(document);
    } catch {
      // ignore unmount errors on navigation
    }
  };
}
