export function LessonText({ text, className, id }: { text: string; className?: string; id?: string }) {
  const sections = text.split(/^```tree[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?=\r?$)/gm)
  return (
    <div id={id} className={className}>
      {sections.map((section, index) => index % 2 === 1 ? (
        <pre key={index} className="my-2 overflow-x-auto rounded-md border bg-muted/30 px-4 py-3 font-mono text-sm leading-5 whitespace-pre">
          {section}
        </pre>
      ) : section.trim() ? (
        <p key={index} className="whitespace-pre-line">{section.trim()}</p>
      ) : null)}
    </div>
  )
}
