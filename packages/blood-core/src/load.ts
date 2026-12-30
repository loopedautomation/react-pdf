import flex from './wasm';
import shape from './shapeWasm';
import text from './textWasm';

const compile = (base64: string): Promise<WebAssembly.Module> => {
  const text = atob(base64);
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
  return WebAssembly.compile(bytes);
};

/** Compile the embedded cores. Cloudflare Workers use load.workerd.ts instead. */
export const loadFlexModule = () => compile(flex);

export const loadShapeModule = () => compile(shape);

export const loadTextModule = () => compile(text);
