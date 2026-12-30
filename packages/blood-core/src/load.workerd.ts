import flex from './core.wasm';
import shape from './shape.wasm';
import text from './text.wasm';

/**
 * Cloudflare Workers do not let code compile WebAssembly while it runs. There
 * a `.wasm` import is a module compiled when the Worker is deployed.
 */
export const loadFlexModule = () => Promise.resolve(flex);

export const loadShapeModule = () => Promise.resolve(shape);

export const loadTextModule = () => Promise.resolve(text);
