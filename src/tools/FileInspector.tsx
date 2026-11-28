import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import JSZip from 'jszip';
import {
  AlertTriangle,
  Check,
  Copy,
  FileSearch,
  Image as ImageIcon,
  RefreshCw,
  Upload,
} from 'lucide-react';
import {HandoffPayload} from '../types/tools';
import {copyTextToClipboard, formatBytes} from '../utils/formatters';

interface FileInspectorProps {
  incomingFile?: File | null;
  onConsumeHandoff?: () => void;
  onHandoff: (payload: Omit<HandoffPayload, 'nonce'>) => void;
  onLogActivity: (summary: string) => void;
}

interface SignatureMatch {
  label: string;
  expectedMime: string;
  hexSignature: string;
}

interface PngChunkInfo {
  type: string;
  length: number;
}

interface ZipEntryInfo {
  name: string;
  dir: boolean;
  date: string;
}

function detectMagicSignature(bytes: Uint8Array): SignatureMatch | null {
  if (bytes.length < 4) return null;
  const hex = (len: number) =>
    Array.from(bytes.slice(0, len))
      .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
      .join(' ');

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return {label: 'PNG Image', expectedMime: 'image/png', hexSignature: hex(8)};
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return {label: 'JPEG Image', expectedMime: 'image/jpeg', hexSignature: hex(3)};
  }
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return {label: 'GIF Image', expectedMime: 'image/gif', hexSignature: hex(6)};
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return {label: 'WebP Image (RIFF)', expectedMime: 'image/webp', hexSignature: hex(12)};
  }
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
    return {label: 'PDF Document', expectedMime: 'application/pdf', hexSignature: hex(4)};
  }
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return {label: 'ZIP Archive / Office OOXML', expectedMime: 'application/zip', hexSignature: hex(4)};
  }
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
    return {label: 'GZIP Archive', expectedMime: 'application/gzip', hexSignature: hex(2)};
  }
  if (bytes[0] === 0x00 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d) {
    return {label: 'WebAssembly Binary', expectedMime: 'application/wasm', hexSignature: hex(4)};
  }
  if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return {label: 'MP3 Audio (ID3)', expectedMime: 'audio/mpeg', hexSignature: hex(3)};
  }
  if (bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return {label: 'ISO Base Media (MP4 / MOV)', expectedMime: 'video/mp4', hexSignature: hex(8)};
  }
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return {label: 'BMP Bitmap', expectedMime: 'image/bmp', hexSignature: hex(2)};
  }
  return null;
}

function parsePngChunks(bytes: Uint8Array): PngChunkInfo[] {
  if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return [];
  const chunks: PngChunkInfo[] = [];
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  while (offset + 12 <= bytes.length && chunks.length < 64) {
    const length = view.getUint32(offset, false);
    const type = String.fromCharCode(
      bytes[offset + 4],
      bytes[offset + 5],
      bytes[offset + 6],
      bytes[offset + 7],
    );
    chunks.push({type, length});
    offset += 12 + length;
    if (type === 'IEND') break;
  }
  return chunks;
}

async function computeDigestHex(algo: string, buffer: ArrayBuffer): Promise<string> {
  const hashBuffer = await crypto.subtle.digest(algo, buffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export const FileInspector: React.FC<FileInspectorProps> = ({
  incomingFile,
  onConsumeHandoff,
  onHandoff,
  onLogActivity,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [signature, setSignature] = useState<SignatureMatch | null>(null);
  const [imgDimensions, setImgDimensions] = useState<{w: number; h: number} | null>(null);
  const [pngChunks, setPngChunks] = useState<PngChunkInfo[]>([]);
  const [zipEntries, setZipEntries] = useState<ZipEntryInfo[]>([]);
  const [textMeta, setTextMeta] = useState<{
    isText: boolean;
    lineEnding: string;
    lines: number;
    preview: string;
  } | null>(null);

  const [hexPage, setHexPage] = useState(0);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const ROWS_PER_PAGE = 24;
  const BYTES_PER_ROW = 16;
  const BYTES_PER_PAGE = ROWS_PER_PAGE * BYTES_PER_ROW;

  const analyzeFile = useCallback(
    async (target: File) => {
      setFile(target);
      setHexPage(0);
      setHashes({});
      setImgDimensions(null);
      setPngChunks([]);
      setZipEntries([]);
      setTextMeta(null);

      const buffer = await target.arrayBuffer();
      const uint8 = new Uint8Array(buffer);
      setBytes(uint8);

      const sig = detectMagicSignature(uint8);
      setSignature(sig);
      setPngChunks(parsePngChunks(uint8));

      // Compute cryptographic digests
      const [sha256, sha1, sha512] = await Promise.all([
        computeDigestHex('SHA-256', buffer),
        computeDigestHex('SHA-1', buffer),
        computeDigestHex('SHA-512', buffer),
      ]);
      setHashes({'SHA-256': sha256, 'SHA-1': sha1, 'SHA-512': sha512});

      // Image dimension inspection
      if (target.type.startsWith('image/') || sig?.expectedMime.startsWith('image/')) {
        const url = URL.createObjectURL(target);
        const img = new Image();
        img.onload = () => {
          setImgDimensions({w: img.naturalWidth, h: img.naturalHeight});
          URL.revokeObjectURL(url);
        };
        img.onerror = () => URL.revokeObjectURL(url);
        img.src = url;
      }

      // ZIP inspection
      if (sig?.expectedMime === 'application/zip' || target.name.toLowerCase().endsWith('.zip')) {
        try {
          const zip = await JSZip.loadAsync(buffer);
          const entries: ZipEntryInfo[] = [];
          zip.forEach((relativePath, entry) => {
            entries.push({
              name: relativePath,
              dir: entry.dir,
              date: entry.date ? entry.date.toISOString().slice(0, 19).replace('T', ' ') : '—',
            });
          });
          setZipEntries(entries);
        } catch {
          // Not a readable ZIP
        }
      }

      // Check if predominantly printable UTF-8 text
      const sample = uint8.slice(0, 4096);
      let controlCount = 0;
      for (let i = 0; i < sample.length; i++) {
        const b = sample[i];
        if (b === 0 || (b < 32 && b !== 9 && b !== 10 && b !== 13)) controlCount++;
      }
      if (sample.length > 0 && controlCount / sample.length < 0.02) {
        const decoded = new TextDecoder('utf-8', {fatal: false}).decode(uint8.slice(0, 32768));
        const hasCRLF = decoded.includes('\r\n');
        const hasLF = decoded.replace(/\r\n/g, '').includes('\n');
        const lineEnding =
          hasCRLF && hasLF ? 'Mixed (CRLF + LF)' : hasCRLF ? 'CRLF (Windows)' : hasLF ? 'LF (Unix)' : 'Single line';
        setTextMeta({
          isText: true,
          lineEnding,
          lines: decoded.split(/\r?\n/).length,
          preview: decoded.slice(0, 1500),
        });
      }

      onLogActivity(`Inspected ${target.name} (${formatBytes(target.size)})`);
    },
    [onLogActivity],
  );

  useEffect(() => {
    if (incomingFile) {
      analyzeFile(incomingFile);
      onConsumeHandoff?.();
    }
  }, [incomingFile, analyzeFile, onConsumeHandoff]);

  const hexRows = useMemo(() => {
    if (!bytes) return [];
    const start = hexPage * BYTES_PER_PAGE;
    const end = Math.min(bytes.length, start + BYTES_PER_PAGE);
    const rows: Array<{offset: string; hexCells: string[]; ascii: string}> = [];
    for (let i = start; i < end; i += BYTES_PER_ROW) {
      const slice = bytes.slice(i, Math.min(end, i + BYTES_PER_ROW));
      const hexCells = Array.from(slice).map((b) => b.toString(16).padStart(2, '0').toUpperCase());
      while (hexCells.length < BYTES_PER_ROW) hexCells.push('  ');
      const ascii = Array.from(slice)
        .map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : '.'))
        .join('');
      rows.push({
        offset: i.toString(16).padStart(8, '0').toUpperCase(),
        hexCells,
        ascii,
      });
    }
    return rows;
  }, [bytes, hexPage, BYTES_PER_PAGE]);

  const totalPages = bytes ? Math.max(1, Math.ceil(bytes.length / BYTES_PER_PAGE)) : 1;

  const mimeMismatch =
    Boolean(file && signature && file.type && file.type !== signature.expectedMime);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">File Inspector</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Verify magic-byte signatures, compute SHA-256/512 hashes, inspect ZIP/PNG internals,
            and browse raw hex bytes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) analyzeFile(f);
            }}
          />
          {file && (
            <>
              <button
                type="button"
                onClick={() => onHandoff({target: 'file-converter', file})}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Convert
              </button>
              {file.type.startsWith('image/') && (
                <button
                  type="button"
                  onClick={() => onHandoff({target: 'image-editor', file})}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Edit Image
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            {file ? 'Inspect Another File' : 'Select File'}
          </button>
        </div>
      </div>

      {!file ? (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) analyzeFile(f);
          }}
          onClick={() => fileInputRef.current?.click()}
          className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl py-20 px-6 text-center cursor-pointer hover:border-blue-500 transition-colors"
        >
          <FileSearch className="w-8 h-8 mx-auto text-slate-400 mb-3" />
          <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Drop any file to inspect locally
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
            Nothing is uploaded. Reads raw bytes, calculates SHA-256/512 checksums, detects file
            signatures, and parses PNG/ZIP structures in-browser.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Summary + Cryptographic Hashes */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                File Overview
              </h2>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Filename</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {file.name}
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Exact Size</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {formatBytes(file.size)} ({file.size.toLocaleString()} B)
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Declared MIME</span>
                  <span className="font-mono text-slate-900 dark:text-slate-100">
                    {file.type || 'unknown'}
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Magic Signature</span>
                  <span className="font-medium text-slate-900 dark:text-slate-100 text-right">
                    {signature ? `${signature.label} (${signature.hexSignature})` : 'Text / Unrecognized binary'}
                  </span>
                </div>
                <div className="py-2 flex justify-between gap-4">
                  <span className="text-slate-500">Last Modified</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                    {new Date(file.lastModified).toISOString().slice(0, 19).replace('T', ' ')}
                  </span>
                </div>
                {imgDimensions && (
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-500">Image Dimensions</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {imgDimensions.w} × {imgDimensions.h} px (
                      {((imgDimensions.w * imgDimensions.h) / 1_000_000).toFixed(2)} MP)
                    </span>
                  </div>
                )}
                {textMeta && (
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-500">Text Line Endings</span>
                    <span className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {textMeta.lineEnding} · {textMeta.lines} lines
                    </span>
                  </div>
                )}
              </div>

              {mimeMismatch && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Signature mismatch: declared as <code>{file.type}</code>, but header bytes
                    match <code>{signature?.expectedMime}</code>.
                  </span>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Cryptographic Checksums
              </h2>
              <div className="space-y-3">
                {(['SHA-256', 'SHA-1', 'SHA-512'] as const).map((algo) => {
                  const val = hashes[algo] ?? 'Computing...';
                  return (
                    <div
                      key={algo}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                          {algo}
                        </span>
                        <button
                          type="button"
                          disabled={!hashes[algo]}
                          onClick={async () => {
                            if (!hashes[algo]) return;
                            const ok = await copyTextToClipboard(hashes[algo]);
                            if (ok) {
                              setCopiedHash(algo);
                              setTimeout(() => setCopiedHash(null), 1500);
                            }
                          }}
                          className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40"
                        >
                          {copiedHash === algo ? (
                            <Check className="w-3 h-3" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          {copiedHash === algo ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-400 break-all">
                        {val}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* PNG Chunks or ZIP Entries */}
          {pngChunks.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                PNG Chunk Structure ({pngChunks.length} chunks)
              </h2>
              <div className="flex flex-wrap gap-2">
                {pngChunks.map((c, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs tabular-nums"
                  >
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {c.type}
                    </span>{' '}
                    <span className="text-slate-500">({formatBytes(c.length, 0)})</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {zipEntries.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ZIP Archive Contents ({zipEntries.length} entries)
              </h2>
              <div className="max-h-60 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {zipEntries.map((e, idx) => (
                  <div key={idx} className="px-3 py-2 flex items-center justify-between gap-4">
                    <span className="font-mono text-slate-800 dark:text-slate-200 truncate">
                      {e.name}
                    </span>
                    <span className="font-mono text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                      {e.dir ? 'Directory' : e.date}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hex + ASCII Inspector */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Hex & ASCII Byte Inspector
                </h2>
                <p className="text-xs text-slate-500 tabular-nums">
                  Page {hexPage + 1} of {totalPages} · Showing {BYTES_PER_PAGE} bytes per page
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={hexPage === 0}
                  onClick={() => setHexPage((p) => Math.max(0, p - 1))}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={hexPage + 1 >= totalPages}
                  onClick={() => setHexPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>

            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-lg bg-slate-50 dark:bg-slate-950 p-3">
              <table className="w-full font-mono text-xs tabular-nums">
                <thead>
                  <tr className="text-slate-400 border-b border-slate-200 dark:border-slate-800">
                    <th className="text-left pb-2 pr-4 font-medium">Offset</th>
                    <th className="text-left pb-2 pr-4 font-medium">00 01 02 03 04 05 06 07 08 09 0A 0B 0C 0D 0E 0F</th>
                    <th className="text-left pb-2 font-medium">ASCII</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/50 dark:divide-slate-800/50">
                  {hexRows.map((row) => (
                    <tr key={row.offset}>
                      <td className="py-1 pr-4 text-blue-600 dark:text-blue-400 whitespace-nowrap">
                        0x{row.offset}
                      </td>
                      <td className="py-1 pr-4 text-slate-800 dark:text-slate-200 whitespace-pre">
                        {row.hexCells.join(' ')}
                      </td>
                      <td className="py-1 text-slate-500 dark:text-slate-400 whitespace-pre">
                        {row.ascii}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
