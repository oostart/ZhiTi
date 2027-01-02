import katex from 'katex'
import 'katex/contrib/mhchem'

export function renderLatex(source: string, displayMode: boolean, throwOnError = true): string {
  return katex.renderToString(source, { displayMode, throwOnError, strict: 'ignore', trust: false })
}

export function isValidLatex(latex: string, display: boolean): boolean {
  try {
    renderLatex(latex, display)
    return true
  } catch {
    return false
  }
}
