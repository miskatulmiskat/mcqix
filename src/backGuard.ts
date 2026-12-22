// Internal-screen back handling: sub-screens (Memorizing, Question Bank,
// exam dialogs, book overlays) register an interceptor; the App shell's
// popstate handler runs them first so phone BACK walks step by step
// inside a section before leaving it.
const interceptors: Array<() => boolean> = [];
export function registerBackInterceptor(fn: () => boolean): () => void {
  interceptors.push(fn);
  return () => {
    const i = interceptors.indexOf(fn);
    if (i >= 0) interceptors.splice(i, 1);
  };
}
export function runBackInterceptors(): boolean {
  for (let i = interceptors.length - 1; i >= 0; i--) {
    if ((interceptors[i] as () => boolean)()) return true;
  }
  return false;
}
