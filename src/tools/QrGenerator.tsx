import React, {useEffect, useMemo, useRef, useState} from 'react';
import QRCode from 'qrcode';
import {AlertTriangle, Check, Copy, Download, FileSearch} from 'lucide-react';
import {HandoffPayload} from '../types/tools';
import {copyTextToClipboard, downloadBlob} from '../utils/formatters';

interface QrGeneratorProps {
  incomingText?: string | null;
  incomingColor?: {hex: string; role?: 'fg' | 'bg'} | null;
  onConsumeHandoff?: () => void;
  onHandoff: (payload: Omit<HandoffPayload, 'nonce'>) => void;
  onLogActivity: (summary: string) => void;
}

type QrMode = 'url' | 'text' | 'wifi' | 'vcard' | 'email' | 'sms';
type ErrorLevel = 'L' | 'M' | 'Q' | 'H';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export const QrGenerator: React.FC<QrGeneratorProps> = ({
  incomingText,
  incomingColor,
  onConsumeHandoff,
  onHandoff,
  onLogActivity,
}) => {
  const [mode, setMode] = useState<QrMode>('url');
  const [urlValue, setUrlValue] = useState('https://example.com');
  const [textValue, setTextValue] = useState('Hello from Benchwork');
  const [wifiSsid, setWifiSsid] = useState('Office_Guest');
  const [wifiPass, setWifiPass] = useState('');
  const [wifiAuth, setWifiAuth] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [vcardName, setVcardName] = useState('Jordan Lee');
  const [vcardOrg, setVcardOrg] = useState('Northstar Studio');
  const [vcardPhone, setVcardPhone] = useState('+1-555-0194');
  const [vcardEmail, setVcardEmail] = useState('jordan@northstar.example');
  const [emailTo, setEmailTo] = useState('hello@example.com');
  const [emailSubj, setEmailSubj] = useState('Quick Question');
  const [smsNumber, setSmsNumber] = useState('+15550194');
  const [smsBody, setSmsBody] = useState('Hi there!');

  const [fgColor, setFgColor] = useState('#0f172a');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [errorLevel, setErrorLevel] = useState<ErrorLevel>('M');
  const [margin, setMargin] = useState(2);
  const [sizePx, setSizePx] = useState(512);
  const [centerBadge, setCenterBadge] = useState('');

  const [svgMarkup, setSvgMarkup] = useState('');
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [copiedPng, setCopiedPng] = useState(false);
  const [qrError, setQrError] = useState('');

  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (incomingText) {
      if (/^https?:\/\//i.test(incomingText.trim())) {
        setMode('url');
        setUrlValue(incomingText.trim());
      } else {
        setMode('text');
        setTextValue(incomingText);
      }
      onConsumeHandoff?.();
    }
  }, [incomingText, onConsumeHandoff]);

  useEffect(() => {
    if (incomingColor) {
      if (incomingColor.role === 'bg') {
        setBgColor(incomingColor.hex);
      } else {
        setFgColor(incomingColor.hex);
      }
      onConsumeHandoff?.();
    }
  }, [incomingColor, onConsumeHandoff]);

  const payload = useMemo(() => {
    switch (mode) {
      case 'url':
        return urlValue.trim() || 'https://example.com';
      case 'text':
        return textValue || ' ';
      case 'wifi':
        return `WIFI:T:${wifiAuth};S:${wifiSsid};P:${wifiAuth === 'nopass' ? '' : wifiPass};;`;
      case 'vcard':
        return [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${vcardName}`,
          vcardOrg ? `ORG:${vcardOrg}` : '',
          vcardPhone ? `TEL:${vcardPhone}` : '',
          vcardEmail ? `EMAIL:${vcardEmail}` : '',
          'END:VCARD',
        ]
          .filter(Boolean)
          .join('\n');
      case 'email':
        return `mailto:${emailTo}?subject=${encodeURIComponent(emailSubj)}`;
      case 'sms':
        return `sms:${smsNumber}?body=${encodeURIComponent(smsBody)}`;
    }
  }, [
    mode,
    urlValue,
    textValue,
    wifiAuth,
    wifiSsid,
    wifiPass,
    vcardName,
    vcardOrg,
    vcardPhone,
    vcardEmail,
    emailTo,
    emailSubj,
    smsNumber,
    smsBody,
  ]);

  const effectiveErrorLevel: ErrorLevel = centerBadge.trim() ? 'H' : errorLevel;

  useEffect(() => {
    let active = true;
    const render = async () => {
      try {
        setQrError('');
        if (canvasRef.current) {
          await QRCode.toCanvas(canvasRef.current, payload, {
            width: sizePx,
            margin,
            errorCorrectionLevel: effectiveErrorLevel,
            color: {dark: fgColor, light: bgColor},
          });

          if (centerBadge.trim() && canvasRef.current) {
            const ctx = canvasRef.current.getContext('2d');
            if (ctx) {
              const badgeText = centerBadge.trim().slice(0, 8);
              const boxW = Math.round(sizePx * 0.24);
              const boxH = Math.round(sizePx * 0.12);
              const bx = (sizePx - boxW) / 2;
              const by = (sizePx - boxH) / 2;
              ctx.fillStyle = bgColor;
              ctx.fillRect(bx - 4, by - 4, boxW + 8, boxH + 8);
              ctx.fillStyle = fgColor;
              ctx.fillRect(bx, by, boxW, boxH);
              ctx.fillStyle = bgColor;
              ctx.font = `700 ${Math.round(boxH * 0.55)}px "Plus Jakarta Sans", sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(badgeText, sizePx / 2, sizePx / 2);
            }
          }
        }

        const svg = await QRCode.toString(payload, {
          type: 'svg',
          width: sizePx,
          margin,
          errorCorrectionLevel: effectiveErrorLevel,
          color: {dark: fgColor, light: bgColor},
        });
        if (active) setSvgMarkup(svg);
      } catch (err) {
        if (active) setQrError(err instanceof Error ? err.message : 'Unable to encode QR payload');
      }
    };
    render();
    return () => {
      active = false;
    };
  }, [payload, sizePx, margin, effectiveErrorLevel, fgColor, bgColor, centerBadge]);

  const scanContrast = useMemo(() => contrastRatio(fgColor, bgColor), [fgColor, bgColor]);

  const handleDownloadPng = () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob((blob) => {
      if (!blob) return;
      downloadBlob(blob, `qr-${mode}-${sizePx}px.png`);
      onLogActivity(`Generated ${mode.toUpperCase()} QR code (${sizePx}px PNG)`);
    }, 'image/png');
  };

  const handleDownloadSvg = () => {
    if (!svgMarkup) return;
    downloadBlob(new Blob([svgMarkup], {type: 'image/svg+xml'}), `qr-${mode}.svg`);
    onLogActivity(`Generated ${mode.toUpperCase()} QR code (SVG)`);
  };

  const handleInspectQr = () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `qr-${mode}.png`, {type: 'image/png'});
      onHandoff({target: 'file-inspector', file});
    }, 'image/png');
  };

  const handleCopyPng = () => {
    if (!canvasRef.current) return;
    canvasRef.current.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]);
        setCopiedPng(true);
        setTimeout(() => setCopiedPng(false), 1500);
      } catch {
        // Ignore if clipboard image write blocked
      }
    }, 'image/png');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">QR Generator</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Generate scannable vector SVG and high-resolution PNG QR codes with live contrast checks.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              ['url', 'URL'],
              ['text', 'Text'],
              ['wifi', 'Wi-Fi'],
              ['vcard', 'vCard'],
              ['email', 'Email'],
              ['sms', 'SMS'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMode(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                mode === key
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Configuration */}
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          {mode === 'url' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Destination URL
              </label>
              <input
                type="url"
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
                placeholder="https://example.com"
                className="w-full px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {mode === 'text' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Text Content
              </label>
              <textarea
                rows={4}
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                className="w-full p-3 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              />
            </div>
          )}

          {mode === 'wifi' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Network Name (SSID)
                </label>
                <input
                  type="text"
                  value={wifiSsid}
                  onChange={(e) => setWifiSsid(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Security
                </label>
                <select
                  value={wifiAuth}
                  onChange={(e) => setWifiAuth(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Open (No Password)</option>
                </select>
              </div>
              {wifiAuth !== 'nopass' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Password
                  </label>
                  <input
                    type="text"
                    value={wifiPass}
                    onChange={(e) => setWifiPass(e.target.value)}
                    placeholder="Enter Wi-Fi password"
                    className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                  />
                </div>
              )}
            </div>
          )}

          {mode === 'vcard' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Full Name
                </label>
                <input
                  type="text"
                  value={vcardName}
                  onChange={(e) => setVcardName(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Organization
                </label>
                <input
                  type="text"
                  value={vcardOrg}
                  onChange={(e) => setVcardOrg(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Phone
                </label>
                <input
                  type="tel"
                  value={vcardPhone}
                  onChange={(e) => setVcardPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={vcardEmail}
                  onChange={(e) => setVcardEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
          )}

          {mode === 'email' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Recipient Address
                </label>
                <input
                  type="email"
                  value={emailTo}
                  onChange={(e) => setEmailTo(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  value={emailSubj}
                  onChange={(e) => setEmailSubj(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
          )}

          {mode === 'sms' && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={smsNumber}
                  onChange={(e) => setSmsNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Message
                </label>
                <input
                  type="text"
                  value={smsBody}
                  onChange={(e) => setSmsBody(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* Styling Controls */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Foreground Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={fgColor}
                  onChange={(e) => setFgColor(e.target.value)}
                  className="w-9 h-9 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                />
                <input
                  type="text"
                  value={fgColor}
                  onChange={(e) => setFgColor(e.target.value)}
                  className="flex-1 px-3 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Background Color
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="w-9 h-9 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                />
                <input
                  type="text"
                  value={bgColor}
                  onChange={(e) => setBgColor(e.target.value)}
                  className="flex-1 px-3 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Error Correction {centerBadge.trim() ? '(Locked to H for badge)' : ''}
              </label>
              <select
                value={effectiveErrorLevel}
                disabled={Boolean(centerBadge.trim())}
                onChange={(e) => setErrorLevel(e.target.value as ErrorLevel)}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg disabled:opacity-60"
              >
                <option value="L">L — 7% recovery</option>
                <option value="M">M — 15% recovery</option>
                <option value="Q">Q — 25% recovery</option>
                <option value="H">H — 30% recovery</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                PNG Resolution
              </label>
              <select
                value={sizePx}
                onChange={(e) => setSizePx(Number(e.target.value))}
                className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                <option value={256}>256 × 256 px</option>
                <option value={512}>512 × 512 px</option>
                <option value={1024}>1024 × 1024 px</option>
                <option value={2048}>2048 × 2048 px</option>
              </select>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Quiet Margin</span>
                <span className="font-mono tabular-nums text-slate-500">{margin} modules</span>
              </div>
              <input
                type="range"
                min={0}
                max={8}
                value={margin}
                onChange={(e) => setMargin(Number(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Center Badge Label (PNG only, optional)
              </label>
              <input
                type="text"
                maxLength={8}
                value={centerBadge}
                onChange={(e) => setCenterBadge(e.target.value)}
                placeholder="e.g. MENU, WIFI"
                className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          {scanContrast < 3 && (
            <div className="flex items-center gap-2.5 p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Low contrast ({scanContrast.toFixed(2)}:1). Most scanners require at least 3.0:1
                contrast between foreground and background.
              </span>
            </div>
          )}

          {qrError && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {qrError}
            </div>
          )}
        </div>

        {/* Preview & Exports */}
        <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col items-center gap-5">
          <div className="w-full aspect-square max-w-[300px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-4">
            <canvas ref={canvasRef} className="max-w-full max-h-full w-auto h-auto rounded" />
          </div>

          <div className="w-full text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between px-1 tabular-nums">
            <span>Contrast {scanContrast.toFixed(2)}:1</span>
            <span>Payload {payload.length} chars</span>
          </div>

          <div className="w-full grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Download className="w-3.5 h-3.5" />
              Download PNG
            </button>
            <button
              type="button"
              onClick={handleDownloadSvg}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200"
            >
              <Download className="w-3.5 h-3.5" />
              Download SVG
            </button>
            <button
              type="button"
              onClick={handleCopyPng}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {copiedPng ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedPng ? 'Copied PNG' : 'Copy PNG'}
            </button>
            <button
              type="button"
              onClick={async () => {
                if (!svgMarkup) return;
                const ok = await copyTextToClipboard(svgMarkup);
                if (ok) {
                  setCopiedSvg(true);
                  setTimeout(() => setCopiedSvg(false), 1500);
                }
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {copiedSvg ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              {copiedSvg ? 'Copied SVG' : 'Copy SVG'}
            </button>
            <button
              type="button"
              onClick={handleInspectQr}
              className="col-span-2 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <FileSearch className="w-3.5 h-3.5" />
              Inspect QR in File Inspector
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
