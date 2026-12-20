import { useState } from 'react';
import { ExternalLink, GitBranch, Package } from 'lucide-react';
import { CodeBlock } from './CodeBlock';

type InstallTab = 'npm' | 'github';
const GITHUB_URL = 'https://github.com/Yashas4127/ourcloud-sdk';

export function InstallationTabs() {
  const [activeTab, setActiveTab] = useState<InstallTab>('npm');

  return (
    <div className="docs-install-card">
      <div className="docs-tabs" role="tablist" aria-label="SDK installation method">
        <button
          id="docs-tab-npm"
          className={`docs-tab${activeTab === 'npm' ? ' docs-tab-active' : ''}`}
          role="tab"
          aria-selected={activeTab === 'npm'}
          aria-controls="docs-panel-npm"
          onClick={() => setActiveTab('npm')}
          type="button"
        >
          <Package size={16} /> npm Registry
        </button>
        <button
          id="docs-tab-github"
          className={`docs-tab${activeTab === 'github' ? ' docs-tab-active' : ''}`}
          role="tab"
          aria-selected={activeTab === 'github'}
          aria-controls="docs-panel-github"
          onClick={() => setActiveTab('github')}
          type="button"
        >
          <GitBranch size={16} /> GitHub source
        </button>
      </div>
      {activeTab === 'npm' ? (
        <div className="docs-install-panel" id="docs-panel-npm" role="tabpanel" aria-labelledby="docs-tab-npm">
          <div className="docs-coming-soon"><span className="docs-coming-dot" /> Coming Soon</div>
          <h3>Not published to the npm registry</h3>
          <p>The source package is <code>ourcloud-sdk@1.0.0</code>, but a public registry release is not available yet.</p>
          <div className="docs-version-badge">Source version <strong>1.0.0</strong> · Registry: unpublished</div>
          <CodeBlock language="bash" label="Coming soon — not installable today" code="npm install ourcloud-sdk" />
          <p className="docs-install-note">Use the GitHub source option to install and link the package today.</p>
          <div className="docs-install-import">
            <strong>Imports after installation</strong>
            <CodeBlock
              language="javascript"
              code={"import { createSignature, createUploadUrl, newPublicId } from 'ourcloud-sdk';"}
            />
          </div>
        </div>
      ) : (
        <div className="docs-install-panel" id="docs-panel-github" role="tabpanel" aria-labelledby="docs-tab-github">
          <div className="docs-version-badge">Source version <strong>1.0.0</strong></div>
          <h3>Install from the GitHub source</h3>
          <p>Install the SDK package directly into your independent Node.js backend project.</p>
          <CodeBlock
            language="bash"
            label="In your Node.js project"
            code="npm install github:Yashas4127/ourcloud-sdk"
          />
          <a className="docs-github-link" href={GITHUB_URL} target="_blank" rel="noreferrer">
            View on GitHub <ExternalLink size={14} />
          </a>
          <div className="docs-install-import">
            <strong>ES module imports</strong>
            <CodeBlock
              language="javascript"
              code={"import { createSignature, createUploadUrl, newPublicId } from 'ourcloud-sdk';"}
            />
          </div>
          <p className="docs-install-note">The package uses ES modules and Node.js built-in <code>node:crypto</code>. Do not bundle these SDK imports into browser code.</p>
        </div>
      )}
    </div>
  );
}
