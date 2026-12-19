// Vite が注入する値はこのモジュール内だけで参照する。
declare const __APP_VERSION__: string

export const APP_VERSION: string = __APP_VERSION__
