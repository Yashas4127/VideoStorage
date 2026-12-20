import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

const TOKEN = /(\/\/.*|#[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b(?:async|await|const|let|var|function|return|throw|new|import|from|export|default|if|else|try|catch|for|of|true|false|null|undefined|class|extends|this|typeof|interface|type)\b|\b\d+(?:\.\d+)?\b)/g;

function renderCode(code: string) {
  return code.split(TOKEN).map((token, index) => {
    if (!token) return null;
    let className = '';
    if (/^(\/\/|#)/.test(token)) className = 'docs-token-comment';
    else if (/^["'`]/.test(token)) className = 'docs-token-string';
    else if (/^\d/.test(token)) className = 'docs-token-number';
    else if (/^(async|await|const|let|var|function|return|throw|new|import|from|export|default|if|else|try|catch|for|of|true|false|null|undefined|class|extends|this|typeof|interface|type)$/.test(token)) className = 'docs-token-keyword';
    return className
      ? <span className={className} key={index}>{token}</span>
      : <span key={index}>{token}</span>;
  });
}

export function CodeBlock({ code, language = 'text', label }: { code: string; language?: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setCopyError(false);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopyError(true);
      setCopied(false);
    }
  }

  return (
    <div className="docs-code">
      <div className="docs-code-header">
        <div className="docs-code-label">
          <span className="docs-code-language">{language}</span>
          {label && <span>{label}</span>}
        </div>
        <button className="docs-copy-button" onClick={copyCode} type="button" aria-label="Copy code">
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copyError ? 'Copy failed' : copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre><code>{renderCode(code)}</code></pre>
    </div>
  );
}
