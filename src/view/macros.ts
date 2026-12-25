import { finishRenderMath, loadMathJax, renderMath } from 'obsidian';

/** Obsidian's math library keeps every command that it has seen, for all notes. */
export async function defineMacros(source: string): Promise<void> {
  if (!source.trim()) return;
  await loadMathJax();
  renderMath(source, false);
  await finishRenderMath();
}
