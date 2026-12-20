export type CodeExample = {
  type: 'code';
  language: string;
  label?: string;
  code: string;
};

export type DocBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'callout'; tone: 'info' | 'warning' | 'success'; title: string; text: string }
  | CodeExample
  | { type: 'endpoints'; items: { method: string; path: string; auth: string; description: string }[] };

export type DocPage = {
  id: string;
  title: string;
  group: string;
  description: string;
  keywords: string[];
  sections: { id: string; title: string; blocks: DocBlock[] }[];
};

export const docsPages: DocPage[] = [
  {
    id: 'introduction',
    title: 'Introduction',
    group: 'Documentation',
    description: 'OurCloud is a self-hosted platform for storing, processing, and streaming video.',
    keywords: ['overview', 'OurCloud', 'video', 'SDK', 'Gateway'],
    sections: [
      {
        id: 'what-is-ourcloud',
        title: 'What is OurCloud?',
        blocks: [
          { type: 'paragraph', text: 'OurCloud gives your application a Gateway API for managing accounts and storing video. Its backend coordinates storage nodes and processing workers; videos that reach READY can be streamed using public HLS playback.' },
          { type: 'paragraph', text: 'The Node.js SDK provides helpers to create signed upload URLs and public IDs. Your application backend keeps the API secret private; the browser uploads using the short-lived signed URL.' },
          { type: 'callout', tone: 'info', title: 'Current implementation', text: 'The signed upload endpoint now records the uploaded object and queues the existing video-processing worker. Use the Quick Start to follow this supported path.' },
        ],
      },
    ],
  },
  {
    id: 'quick-start',
    title: 'Quick Start',
    group: 'Documentation',
    description: 'Create credentials, install the SDK, and upload your first video through OurCloud.',
    keywords: ['signup', 'register', 'key', 'credential', 'install', 'upload', 'first video'],
    sections: [
      {
        id: 'account-and-key',
        title: '1. Create your account and upload key',
        blocks: [
          { type: 'paragraph', text: 'Create an account from the OurCloud dashboard. Cloud names must contain 3–30 lowercase letters, numbers, or hyphens; passwords must be at least 8 characters. Open API keys, create an upload key, and save its apiSecret immediately—the secret is shown only once.' },
          { type: 'callout', tone: 'warning', title: 'Keep credentials on your server', text: 'Never include apiSecret in browser code or a VITE_ variable. Use an upload-role key and revoke it if compromised.' },
        ],
      },
      {
        id: 'install-and-configure',
        title: '2. Install and configure',
        blocks: [
          { type: 'code', language: 'bash', label: 'In your Node.js backend project', code: 'npm install express github:Yashas4127/ourcloud-sdk' },
          { type: 'code', language: 'dotenv', label: '.env', code: 'PORT=4000\nOURCLOUD_GATEWAY_URL=http://localhost:3000\nOURCLOUD_CLOUD_NAME=your-cloud-name\nOURCLOUD_API_KEY=ak_replace_me\nOURCLOUD_API_SECRET=sk_replace_me' },
          { type: 'paragraph', text: 'For production, set OURCLOUD_GATEWAY_URL to your HTTPS Gateway origin. The SDK uses that value and does not assume localhost.' },
        ],
      },
      {
        id: 'backend-url',
        title: '3. Create a signed URL on your backend',
        blocks: [
          { type: 'code', language: 'javascript', label: 'server.js', code: "import express from 'express';\nimport { createUploadUrl, newPublicId } from 'ourcloud-sdk';\n\nconst app = express();\napp.use(express.json());\n\napp.post('/api/upload-url', (req, res) => {\n  const maxBytes = Number(req.body?.maxBytes);\n  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {\n    return res.status(400).json({ error: 'maxBytes must be a positive integer' });\n  }\n  const signedUploadUrl = createUploadUrl({\n    gatewayUrl: process.env.OURCLOUD_GATEWAY_URL,\n    cloudName: process.env.OURCLOUD_CLOUD_NAME,\n    apiKey: process.env.OURCLOUD_API_KEY,\n    apiSecret: process.env.OURCLOUD_API_SECRET,\n    publicId: newPublicId(),\n    maxBytes,\n  });\n  res.json({ signedUploadUrl });\n});\n\napp.listen(Number(process.env.PORT || 4000));" },
          { type: 'paragraph', text: 'Protect this URL-issuing route with your own application login, HTTPS, and upload limits. The default signed URL expires after 3600 seconds.' },
        ],
      },
      {
        id: 'browser-upload',
        title: '4. Upload from your frontend',
        blocks: [
          { type: 'code', language: 'javascript', label: 'Browser code', code: "const { signedUploadUrl } = await fetch('/api/upload-url', {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({ maxBytes: file.size }),\n}).then(async (response) => {\n  const data = await response.json();\n  if (!response.ok) throw new Error(data.error || 'Could not create URL');\n  return data;\n});\n\nconst started = await fetch(signedUploadUrl, {\n  method: 'POST',\n  headers: { 'Content-Type': 'application/json' },\n  body: JSON.stringify({ totalSize: file.size }),\n});\nif (!started.ok) throw new Error(await started.text());\n\nconst stored = await fetch(signedUploadUrl, { method: 'PUT', body: file });\nif (!stored.ok) throw new Error(await stored.text());\nconsole.log(await stored.json());" },
          { type: 'paragraph', text: 'The Gateway returns HTTP 201 and a JSON response with publicId, a confirmed node, size, SHA-256, and status UPLOADED. The Gateway stores the upload as a single chunk and queues processing.' },
        ],
      },
      {
        id: 'verify',
        title: '5. Verify processing and playback',
        blocks: [
          { type: 'paragraph', text: 'Open Videos in your OurCloud dashboard and wait for the status to change from UPLOADED to PROCESSING and then READY. Once READY, play the video from its public HLS master URL: /play/{cloudName}/{publicId}/master.m3u8.' },
          { type: 'callout', tone: 'info', title: 'Troubleshooting', text: 'A 401 indicates an expired URL or inactive/mismatched key; generate a new URL. A 403 means the key lacks upload permission. A 413 means maxBytes is too low. A 503 indicates fewer than two storage nodes are alive; check the Gateway and storage-node health before retrying.' },
        ],
      },
    ],
  },
  {
    id: 'sdk-installation',
    title: 'SDK Installation',
    group: 'Documentation',
    description: 'Install the standalone Node.js SDK from GitHub; npm registry publishing is coming soon.',
    keywords: ['npm', 'github', 'install', 'version', 'package'],
    sections: [
      {
        id: 'install',
        title: 'Install the OurCloud SDK',
        blocks: [
          { type: 'paragraph', text: 'The SDK package is named ourcloud-sdk and the current source version is 1.0.0. Use the GitHub installation tab to install it directly into an independent Node.js application.' },
          { type: 'callout', tone: 'warning', title: 'npm registry package is not published', text: 'The npm Registry option is marked Coming Soon. The GitHub install command is currently available.' },
        ],
      },
      {
        id: 'exports',
        title: 'Imports and runtime',
        blocks: [
          { type: 'code', language: 'javascript', label: 'Available named exports', code: "import { createSignature, createUploadUrl, newPublicId } from 'ourcloud-sdk';" },
          { type: 'list', items: ['createSignature(params, apiSecret) returns a hexadecimal HMAC-SHA256 signature.', 'createUploadUrl({ gatewayUrl, cloudName, apiKey, apiSecret, publicId, maxBytes, expiresInSeconds = 3600 }) returns a signed URL string.', "newPublicId(prefix = 'vid') returns a random public ID string.", 'SDK runtime is Node.js and uses the built-in node:crypto module; do not import it into browser code.'] },
        ],
      },
    ],
  },
];

export const docsPageById = new Map(docsPages.map((page) => [page.id, page]));
