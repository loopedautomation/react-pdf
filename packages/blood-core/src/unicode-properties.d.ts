declare module 'unicode-properties' {
  export const getCategory: (codePoint: number) => string;
  export const getScript: (codePoint: number) => string;
  export const isDigit: (codePoint: number) => boolean;
  export const isMark: (codePoint: number) => boolean;
}
