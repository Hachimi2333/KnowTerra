import katex from 'katex'
import 'katex/dist/katex.min.css'

export default function Formula({ latex }: { latex: string }) {
  const html = katex.renderToString(latex, {
    displayMode: true, throwOnError: false, trust: false, maxSize: 12, maxExpand: 250,
  })
  return <div className="lesson-formula" dangerouslySetInnerHTML={{ __html: html }} />
}
