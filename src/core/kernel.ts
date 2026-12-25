import Module, { type Manifold, type ManifoldToplevel } from 'manifold-3d';

export type { Manifold, ManifoldToplevel };

let kernel: Promise<ManifoldToplevel> | null = null;

/** Loads the Manifold kernel once. `locate` tells the browser build where the WASM file is. */
export function loadKernel(locate?: string): Promise<ManifoldToplevel> {
  kernel ??= Module(locate ? { locateFile: () => locate } : undefined).then((wasm) => {
    wasm.setup();
    return wasm;
  });
  // A failed download must not stay failed for good.
  kernel.catch(() => {
    kernel = null;
  });
  return kernel;
}
