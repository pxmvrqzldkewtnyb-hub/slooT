import React, {useEffect, useMemo, useRef, useState} from 'react';
import JSZip from 'jszip';
import {jsPDF} from 'jspdf';
import {
  AlertCircle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileSearch,
  Image as ImageIcon,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {HandoffPayload} from '../types/tools';
import {
  copyTextToClipboard,
  downloadBlob,
  formatBytes,
  replaceFileExtension,
} from '../utils/formatters';

interface FileConverterProps {
  incomingFile?: File | null;
  onConsumeHandoff?: () => void;
  onHandoff: (payload: Omit<HandoffPayload, 'nonce'>) => void;
  onLogActivity: (summary: string) => void;
}

type ConverterTab = 'images' | 'data' | 'document';
type ImageFormat = 'image/png' | 'image/jpeg' | 'image/webp';
type DataFormat = 'json' | 'csv' | 'tsv' | 'xml' | 'markdown';
type ItemStatus = 'queued' | 'processing' | 'done' | 'error';

interface ConvertedImageResult {
  width: number;
  height: number;
  outputBlob: Blob;
  outputUrl: string;
  outputName: string;
}

interface QueuedImageItem {
  id: string;
  file: File;
  previewUrl: string;
  customBaseName: string;
  rotation: 0 | 90 | 180 | 270;
  status: ItemStatus;
  progress: number;
  errorMessage?: string;
  result?: ConvertedImageResult;
}

interface QueuedTextBatchItem {
  id: string;
  file: File;
  customName: string;
  content: string;
  status: ItemStatus;
  progress: number;
  errorMessage?: string;
  outputBlob?: Blob;
  outputName?: string;
}

function parseDelimited(text: string, delimiter: string): Record<string, string>[] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentField += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentField += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        currentRow.push(currentField);
        currentField = '';
      } else if (ch === '\r' && next === '\n') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        currentRow.push(currentField);
        rows.push(currentRow);
        currentRow = [];
        currentField = '';
      } else {
        currentField += ch;
      }
    }
  }
  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push(currentRow);
  }

  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length < 2) return [];
  const headers = nonEmpty[0].map((h, idx) => h.trim() || `col_${idx + 1}`);
  return nonEmpty.slice(1).map((row) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = row[idx] ?? '';
    });
    return obj;
  });
}

function serializeDelimited(records: Record<string, unknown>[], delimiter: string): string {
  if (records.length === 0) return '';
  const headers = Array.from(
    records.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>()),
  );

  const escapeCell = (val: unknown) => {
    const str =
      val === null || val === undefined
        ? ''
        : typeof val === 'object'
          ? JSON.stringify(val)
          : String(val);
    if (str.includes(delimiter) || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  return [
    headers.map(escapeCell).join(delimiter),
    ...records.map((row) => headers.map((h) => escapeCell(row[h])).join(delimiter)),
  ].join('\n');
}

function serializeMarkdownTable(records: Record<string, unknown>[]): string {
  if (records.length === 0) return '';
  const headers = Array.from(
    records.reduce((set, row) => {
      Object.keys(row).forEach((k) => set.add(k));
      return set;
    }, new Set<string>()),
  );
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/\|/g, '\\|')
      .replace(/\r?\n/g, ' ');
  const head = `| ${headers.map(esc).join(' | ')} |`;
  const sep = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = records.map((r) => `| ${headers.map((h) => esc(r[h])).join(' | ')} |`);
  return [head, sep, ...body].join('\n');
}

function serializeXml(records: Record<string, unknown>[]): string {
  const escXml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const sanitizeTag = (t: string) => t.replace(/[^a-zA-Z0-9_-]/g, '_') || 'field';

  const items = records
    .map((row) => {
      const fields = Object.entries(row)
        .map(([k, v]) => `    <${sanitizeTag(k)}>${escXml(String(v ?? ''))}</${sanitizeTag(k)}>`)
        .join('\n');
      return `  <record>\n${fields}\n  </record>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<records>\n${items}\n</records>`;
}

function parseXmlToRecords(xmlStr: string): Record<string, string>[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, 'application/xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('Invalid XML syntax');
  const root = doc.documentElement;
  const children = Array.from(root.children);
  if (children.length === 0) return [];
  return children.map((node) => {
    const obj: Record<string, string> = {};
    Array.from(node.children).forEach((field) => {
      obj[field.tagName] = field.textContent ?? '';
    });
    if (Object.keys(obj).length === 0) {
      obj[node.tagName] = node.textContent ?? '';
    }
    return obj;
  });
}

function parseMarkdownTable(md: string): Record<string, string>[] {
  const lines = md
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith('|'));
  if (lines.length < 3) {
    throw new Error('Expected a Markdown table with header and separator rows');
  }
  const splitRow = (line: string) =>
    line
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((c) => c.trim());
  const headers = splitRow(lines[0]);
  return lines.slice(2).map((line) => {
    const cells = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h || `col_${i + 1}`] = cells[i] ?? '';
    });
    return obj;
  });
}

function convertStructuredData(
  rawText: string,
  fromFormat: DataFormat,
  toFormat: DataFormat,
): {output: string; count: number} {
  const trimmed = rawText.trim();
  if (!trimmed) return {output: '', count: 0};

  let records: Record<string, unknown>[] = [];
  if (fromFormat === 'json') {
    const parsed = JSON.parse(trimmed);
    records = Array.isArray(parsed)
      ? parsed.map((item) => (typeof item === 'object' && item !== null ? item : {value: item}))
      : [typeof parsed === 'object' && parsed !== null ? parsed : {value: parsed}];
  } else if (fromFormat === 'csv') {
    records = parseDelimited(trimmed, ',');
  } else if (fromFormat === 'tsv') {
    records = parseDelimited(trimmed, '\t');
  } else if (fromFormat === 'xml') {
    records = parseXmlToRecords(trimmed);
  } else if (fromFormat === 'markdown') {
    records = parseMarkdownTable(trimmed);
  }

  let output = '';
  if (toFormat === 'json') {
    output = JSON.stringify(records, null, 2);
  } else if (toFormat === 'csv') {
    output = serializeDelimited(records, ',');
  } else if (toFormat === 'tsv') {
    output = serializeDelimited(records, '\t');
  } else if (toFormat === 'xml') {
    output = serializeXml(records);
  } else if (toFormat === 'markdown') {
    output = serializeMarkdownTable(records);
  }

  return {output, count: records.length};
}

function markdownToSimpleHtml(md: string, title = 'Exported Document'): string {
  const escaped = md.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const lines = escaped.split(/\r?\n/);
  const htmlLines = lines.map((line) => {
    if (line.startsWith('### ')) return `<h3>${line.slice(4)}</h3>`;
    if (line.startsWith('## ')) return `<h2>${line.slice(3)}</h2>`;
    if (line.startsWith('# ')) return `<h1>${line.slice(2)}</h1>`;
    if (line.startsWith('- ') || line.startsWith('* ')) return `<li>${line.slice(2)}</li>`;
    if (line.trim() === '') return '';
    const formatted = line
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>');
    return `<p>${formatted}</p>`;
  });

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 720px; margin: 48px auto; padding: 0 24px; line-height: 1.65; color: #0f172a; }
    h1, h2, h3 { line-height: 1.25; margin-top: 1.5em; }
    code { background: #f1f5f9; padding: 2px 6px; border-radius: 4px; font-family: monospace; }
  </style>
</head>
<body>
${htmlLines.filter(Boolean).join('\n')}
</body>
</html>`;
}

function buildPdfBlob(title: string, content: string): Blob {
  const doc = new jsPDF({unit: 'pt', format: 'a4'});
  const margin = 48;
  const pageWidth = doc.internal.pageSize.getWidth() - margin * 2;
  let cursorY = 56;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text(title || 'Document', margin, cursorY);
  cursorY += 28;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  const lines = doc.splitTextToSize(content, pageWidth);
  const pageHeight = doc.internal.pageSize.getHeight() - margin;

  lines.forEach((line: string) => {
    if (cursorY > pageHeight) {
      doc.addPage();
      cursorY = margin;
    }
    doc.text(line, margin, cursorY);
    cursorY += 16;
  });

  return doc.output('blob');
}

function stripExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(0, idx) : name;
}

function detectDataFormatFromName(name: string): DataFormat | null {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'json' || ext === 'csv' || ext === 'tsv' || ext === 'xml') return ext;
  if (ext === 'md') return 'markdown';
  return null;
}

const nextTick = () => new Promise<void>((r) => setTimeout(r, 35));

export const FileConverter: React.FC<FileConverterProps> = ({
  incomingFile,
  onConsumeHandoff,
  onHandoff,
  onLogActivity,
}) => {
  const [tab, setTab] = useState<ConverterTab>('images');

  // Image batch queue state
  const [imageQueue, setImageQueue] = useState<QueuedImageItem[]>([]);
  const [isDraggingImages, setIsDraggingImages] = useState(false);
  const [targetImageFormat, setTargetImageFormat] = useState<ImageFormat>('image/webp');
  const [quality, setQuality] = useState(0.9);
  const [maxDimension, setMaxDimension] = useState<number>(0);
  const [bgFill, setBgFill] = useState('#ffffff');
  const [isProcessingImages, setIsProcessingImages] = useState(false);
  const [editingImageId, setEditingImageId] = useState<string | null>(null);
  const [imageDropNotice, setImageDropNotice] = useState('');
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Structured data state (single editor + optional multi-file batch queue)
  const [dataInput, setDataInput] = useState(
    '[\n  { "name": "Monitor Arm", "sku": "MA-102", "stock": 42, "price": 129.00 },\n  { "name": "Desk Mat", "sku": "DM-204", "stock": 118, "price": 34.50 },\n  { "name": "USB-C Hub", "sku": "UH-309", "stock": 19, "price": 68.00 }\n]',
  );
  const [dataFileName, setDataFileName] = useState('records.json');
  const [fromDataFormat, setFromDataFormat] = useState<DataFormat>('json');
  const [toDataFormat, setToDataFormat] = useState<DataFormat>('csv');
  const [dataOutput, setDataOutput] = useState('');
  const [dataError, setDataError] = useState('');
  const [recordCount, setRecordCount] = useState(0);
  const [copiedData, setCopiedData] = useState(false);
  const [isDraggingData, setIsDraggingData] = useState(false);
  const [dataQueue, setDataQueue] = useState<QueuedTextBatchItem[]>([]);
  const [activeDataQueueId, setActiveDataQueueId] = useState<string | null>(null);
  const [isProcessingDataBatch, setIsProcessingDataBatch] = useState(false);
  const dataFileRef = useRef<HTMLInputElement>(null);

  // Document export state (single editor + multi-file batch queue)
  const [docTitle, setDocTitle] = useState('Project Brief');
  const [docInput, setDocInput] = useState(
    '# Project Brief\n\nThis document was prepared locally inside **Benchwork**.\n\n## Key Deliverables\n- Clean PDF and HTML export\n- Zero external uploads\n- Consistent typography',
  );
  const [docTargetFormat, setDocTargetFormat] = useState<'pdf' | 'html'>('pdf');
  const [isDraggingDoc, setIsDraggingDoc] = useState(false);
  const [docQueue, setDocQueue] = useState<QueuedTextBatchItem[]>([]);
  const [activeDocQueueId, setActiveDocQueueId] = useState<string | null>(null);
  const [isProcessingDocBatch, setIsProcessingDocBatch] = useState(false);
  const docFileRef = useRef<HTMLInputElement>(null);

  const queueRef = useRef<QueuedImageItem[]>([]);
  queueRef.current = imageQueue;

  // Cleanup preview/output URLs on unmount
  useEffect(() => {
    return () => {
      queueRef.current.forEach((item) => {
        URL.revokeObjectURL(item.previewUrl);
        if (item.result?.outputUrl) URL.revokeObjectURL(item.result.outputUrl);
      });
    };
  }, []);

  const addImageFilesToQueue = (files: File[]) => {
    const validImages = files.filter(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|svg|ico|avif)$/i.test(f.name),
    );
    const skipped = files.length - validImages.length;
    setImageDropNotice(
      skipped > 0
        ? `Added ${validImages.length} image(s); skipped ${skipped} non-image file(s).`
        : '',
    );
    if (validImages.length === 0) return;

    const newItems: QueuedImageItem[] = validImages.map((file) => ({
      id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      file,
      previewUrl: URL.createObjectURL(file),
      customBaseName: stripExtension(file.name),
      rotation: 0,
      status: 'queued',
      progress: 0,
    }));
    setImageQueue((prev) => [...prev, ...newItems]);
  };

  const addDataFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const loaded: QueuedTextBatchItem[] = await Promise.all(
      files.map(async (file) => ({
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        customName: stripExtension(file.name),
        content: await file.text(),
        status: 'queued',
        progress: 0,
      })),
    );

    if (files.length === 1 && dataQueue.length === 0) {
      const detected = detectDataFormatFromName(files[0].name);
      if (detected) setFromDataFormat(detected);
      setDataFileName(files[0].name);
      setDataInput(loaded[0].content);
      setActiveDataQueueId(null);
      return;
    }

    setDataQueue((prev) => {
      const merged = [...prev, ...loaded];
      return merged;
    });
    // Load the first newly added file into the editor so the user can edit it immediately
    const first = loaded[0];
    const detected = detectDataFormatFromName(first.file.name);
    if (detected) setFromDataFormat(detected);
    setDataFileName(first.file.name);
    setDataInput(first.content);
    setActiveDataQueueId(first.id);
  };

  const addDocFiles = async (files: File[]) => {
    if (files.length === 0) return;
    const loaded: QueuedTextBatchItem[] = await Promise.all(
      files.map(async (file) => ({
        id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        file,
        customName: stripExtension(file.name),
        content: await file.text(),
        status: 'queued',
        progress: 0,
      })),
    );

    if (files.length === 1 && docQueue.length === 0) {
      setDocTitle(loaded[0].customName);
      setDocInput(loaded[0].content);
      setActiveDocQueueId(null);
      return;
    }

    setDocQueue((prev) => [...prev, ...loaded]);
    setDocTitle(loaded[0].customName);
    setDocInput(loaded[0].content);
    setActiveDocQueueId(loaded[0].id);
  };

  // Handle incoming handoff file
  useEffect(() => {
    if (!incomingFile) return;
    if (incomingFile.type.startsWith('image/')) {
      setTab('images');
      addImageFilesToQueue([incomingFile]);
    } else if (/\.(json|csv|tsv|xml)$/i.test(incomingFile.name)) {
      setTab('data');
      addDataFiles([incomingFile]);
    } else {
      setTab('document');
      addDocFiles([incomingFile]);
    }
    onConsumeHandoff?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingFile, onConsumeHandoff]);

  // Live structured data conversion (and sync edits back to active queued file if any)
  useEffect(() => {
    try {
      setDataError('');
      const {output, count} = convertStructuredData(dataInput, fromDataFormat, toDataFormat);
      setDataOutput(output);
      setRecordCount(count);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to parse input');
      setDataOutput('');
    }
  }, [dataInput, fromDataFormat, toDataFormat]);

  const updateImageItem = (id: string, patch: Partial<QueuedImageItem>) => {
    setImageQueue((prev) => prev.map((item) => (item.id === id ? {...item, ...patch} : item)));
  };

  const removeImageItem = (id: string) => {
    setImageQueue((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.previewUrl);
        if (target.result?.outputUrl) URL.revokeObjectURL(target.result.outputUrl);
      }
      return prev.filter((i) => i.id !== id);
    });
    if (editingImageId === id) setEditingImageId(null);
  };

  const clearImageQueue = () => {
    imageQueue.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
      if (item.result?.outputUrl) URL.revokeObjectURL(item.result.outputUrl);
    });
    setImageQueue([]);
    setEditingImageId(null);
    setImageDropNotice('');
  };

  const convertSingleImageWithProgress = (
    item: QueuedImageItem,
    onProgress: (pct: number) => void,
  ): Promise<ConvertedImageResult> => {
    return new Promise((resolve, reject) => {
      onProgress(20);
      const img = new Image();
      img.onload = async () => {
        try {
          onProgress(50);
          await nextTick();

          const rawW = img.naturalWidth || 800;
          const rawH = img.naturalHeight || 600;
          const rotated = item.rotation === 90 || item.rotation === 270;
          let w = rotated ? rawH : rawW;
          let h = rotated ? rawW : rawH;

          if (maxDimension > 0 && (w > maxDimension || h > maxDimension)) {
            const ratio = Math.min(maxDimension / w, maxDimension / h);
            w = Math.max(1, Math.round(w * ratio));
            h = Math.max(1, Math.round(h * ratio));
          }

          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Canvas context unavailable'));
            return;
          }

          if (targetImageFormat === 'image/jpeg') {
            ctx.fillStyle = bgFill;
            ctx.fillRect(0, 0, w, h);
          }

          ctx.save();
          ctx.translate(w / 2, h / 2);
          ctx.rotate((item.rotation * Math.PI) / 180);
          const drawW = rotated ? h : w;
          const drawH = rotated ? w : h;
          ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();

          onProgress(80);
          await nextTick();

          canvas.toBlob(
            (blob) => {
              if (!blob) {
                reject(new Error(`Failed to encode ${item.file.name}`));
                return;
              }
              const ext =
                targetImageFormat === 'image/png'
                  ? 'png'
                  : targetImageFormat === 'image/jpeg'
                    ? 'jpg'
                    : 'webp';
              const safeBase = item.customBaseName.trim() || stripExtension(item.file.name);
              const outputName = `${safeBase}.${ext}`;
              onProgress(100);
              resolve({
                width: w,
                height: h,
                outputBlob: blob,
                outputUrl: URL.createObjectURL(blob),
                outputName,
              });
            },
            targetImageFormat,
            targetImageFormat === 'image/png' ? undefined : quality,
          );
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => {
        reject(new Error(`Could not decode image: ${item.file.name}`));
      };
      img.src = item.previewUrl;
    });
  };

  // Sequential batch conversion with per-item live progress
  const handleSequentialImageConvert = async () => {
    if (imageQueue.length === 0 || isProcessingImages) return;
    setIsProcessingImages(true);

    // Reset all items to queued first
    const snapshot = imageQueue.map((item) => {
      if (item.result?.outputUrl) URL.revokeObjectURL(item.result.outputUrl);
      return {
        ...item,
        status: 'queued' as ItemStatus,
        progress: 0,
        errorMessage: undefined,
        result: undefined,
      };
    });
    setImageQueue(snapshot);

    let successCount = 0;
    for (const item of snapshot) {
      updateImageItem(item.id, {status: 'processing', progress: 10});
      await nextTick();
      try {
        const res = await convertSingleImageWithProgress(item, (pct) => {
          updateImageItem(item.id, {progress: pct});
        });
        updateImageItem(item.id, {
          status: 'done',
          progress: 100,
          result: res,
        });
        successCount++;
      } catch (err) {
        updateImageItem(item.id, {
          status: 'error',
          progress: 0,
          errorMessage: err instanceof Error ? err.message : 'Conversion failed',
        });
      }
    }

    const extLabel = targetImageFormat.replace('image/', '').toUpperCase();
    onLogActivity(`Batch converted ${successCount}/${snapshot.length} image(s) to ${extLabel}`);
    setIsProcessingImages(false);
  };

  const completedImageItems = useMemo(
    () => imageQueue.filter((item) => item.status === 'done' && item.result),
    [imageQueue],
  );

  const imageBatchOverallPct = useMemo(() => {
    if (imageQueue.length === 0) return 0;
    const sum = imageQueue.reduce((acc, item) => acc + (item.status === 'error' ? 100 : item.progress), 0);
    return Math.round(sum / imageQueue.length);
  }, [imageQueue]);

  const handleDownloadImagesZip = async () => {
    if (completedImageItems.length === 0) return;
    const zip = new JSZip();
    completedImageItems.forEach((item) => {
      if (item.result) zip.file(item.result.outputName, item.result.outputBlob);
    });
    const zipBlob = await zip.generateAsync({type: 'blob'});
    downloadBlob(zipBlob, `converted-images-${Date.now()}.zip`);
    onLogActivity(`Downloaded ZIP archive with ${completedImageItems.length} converted image(s)`);
  };

  // Sequential batch processing for Data files
  const handleSequentialDataBatch = async () => {
    if (dataQueue.length === 0 || isProcessingDataBatch) return;
    setIsProcessingDataBatch(true);

    const snapshot = dataQueue.map((item) => ({
      ...item,
      status: 'queued' as ItemStatus,
      progress: 0,
      errorMessage: undefined,
      outputBlob: undefined,
    }));
    setDataQueue(snapshot);

    let okCount = 0;
    for (const item of snapshot) {
      setDataQueue((prev) =>
        prev.map((q) => (q.id === item.id ? {...q, status: 'processing', progress: 35} : q)),
      );
      await nextTick();
      try {
        const srcFmt = detectDataFormatFromName(item.file.name) ?? fromDataFormat;
        const {output} = convertStructuredData(item.content, srcFmt, toDataFormat);
        const ext = toDataFormat === 'markdown' ? 'md' : toDataFormat;
        const outputName = `${item.customName.trim() || stripExtension(item.file.name)}.${ext}`;
        const blob = new Blob([output], {type: 'text/plain;charset=utf-8'});
        setDataQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? {...q, status: 'done', progress: 100, outputBlob: blob, outputName} : q,
          ),
        );
        okCount++;
      } catch (err) {
        setDataQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: 'error',
                  progress: 0,
                  errorMessage: err instanceof Error ? err.message : 'Parse failed',
                }
              : q,
          ),
        );
      }
    }
    onLogActivity(
      `Batch converted ${okCount}/${snapshot.length} data file(s) to ${toDataFormat.toUpperCase()}`,
    );
    setIsProcessingDataBatch(false);
  };

  // Sequential batch processing for Document files
  const handleSequentialDocBatch = async () => {
    if (docQueue.length === 0 || isProcessingDocBatch) return;
    setIsProcessingDocBatch(true);

    const snapshot = docQueue.map((item) => ({
      ...item,
      status: 'queued' as ItemStatus,
      progress: 0,
      errorMessage: undefined,
      outputBlob: undefined,
    }));
    setDocQueue(snapshot);

    let okCount = 0;
    for (const item of snapshot) {
      setDocQueue((prev) =>
        prev.map((q) => (q.id === item.id ? {...q, status: 'processing', progress: 40} : q)),
      );
      await nextTick();
      try {
        const title = item.customName.trim() || stripExtension(item.file.name);
        const blob =
          docTargetFormat === 'pdf'
            ? buildPdfBlob(title, item.content)
            : new Blob([markdownToSimpleHtml(item.content, title)], {type: 'text/html'});
        const outputName = `${title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${docTargetFormat}`;
        setDocQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? {...q, status: 'done', progress: 100, outputBlob: blob, outputName} : q,
          ),
        );
        okCount++;
      } catch (err) {
        setDocQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: 'error',
                  progress: 0,
                  errorMessage: err instanceof Error ? err.message : 'Export failed',
                }
              : q,
          ),
        );
      }
    }
    onLogActivity(
      `Batch exported ${okCount}/${snapshot.length} document(s) to ${docTargetFormat.toUpperCase()}`,
    );
    setIsProcessingDocBatch(false);
  };

  const handleExportSinglePdf = () => {
    const blob = buildPdfBlob(docTitle, docInput);
    const safeName = (docTitle || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadBlob(blob, `${safeName}.pdf`);
    onLogActivity(`Exported "${docTitle || 'Document'}" to PDF`);
  };

  const handleExportSingleHtml = () => {
    const html = markdownToSimpleHtml(docInput, docTitle);
    const safeName = (docTitle || 'document').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadBlob(new Blob([html], {type: 'text/html'}), `${safeName}.html`);
    onLogActivity(`Exported "${docTitle || 'Document'}" to HTML`);
  };

  const renderStatusLabel = (status: ItemStatus, progress: number, errorMessage?: string) => {
    if (status === 'queued') {
      return <span className="text-slate-500 dark:text-slate-400">Queued</span>;
    }
    if (status === 'processing') {
      return (
        <span className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-medium tabular-nums">
          <Loader2 className="w-3 h-3 animate-spin" />
          Converting {progress}%
        </span>
      );
    }
    if (status === 'done') {
      return (
        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
          <CheckCircle2 className="w-3 h-3" />
          Completed
        </span>
      );
    }
    return (
      <span
        className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 font-medium"
        title={errorMessage}
      >
        <AlertCircle className="w-3 h-3" />
        {errorMessage || 'Failed'}
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">File Converter</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Multi-file drag-and-drop, inline editing of uploaded files, and sequential batch
            conversion with live progress.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg self-start">
          {(
            [
              ['images', 'Image Batch'],
              ['data', 'JSON / CSV / XML'],
              ['document', 'Text to PDF / HTML'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'images' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Multi-file Drop Zone & Batch Settings */}
          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                addImageFilesToQueue(files);
                e.target.value = '';
              }}
            />

            <div
              onDragEnter={(e) => {
                e.preventDefault();
                setIsDraggingImages(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingImages(true);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) {
                  setIsDraggingImages(false);
                }
              }}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingImages(false);
                addImageFilesToQueue(Array.from(e.dataTransfer.files));
              }}
              onClick={() => imageInputRef.current?.click()}
              className={`border border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${
                isDraggingImages
                  ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 hover:border-blue-500'
              }`}
            >
              <Upload className="w-5 h-5 mx-auto text-slate-400 mb-2" />
              <div className="text-sm font-medium text-slate-800 dark:text-slate-200">
                Drop multiple images here or click to browse
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Supports PNG, JPEG, WebP, SVG, GIF, BMP · Sequential queue
              </div>
            </div>

            {imageDropNotice && (
              <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
                {imageDropNotice}
              </div>
            )}

            <div className="space-y-4 pt-2 border-t border-slate-100 dark:border-slate-800">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Target Format
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['image/webp', 'WebP'],
                      ['image/png', 'PNG'],
                      ['image/jpeg', 'JPEG'],
                    ] as const
                  ).map(([mime, label]) => (
                    <button
                      key={mime}
                      type="button"
                      onClick={() => setTargetImageFormat(mime)}
                      className={`py-2 text-xs font-medium rounded-lg border transition-colors ${
                        targetImageFormat === mime
                          ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {targetImageFormat !== 'image/png' && (
                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Compression Quality
                    </span>
                    <span className="font-mono tabular-nums text-slate-500">
                      {Math.round(quality * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={quality}
                    onChange={(e) => setQuality(parseFloat(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>
              )}

              {targetImageFormat === 'image/jpeg' && (
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-700 dark:text-slate-300">
                    Transparent Background Fill
                  </span>
                  <input
                    type="color"
                    value={bgFill}
                    onChange={(e) => setBgFill(e.target.value)}
                    className="w-8 h-7 rounded cursor-pointer border border-slate-200 dark:border-slate-700"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Max Width / Height (0 = Original)
                </label>
                <select
                  value={maxDimension}
                  onChange={(e) => setMaxDimension(Number(e.target.value))}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value={0}>Keep original dimensions</option>
                  <option value={3840}>Max 3840px (4K)</option>
                  <option value={1920}>Max 1920px (Full HD)</option>
                  <option value={1280}>Max 1280px (Web)</option>
                  <option value={800}>Max 800px (Thumbnail)</option>
                </select>
              </div>

              <button
                type="button"
                disabled={imageQueue.length === 0 || isProcessingImages}
                onClick={handleSequentialImageConvert}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isProcessingImages ? 'animate-spin' : ''}`} />
                {isProcessingImages
                  ? `Processing Batch (${imageBatchOverallPct}%)...`
                  : `Convert ${imageQueue.length || ''} Image${imageQueue.length === 1 ? '' : 's'} Sequentially`}
              </button>
            </div>
          </div>

          {/* Right: Sequential Batch Progress List & Editable Uploaded Files */}
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Batch Queue & Progress
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {imageQueue.length === 0
                    ? 'Drop files on the left to queue them for sequential conversion'
                    : `${completedImageItems.length} of ${imageQueue.length} completed · Edit filenames, rotate, or open in Image Studio`}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {imageQueue.length > 0 && !isProcessingImages && (
                  <button
                    type="button"
                    onClick={clearImageQueue}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                  >
                    Clear Queue
                  </button>
                )}
                {completedImageItems.length > 1 && (
                  <button
                    type="button"
                    onClick={handleDownloadImagesZip}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Download All (.zip)
                  </button>
                )}
              </div>
            </div>

            {imageQueue.length > 0 && (isProcessingImages || completedImageItems.length > 0) && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-600 dark:text-slate-400">Overall Batch Progress</span>
                  <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                    {imageBatchOverallPct}%
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-blue-600 transition-all duration-150"
                    style={{width: `${imageBatchOverallPct}%`}}
                  />
                </div>
              </div>
            )}

            {imageQueue.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400">
                Your uploaded files and per-item conversion progress bars will appear here.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {imageQueue.map((item) => {
                  const isEditingRow = editingImageId === item.id;
                  const result = item.result;
                  const delta = result ? result.outputBlob.size - item.file.size : 0;
                  const pctDelta = result
                    ? Math.round((delta / Math.max(1, item.file.size)) * 100)
                    : 0;
                  const targetFileForHandoff = result
                    ? new File([result.outputBlob], result.outputName, {
                        type: result.outputBlob.type,
                      })
                    : item.file;

                  return (
                    <div key={item.id} className="py-3.5 space-y-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={result?.outputUrl ?? item.previewUrl}
                            alt={item.file.name}
                            style={
                              !result && item.rotation
                                ? {transform: `rotate(${item.rotation}deg)`}
                                : undefined
                            }
                            className="w-12 h-12 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 checkerboard"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                              {result ? result.outputName : item.customBaseName}
                              {!result && (
                                <span className="text-slate-400 font-normal">
                                  .{targetImageFormat.replace('image/', '').replace('jpeg', 'jpg')}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                              <span>{formatBytes(item.file.size)}</span>
                              {item.rotation !== 0 && <span>· {item.rotation}° rotated</span>}
                              {result && (
                                <span>
                                  → {result.width}×{result.height}px ·{' '}
                                  {formatBytes(result.outputBlob.size)} (
                                  {pctDelta > 0 ? `+${pctDelta}%` : `${pctDelta}%`})
                                </span>
                              )}
                              <span>·</span>
                              {renderStatusLabel(item.status, item.progress, item.errorMessage)}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={isProcessingImages}
                            onClick={() =>
                              setEditingImageId(isEditingRow ? null : item.id)
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap ${
                              isEditingRow
                                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                            title="Rename or rotate uploaded file"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit File
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onHandoff({target: 'image-editor', file: targetFileForHandoff})
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                            title="Open in full Image Studio"
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                            Studio
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onHandoff({target: 'file-inspector', file: targetFileForHandoff})
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                            title="Inspect file bytes & hash"
                          >
                            <FileSearch className="w-3.5 h-3.5" />
                          </button>

                          {result && (
                            <button
                              type="button"
                              onClick={() => downloadBlob(result.outputBlob, result.outputName)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap"
                            >
                              <Download className="w-3.5 h-3.5" />
                              Save
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isProcessingImages}
                            onClick={() => removeImageItem(item.id)}
                            className="p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-40"
                            aria-label={`Remove ${item.file.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Per-item Progress Bar */}
                      <div className="w-full h-1.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-150 ${
                            item.status === 'error'
                              ? 'bg-red-500'
                              : item.status === 'done'
                                ? 'bg-emerald-500'
                                : 'bg-blue-600'
                          }`}
                          style={{width: `${item.status === 'error' ? 100 : item.progress}%`}}
                        />
                      </div>

                      {/* Inline Edit Uploaded File Controls */}
                      {isEditingRow && (
                        <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3 text-xs">
                          <div className="flex-1 min-w-[180px]">
                            <label className="block text-slate-500 mb-1">
                              Output Base Filename
                            </label>
                            <input
                              type="text"
                              value={item.customBaseName}
                              onChange={(e) =>
                                updateImageItem(item.id, {customBaseName: e.target.value})
                              }
                              className="w-full px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                            />
                          </div>

                          <div>
                            <label className="block text-slate-500 mb-1">Rotation</label>
                            <button
                              type="button"
                              onClick={() =>
                                updateImageItem(item.id, {
                                  rotation: ((item.rotation + 90) % 360) as 0 | 90 | 180 | 270,
                                })
                              }
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <RotateCw className="w-3.5 h-3.5" />
                              {item.rotation}° → +90°
                            </button>
                          </div>

                          <button
                            type="button"
                            onClick={() =>
                              onHandoff({target: 'image-editor', file: item.file})
                            }
                            className="px-3 py-1.5 font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-md hover:bg-slate-800 dark:hover:bg-slate-200 whitespace-nowrap"
                          >
                            Crop & Adjust in Image Studio
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'data' && (
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setIsDraggingData(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingData(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingData(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingData(false);
            addDataFiles(Array.from(e.dataTransfer.files));
          }}
          className={`bg-white dark:bg-slate-900 border rounded-xl p-5 space-y-4 transition-colors ${
            isDraggingData
              ? 'border-blue-500 bg-blue-50/20 dark:bg-blue-950/20'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <input
            ref={dataFileRef}
            type="file"
            multiple
            accept=".json,.csv,.tsv,.xml,.md,.txt"
            className="hidden"
            onChange={(e) => {
              addDataFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />

          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-slate-500 dark:text-slate-400">From</span>
              <select
                value={fromDataFormat}
                onChange={(e) => setFromDataFormat(e.target.value as DataFormat)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-medium text-slate-900 dark:text-slate-100"
              >
                <option value="json">JSON</option>
                <option value="csv">CSV</option>
                <option value="tsv">TSV</option>
                <option value="xml">XML</option>
                <option value="markdown">Markdown Table</option>
              </select>

              <span className="text-slate-400">→</span>

              <span className="text-slate-500 dark:text-slate-400">To</span>
              <select
                value={toDataFormat}
                onChange={(e) => setToDataFormat(e.target.value as DataFormat)}
                className="px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-medium text-slate-900 dark:text-slate-100"
              >
                <option value="csv">CSV</option>
                <option value="json">JSON</option>
                <option value="tsv">TSV</option>
                <option value="xml">XML</option>
                <option value="markdown">Markdown Table</option>
              </select>

              <span className="text-slate-500 dark:text-slate-400 tabular-nums ml-2">
                {recordCount} record(s)
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => dataFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload File(s)
              </button>
              <button
                type="button"
                disabled={!dataOutput}
                onClick={async () => {
                  const ok = await copyTextToClipboard(dataOutput);
                  if (ok) {
                    setCopiedData(true);
                    setTimeout(() => setCopiedData(false), 1500);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                {copiedData ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedData ? 'Copied' : 'Copy Output'}
              </button>
              <button
                type="button"
                disabled={!dataOutput}
                onClick={() => {
                  const ext = toDataFormat === 'markdown' ? 'md' : toDataFormat;
                  const outName = replaceFileExtension(dataFileName || 'converted', ext);
                  downloadBlob(
                    new Blob([dataOutput], {type: 'text/plain;charset=utf-8'}),
                    outName,
                  );
                  onLogActivity(
                    `Converted ${outName} (${fromDataFormat.toUpperCase()} → ${toDataFormat.toUpperCase()})`,
                  );
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>

          {/* Multi-file Data Batch Queue */}
          {dataQueue.length > 0 && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  Uploaded Data Queue ({dataQueue.length} files)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDataQueue([]);
                      setActiveDataQueueId(null);
                    }}
                    className="text-xs text-slate-500 hover:text-red-600"
                  >
                    Clear Queue
                  </button>
                  <button
                    type="button"
                    disabled={isProcessingDataBatch}
                    onClick={handleSequentialDataBatch}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isProcessingDataBatch ? 'animate-spin' : ''}`}
                    />
                    {isProcessingDataBatch ? 'Converting...' : 'Convert All Sequentially'}
                  </button>
                  {dataQueue.some((q) => q.status === 'done' && q.outputBlob) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const zip = new JSZip();
                        dataQueue.forEach((q) => {
                          if (q.outputBlob && q.outputName) zip.file(q.outputName, q.outputBlob);
                        });
                        const blob = await zip.generateAsync({type: 'blob'});
                        downloadBlob(blob, `converted-data-${Date.now()}.zip`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Save ZIP
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {dataQueue.map((item) => (
                  <div key={item.id} className="py-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.file.name}
                        </span>
                        <span className="text-slate-400">·</span>
                        {renderStatusLabel(item.status, item.progress, item.errorMessage)}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const detected = detectDataFormatFromName(item.file.name);
                            if (detected) setFromDataFormat(detected);
                            setDataFileName(item.file.name);
                            setDataInput(item.content);
                            setActiveDataQueueId(item.id);
                          }}
                          className={`px-2.5 py-1 rounded border text-xs ${
                            activeDataQueueId === item.id
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {activeDataQueueId === item.id ? 'Editing Below' : 'Edit Content'}
                        </button>
                        {item.outputBlob && item.outputName && (
                          <button
                            type="button"
                            onClick={() => downloadBlob(item.outputBlob!, item.outputName!)}
                            className="px-2.5 py-1 rounded bg-blue-600 text-white font-medium"
                          >
                            Save
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="w-full h-1 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${
                          item.status === 'error'
                            ? 'bg-red-500'
                            : item.status === 'done'
                              ? 'bg-emerald-500'
                              : 'bg-blue-600'
                        }`}
                        style={{width: `${item.status === 'error' ? 100 : item.progress}%`}}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {dataError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {dataError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center justify-between mb-1.5 text-xs">
                <label className="font-medium text-slate-600 dark:text-slate-400">
                  Editable Input ({fromDataFormat.toUpperCase()})
                </label>
                <span className="font-mono text-slate-400">{dataFileName}</span>
              </div>
              <textarea
                value={dataInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setDataInput(val);
                  if (activeDataQueueId) {
                    setDataQueue((prev) =>
                      prev.map((q) => (q.id === activeDataQueueId ? {...q, content: val} : q)),
                    );
                  }
                }}
                rows={15}
                spellCheck={false}
                placeholder="Drop JSON, CSV, TSV, or XML files here, or paste/edit directly..."
                className="w-full p-3 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1.5">
                Converted Output ({toDataFormat.toUpperCase()})
              </label>
              <textarea
                value={dataOutput}
                readOnly
                rows={15}
                spellCheck={false}
                className="w-full p-3 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      )}

      {tab === 'document' && (
        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setIsDraggingDoc(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingDoc(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) {
              setIsDraggingDoc(false);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingDoc(false);
            addDocFiles(Array.from(e.dataTransfer.files));
          }}
          className={`bg-white dark:bg-slate-900 border rounded-xl p-5 space-y-4 transition-colors ${
            isDraggingDoc
              ? 'border-blue-500 bg-blue-50/20 dark:bg-blue-950/20'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <input
            ref={docFileRef}
            type="file"
            multiple
            accept=".md,.txt,.html,.log,.csv,.json"
            className="hidden"
            onChange={(e) => {
              addDocFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex-1 max-w-sm">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                Document Title
              </label>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => {
                  const val = e.target.value;
                  setDocTitle(val);
                  if (activeDocQueueId) {
                    setDocQueue((prev) =>
                      prev.map((q) => (q.id === activeDocQueueId ? {...q, customName: val} : q)),
                    );
                  }
                }}
                className="w-full px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 self-end">
              <button
                type="button"
                onClick={() => docFileRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                Upload File(s)
              </button>
              <button
                type="button"
                disabled={!docInput.trim()}
                onClick={handleExportSingleHtml}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export HTML
              </button>
              <button
                type="button"
                disabled={!docInput.trim()}
                onClick={handleExportSinglePdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Export PDF
              </button>
            </div>
          </div>

          {docQueue.length > 0 && (
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  Uploaded Documents Queue ({docQueue.length} files)
                </span>
                <div className="flex items-center gap-2">
                  <select
                    value={docTargetFormat}
                    onChange={(e) => setDocTargetFormat(e.target.value as 'pdf' | 'html')}
                    className="px-2.5 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-md"
                  >
                    <option value="pdf">Batch → PDF</option>
                    <option value="html">Batch → HTML</option>
                  </select>
                  <button
                    type="button"
                    disabled={isProcessingDocBatch}
                    onClick={handleSequentialDocBatch}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isProcessingDocBatch ? 'animate-spin' : ''}`}
                    />
                    {isProcessingDocBatch ? 'Exporting...' : 'Export All Sequentially'}
                  </button>
                  {docQueue.some((q) => q.status === 'done' && q.outputBlob) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const zip = new JSZip();
                        docQueue.forEach((q) => {
                          if (q.outputBlob && q.outputName) zip.file(q.outputName, q.outputBlob);
                        });
                        const blob = await zip.generateAsync({type: 'blob'});
                        downloadBlob(blob, `exported-docs-${Date.now()}.zip`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      Save ZIP
                    </button>
                  )}
                </div>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800">
                {docQueue.map((item) => (
                  <div key={item.id} className="py-2 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.file.name}
                        </span>
                        <span className="text-slate-400">·</span>
                        {renderStatusLabel(item.status, item.progress, item.errorMessage)}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setDocTitle(item.customName);
                            setDocInput(item.content);
                            setActiveDocQueueId(item.id);
                          }}
                          className={`px-2.5 py-1 rounded border text-xs ${
                            activeDocQueueId === item.id
                              ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                              : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {activeDocQueueId === item.id ? 'Editing Below' : 'Edit Content'}
                        </button>
                        {item.outputBlob && item.outputName && (
                          <button
                            type="button"
                            onClick={() => downloadBlob(item.outputBlob!, item.outputName!)}
                            className="px-2.5 py-1 rounded bg-blue-600 text-white font-medium"
                          >
                            Save
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="w-full h-1 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-150 ${
                          item.status === 'error'
                            ? 'bg-red-500'
                            : item.status === 'done'
                              ? 'bg-emerald-500'
                              : 'bg-blue-600'
                        }`}
                        style={{width: `${item.status === 'error' ? 100 : item.progress}%`}}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <textarea
            value={docInput}
            onChange={(e) => {
              const val = e.target.value;
              setDocInput(val);
              if (activeDocQueueId) {
                setDocQueue((prev) =>
                  prev.map((q) => (q.id === activeDocQueueId ? {...q, content: val} : q)),
                );
              }
            }}
            rows={14}
            placeholder="Drop Markdown or text files here, or write/edit content to export as PDF or styled HTML..."
            className="w-full p-4 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
          />
        </div>
      )}
    </div>
  );
};
