import React, {useEffect, useMemo, useState} from 'react';
import {Check, Copy, QrCode, Replace, Trash2} from 'lucide-react';
import {HandoffPayload} from '../types/tools';
import {copyTextToClipboard} from '../utils/formatters';

interface TextToolsProps {
  incomingText?: string | null;
  incomingFile?: File | null;
  onConsumeHandoff?: () => void;
  onHandoff: (payload: Omit<HandoffPayload, 'nonce'>) => void;
  onLogActivity: (summary: string) => void;
}

type TextMode = 'editor' | 'diff';

function splitWords(input: string): string[] {
  return input
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function toCamelCase(s: string): string {
  const words = splitWords(s);
  return words
    .map((w, i) =>
      i === 0 ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
    )
    .join('');
}

function toPascalCase(s: string): string {
  return splitWords(s)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join('');
}

function toTitleCase(s: string): string {
  return s.replace(/\w\S*/g, (txt) => txt.charAt(0).toUpperCase() + txt.slice(1).toLowerCase());
}

function toSentenceCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^\s*\w|[.!?]\s+\w)/g, (c) => c.toUpperCase());
}

function computeLineDiff(leftText: string, rightText: string) {
  const a = leftText.split(/\r?\n/);
  const b = rightText.split(/\r?\n/);
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({length: m + 1}, () => Array(n + 1).fill(0));

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: Array<{type: 'same' | 'removed' | 'added'; text: string}> = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      result.push({type: 'same', text: a[i]});
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({type: 'removed', text: a[i]});
      i++;
    } else {
      result.push({type: 'added', text: b[j]});
      j++;
    }
  }
  while (i < m) {
    result.push({type: 'removed', text: a[i++]});
  }
  while (j < n) {
    result.push({type: 'added', text: b[j++]});
  }
  return result;
}

export const TextTools: React.FC<TextToolsProps> = ({
  incomingText,
  incomingFile,
  onConsumeHandoff,
  onHandoff,
  onLogActivity,
}) => {
  const [mode, setMode] = useState<TextMode>('editor');
  const [text, setText] = useState(
    'Benchwork handles case conversion, regex replacement, JSON formatting, Base64 encoding, and line deduplication.\nBenchwork handles case conversion, regex replacement, JSON formatting, Base64 encoding, and line deduplication.\nTry transforming this text or switching to Diff Checker.',
  );
  const [findStr, setFindStr] = useState('');
  const [replaceStr, setReplaceStr] = useState('');
  const [useRegex, setUseRegex] = useState(false);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [copied, setCopied] = useState(false);

  // Diff mode state
  const [diffLeft, setDiffLeft] = useState(
    'port=3000\ncache_ttl=60\nfeature_search=false\nregion=us-west-1',
  );
  const [diffRight, setDiffRight] = useState(
    'port=3000\ncache_ttl=300\nfeature_search=true\nlog_level=info\nregion=us-west-1',
  );

  useEffect(() => {
    if (incomingText) {
      setMode('editor');
      setText(incomingText);
      onConsumeHandoff?.();
    }
  }, [incomingText, onConsumeHandoff]);

  useEffect(() => {
    if (incomingFile) {
      setMode('editor');
      incomingFile.text().then((content) => setText(content));
      onConsumeHandoff?.();
    }
  }, [incomingFile, onConsumeHandoff]);

  const stats = useMemo(() => {
    const chars = text.length;
    const charsNoSpaces = text.replace(/\s/g, '').length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    const lines = text === '' ? 0 : text.split(/\r?\n/).length;
    const sentences = text.trim() ? text.split(/[.!?]+/).filter((s) => s.trim()).length : 0;
    const bytes = new Blob([text]).size;
    const readMin = Math.max(1, Math.ceil(words / 220));
    return {chars, charsNoSpaces, words, lines, sentences, bytes, readMin};
  }, [text]);

  const matchCount = useMemo(() => {
    if (!findStr) return 0;
    try {
      const flags = caseSensitive ? 'g' : 'gi';
      const regex = useRegex
        ? new RegExp(findStr, flags)
        : new RegExp(findStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
      const matches = text.match(regex);
      return matches ? matches.length : 0;
    } catch {
      return -1;
    }
  }, [text, findStr, useRegex, caseSensitive]);

  const applyTransform = (label: string, fn: (current: string) => string) => {
    try {
      setStatusMsg('');
      const next = fn(text);
      setText(next);
      onLogActivity(`Text Tools: ${label}`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Transform failed');
    }
  };

  const handleReplaceAll = () => {
    if (!findStr) return;
    try {
      setStatusMsg('');
      const flags = caseSensitive ? 'g' : 'gi';
      const regex = useRegex
        ? new RegExp(findStr, flags)
        : new RegExp(findStr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags);
      const replaced = text.replace(regex, replaceStr);
      setText(replaced);
      setStatusMsg(`Replaced ${matchCount} match(es).`);
      onLogActivity(`Replaced ${matchCount} occurrence(s) in Text Tools`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Invalid regex pattern');
    }
  };

  const diffRows = useMemo(() => computeLineDiff(diffLeft, diffRight), [diffLeft, diffRight]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Text Tools</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Case transformers, line cleanup, developer encoders, regex replace, and side-by-side diff.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
          <button
            type="button"
            onClick={() => setMode('editor')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'editor'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Transform & Codecs
          </button>
          <button
            type="button"
            onClick={() => setMode('diff')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              mode === 'diff'
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Diff Checker
          </button>
        </div>
      </div>

      {mode === 'editor' ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          <div className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            {/* Live Stats Strip */}
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">{stats.words}</strong> words
                </span>
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">{stats.chars}</strong> chars
                </span>
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">{stats.lines}</strong> lines
                </span>
                <span>
                  <strong className="text-slate-900 dark:text-slate-100">{stats.bytes}</strong> bytes
                </span>
                <span>~{stats.readMin} min read</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!text.trim()}
                  onClick={() => onHandoff({target: 'qr-generator', text})}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  To QR
                </button>
                <button
                  type="button"
                  disabled={!text}
                  onClick={async () => {
                    const ok = await copyTextToClipboard(text);
                    if (ok) {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={() => setText('')}
                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg"
                  aria-label="Clear text"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={15}
              placeholder="Type or paste text, JSON, logs, or lists..."
              className="w-full p-3.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-500"
            />

            {/* Find & Replace */}
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <input
                  type="text"
                  value={findStr}
                  onChange={(e) => setFindStr(e.target.value)}
                  placeholder="Find text or regex..."
                  className="sm:col-span-5 px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <input
                  type="text"
                  value={replaceStr}
                  onChange={(e) => setReplaceStr(e.target.value)}
                  placeholder="Replace with..."
                  className="sm:col-span-5 px-3 py-1.5 text-xs font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
                <button
                  type="button"
                  disabled={!findStr || matchCount <= 0}
                  onClick={handleReplaceAll}
                  className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-40 whitespace-nowrap"
                >
                  <Replace className="w-3.5 h-3.5" />
                  Replace
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={useRegex}
                      onChange={(e) => setUseRegex(e.target.checked)}
                      className="rounded accent-blue-600"
                    />
                    Regex
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={caseSensitive}
                      onChange={(e) => setCaseSensitive(e.target.checked)}
                      className="rounded accent-blue-600"
                    />
                    Case sensitive
                  </label>
                </div>
                <span className="tabular-nums">
                  {findStr
                    ? matchCount < 0
                      ? 'Invalid regex'
                      : `${matchCount} match(es)`
                    : statusMsg}
                </span>
              </div>
            </div>

            {statusMsg && findStr === '' && (
              <div className="text-xs text-blue-600 dark:text-blue-400">{statusMsg}</div>
            )}
          </div>

          {/* Action Palette */}
          <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <div>
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
                Case Conversion
              </h2>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  ['UPPERCASE', (s: string) => s.toUpperCase()],
                  ['lowercase', (s: string) => s.toLowerCase()],
                  ['Title Case', toTitleCase],
                  ['Sentence case', toSentenceCase],
                  ['camelCase', toCamelCase],
                  ['PascalCase', toPascalCase],
                  ['snake_case', (s: string) => splitWords(s).join('_').toLowerCase()],
                  ['kebab-case', (s: string) => splitWords(s).join('-').toLowerCase()],
                ].map(([label, fn]) => (
                  <button
                    key={label as string}
                    type="button"
                    onClick={() => applyTransform(label as string, fn as (s: string) => string)}
                    className="px-2.5 py-1.5 text-xs font-medium text-left border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    {label as string}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
                Line Operations
              </h2>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  [
                    'Sort A → Z',
                    (s: string) => s.split(/\r?\n/).sort((a, b) => a.localeCompare(b)).join('\n'),
                  ],
                  [
                    'Sort Z → A',
                    (s: string) => s.split(/\r?\n/).sort((a, b) => b.localeCompare(a)).join('\n'),
                  ],
                  [
                    'Deduplicate',
                    (s: string) => Array.from(new Set(s.split(/\r?\n/))).join('\n'),
                  ],
                  [
                    'Remove Empty',
                    (s: string) =>
                      s
                        .split(/\r?\n/)
                        .filter((l) => l.trim() !== '')
                        .join('\n'),
                  ],
                  [
                    'Trim Lines',
                    (s: string) =>
                      s
                        .split(/\r?\n/)
                        .map((l) => l.trim())
                        .join('\n'),
                  ],
                  [
                    'Number Lines',
                    (s: string) =>
                      s
                        .split(/\r?\n/)
                        .map((l, i) => `${i + 1}. ${l}`)
                        .join('\n'),
                  ],
                  ['Reverse Lines', (s: string) => s.split(/\r?\n/).reverse().join('\n')],
                  ['Join Single Line', (s: string) => s.replace(/\s*\r?\n+\s*/g, ' ').trim()],
                ].map(([label, fn]) => (
                  <button
                    key={label as string}
                    type="button"
                    onClick={() => applyTransform(label as string, fn as (s: string) => string)}
                    className="px-2.5 py-1.5 text-xs font-medium text-left border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    {label as string}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
              <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2.5">
                Developer Codecs
              </h2>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  ['Format JSON', (s: string) => JSON.stringify(JSON.parse(s), null, 2)],
                  ['Minify JSON', (s: string) => JSON.stringify(JSON.parse(s))],
                  [
                    'Base64 Encode',
                    (s: string) => {
                      const bytes = new TextEncoder().encode(s);
                      return btoa(String.fromCharCode(...bytes));
                    },
                  ],
                  [
                    'Base64 Decode',
                    (s: string) => {
                      const bin = atob(s.trim());
                      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
                      return new TextDecoder().decode(bytes);
                    },
                  ],
                  ['URL Encode', (s: string) => encodeURIComponent(s)],
                  ['URL Decode', (s: string) => decodeURIComponent(s)],
                  [
                    'Slugify',
                    (s: string) =>
                      s
                        .toLowerCase()
                        .trim()
                        .replace(/[^a-z0-9\s-]/g, '')
                        .replace(/[\s_-]+/g, '-'),
                  ],
                  [
                    'Extract Emails',
                    (s: string) =>
                      (s.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) ?? []).join(
                        '\n',
                      ),
                  ],
                ].map(([label, fn]) => (
                  <button
                    key={label as string}
                    type="button"
                    onClick={() => applyTransform(label as string, fn as (s: string) => string)}
                    className="px-2.5 py-1.5 text-xs font-medium text-left border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                  >
                    {label as string}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Original Text
              </label>
              <textarea
                value={diffLeft}
                onChange={(e) => setDiffLeft(e.target.value)}
                rows={9}
                className="w-full p-3 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Modified Text
              </label>
              <textarea
                value={diffRight}
                onChange={(e) => setDiffRight(e.target.value)}
                rows={9}
                className="w-full p-3 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>Line-by-Line Diff</span>
              <span className="tabular-nums text-slate-500">
                +{diffRows.filter((r) => r.type === 'added').length} added · -
                {diffRows.filter((r) => r.type === 'removed').length} removed
              </span>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono text-xs max-h-80 overflow-y-auto">
              {diffRows.map((row, idx) => (
                <div
                  key={idx}
                  className={`px-3.5 py-1.5 flex items-start gap-3 ${
                    row.type === 'added'
                      ? 'bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                      : row.type === 'removed'
                        ? 'bg-red-50/80 dark:bg-red-950/40 text-red-900 dark:text-red-200'
                        : 'text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span className="w-4 shrink-0 font-semibold select-none">
                    {row.type === 'added' ? '+' : row.type === 'removed' ? '-' : ' '}
                  </span>
                  <span className="whitespace-pre-wrap break-all">{row.text || ' '}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
