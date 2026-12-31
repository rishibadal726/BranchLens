// Highlight common tokens only. Keep every character as text, even in markup files.
const tokens =
  /(\/\/.*|#.*|-- .*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(\b(?:from|import|as|def|return|async|await|class|function|const|let|export|package|public|private|static|void|new|if|for|else|while|use|fn|pub|struct|func|SELECT|FROM|CREATE|TABLE|true|false|null|None|\d+)\b)|([\w-]+(?=:\s|:$|\())/g

export function CodeLine({ text }: { text: string }) {
  if (text.length > 1500) return <code>{text}</code>
  const parts = []
  let end = 0
  for (const match of text.matchAll(tokens)) {
    const kind = match[1] ? 'comment' : match[2] ? 'string' : match[3] ? 'keyword' : 'symbol'
    parts.push(
      text.slice(end, match.index),
      <i key={match.index} className={kind}>
        {match[0]}
      </i>,
    )
    end = match.index + match[0].length
  }
  return (
    <code>
      {parts}
      {text.slice(end)}
    </code>
  )
}
