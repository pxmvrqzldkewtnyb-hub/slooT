export type ToolId =
  | 'dashboard'
  | 'file-converter'
  | 'image-editor'
  | 'qr-generator'
  | 'text-tools'
  | 'calculators'
  | 'file-inspector'
  | 'color-tools'
  | 'unit-converter';

export interface ToolMeta {
  id: ToolId;
  name: string;
  shortName: string;
  category: 'Files & Media' | 'Text & Code' | 'Math & Science' | 'Design';
  description: string;
  keywords: string[];
}

export interface ActivityEntry {
  id: string;
  toolId: ToolId;
  toolName: string;
  summary: string;
  timestamp: number;
}

export interface HandoffPayload {
  target: ToolId;
  file?: File;
  text?: string;
  colorHex?: string;
  colorRole?: 'fg' | 'bg';
  nonce: number;
}

export const TOOLS_REGISTRY: ToolMeta[] = [
  {
    id: 'file-converter',
    name: 'File Converter',
    shortName: 'Converter',
    category: 'Files & Media',
    description: 'Convert images (PNG, JPEG, WebP, SVG), structured data (JSON, CSV, TSV, XML, Markdown), and documents to PDF or HTML.',
    keywords: ['convert', 'png', 'jpg', 'webp', 'json', 'csv', 'xml', 'markdown', 'pdf', 'zip', 'batch'],
  },
  {
    id: 'image-editor',
    name: 'Image Editor',
    shortName: 'Image Studio',
    category: 'Files & Media',
    description: 'Crop, rotate, resize, adjust exposure and filters, add text overlays, compare before/after, and export.',
    keywords: ['crop', 'resize', 'rotate', 'filter', 'brightness', 'contrast', 'watermark', 'photo', 'canvas'],
  },
  {
    id: 'qr-generator',
    name: 'QR Generator',
    shortName: 'QR Codes',
    category: 'Design',
    description: 'Create custom QR codes for URLs, Wi-Fi networks, vCards, email, and text with SVG & PNG export.',
    keywords: ['qr', 'barcode', 'wifi', 'vcard', 'url', 'svg', 'png', 'scan'],
  },
  {
    id: 'text-tools',
    name: 'Text Tools',
    shortName: 'Text Suite',
    category: 'Text & Code',
    description: 'Transform casing, run regex find & replace, sort/dedupe lines, format JSON, encode Base64/URL, and diff text.',
    keywords: ['case', 'regex', 'diff', 'json', 'base64', 'url', 'slug', 'word count', 'sort', 'dedupe'],
  },
  {
    id: 'calculators',
    name: 'Calculators',
    shortName: 'Calculators',
    category: 'Math & Science',
    description: 'Scientific expression solver, programmer base/bitwise calculator, percentage & margin, date math, and loan finance.',
    keywords: ['math', 'scientific', 'hex', 'binary', 'bitwise', 'percentage', 'margin', 'loan', 'date'],
  },
  {
    id: 'file-inspector',
    name: 'File Inspector',
    shortName: 'Inspector',
    category: 'Files & Media',
    description: 'Inspect magic-byte signatures, SHA-256/512 hashes, image chunks, ZIP contents, and raw hex/ASCII bytes.',
    keywords: ['hex', 'hash', 'sha256', 'magic bytes', 'mime', 'zip', 'metadata', 'exif', 'png'],
  },
  {
    id: 'color-tools',
    name: 'Color Tools',
    shortName: 'Color Lab',
    category: 'Design',
    description: 'Convert HEX/RGB/HSL/OKLCH/CMYK, test WCAG AA/AAA contrast, generate harmonies, tint scales, and CSS gradients.',
    keywords: ['hex', 'rgb', 'hsl', 'oklch', 'cmyk', 'wcag', 'contrast', 'palette', 'gradient'],
  },
  {
    id: 'unit-converter',
    name: 'Unit Converter',
    shortName: 'Units',
    category: 'Math & Science',
    description: 'Live conversion across length, mass, temperature, volume, speed, data storage, pressure, energy, and CSS units.',
    keywords: ['length', 'weight', 'temperature', 'celsius', 'fahrenheit', 'bytes', 'rem', 'px', 'metric'],
  },
];
