// Loaded on the first block with a "$", so KaTeX stays out of the main bundle.
import 'katex/dist/katex.min.css'
export { default as remarkMath } from 'remark-math'
export { default as rehypeKatex } from 'rehype-katex'
