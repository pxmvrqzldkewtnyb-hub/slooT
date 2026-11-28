import React, {useEffect, useMemo, useState} from 'react';
import {ArrowLeftRight, Check, Copy, QrCode} from 'lucide-react';
import {HandoffPayload} from '../types/tools';
import {copyTextToClipboard} from '../utils/formatters';

interface ColorToolsProps {
  incomingHex?: string | null;
  onConsumeHandoff?: () => void;
  onHandoff: (payload: Omit<HandoffPayload, 'nonce'>) => void;
  onLogActivity: (summary: string) => void;
}

function normalizeHex(hex: string): string | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      '#' +
      clean
        .split('')
        .map((c) => c + c)
        .join('')
        .toLowerCase()
    );
  }
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return '#' + clean.toLowerCase();
  }
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')
  );
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      case bn:
        h = (rn - gn) / d + 4;
        break;
    }
    h /= 6;
  }
  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = ((h % 360) + 360) % 360 / 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

function rgbToCmyk(r: number, g: number, b: number): [number, number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const k = 1 - Math.max(rn, gn, bn);
  if (k === 1) return [0, 0, 0, 100];
  return [
    Math.round(((1 - rn - k) / (1 - k)) * 100),
    Math.round(((1 - gn - k) / (1 - k)) * 100),
    Math.round(((1 - bn - k) / (1 - k)) * 100),
    Math.round(k * 100),
  ];
}

function rgbToOklch(r: number, g: number, b: number): [number, number, number] {
  const toLinear = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const lr = toLinear(r);
  const lg = toLinear(g);
  const lb = toLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bk = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const C = Math.sqrt(a * a + bk * bk);
  let H = (Math.atan2(bk, a) * 180) / Math.PI;
  if (H < 0) H += 360;
  return [Number((L * 100).toFixed(1)), Number(C.toFixed(3)), Math.round(H)];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function getContrast(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export const ColorTools: React.FC<ColorToolsProps> = ({
  incomingHex,
  onConsumeHandoff,
  onHandoff,
  onLogActivity,
}) => {
  const [hex, setHex] = useState('#2563eb');
  const [hexDraft, setHexDraft] = useState('#2563eb');
  const [contrastBg, setContrastBg] = useState('#ffffff');
  const [gradStart, setGradStart] = useState('#2563eb');
  const [gradEnd, setGradEnd] = useState('#0f172a');
  const [gradAngle, setGradAngle] = useState(135);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (incomingHex) {
      const norm = normalizeHex(incomingHex);
      if (norm) {
        setHex(norm);
        setHexDraft(norm);
      }
      onConsumeHandoff?.();
    }
  }, [incomingHex, onConsumeHandoff]);

  const [r, g, b] = useMemo(() => hexToRgb(hex), [hex]);
  const [h, s, l] = useMemo(() => rgbToHsl(r, g, b), [r, g, b]);
  const cmyk = useMemo(() => rgbToCmyk(r, g, b), [r, g, b]);
  const oklch = useMemo(() => rgbToOklch(r, g, b), [r, g, b]);

  const contrastRatio = useMemo(() => getContrast(hex, contrastBg), [hex, contrastBg]);

  const harmonies = useMemo(() => {
    const mk = (hueShift: number, sat = s, lig = l) => {
      const [rr, gg, bb] = hslToRgb(h + hueShift, sat, lig);
      return rgbToHex(rr, gg, bb);
    };
    return [
      {name: 'Complementary', colors: [hex, mk(180)]},
      {name: 'Analogous', colors: [mk(-30), hex, mk(30)]},
      {name: 'Triadic', colors: [hex, mk(120), mk(240)]},
      {name: 'Split-Comp', colors: [hex, mk(150), mk(210)]},
    ];
  }, [hex, h, s, l]);

  const shadeScale = useMemo(() => {
    const stops = [
      {label: '50', l: 96},
      {label: '100', l: 91},
      {label: '200', l: 82},
      {label: '300', l: 71},
      {label: '400', l: 58},
      {label: '500', l: 48},
      {label: '600', l: 40},
      {label: '700', l: 32},
      {label: '800', l: 24},
      {label: '900', l: 17},
      {label: '950', l: 10},
    ];
    return stops.map((st) => {
      const [rr, gg, bb] = hslToRgb(h, s, st.l);
      return {label: st.label, hex: rgbToHex(rr, gg, bb)};
    });
  }, [h, s]);

  const copyVal = async (key: string, value: string) => {
    const ok = await copyTextToClipboard(value);
    if (ok) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
      onLogActivity(`Copied color value ${value}`);
    }
  };

  const gradientCss = `linear-gradient(${gradAngle}deg, ${gradStart}, ${gradEnd})`;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Color Tools</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Convert HEX/RGB/HSL/OKLCH/CMYK, audit WCAG AA/AAA contrast, and generate palettes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onHandoff({target: 'qr-generator', colorHex: hex, colorRole: 'fg'})}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            Use as QR Foreground
          </button>
          <button
            type="button"
            onClick={() => onHandoff({target: 'qr-generator', colorHex: contrastBg, colorRole: 'bg'})}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <QrCode className="w-3.5 h-3.5" />
            Use BG in QR
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Color Picker & Formats */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex items-center gap-4">
            <input
              type="color"
              value={hex}
              onChange={(e) => {
                setHex(e.target.value);
                setHexDraft(e.target.value);
              }}
              className="w-16 h-16 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0"
              aria-label="Pick primary color"
            />
            <div className="flex-1 min-w-0 space-y-2">
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
                Active Color (HEX)
              </label>
              <input
                type="text"
                value={hexDraft}
                onChange={(e) => {
                  setHexDraft(e.target.value);
                  const norm = normalizeHex(e.target.value);
                  if (norm) setHex(norm);
                }}
                className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
          </div>

          {/* HSL Fine Sliders */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Hue</span>
                <span className="font-mono tabular-nums">{h}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={359}
                value={h}
                onChange={(e) => {
                  const [rr, gg, bb] = hslToRgb(Number(e.target.value), s, l);
                  const next = rgbToHex(rr, gg, bb);
                  setHex(next);
                  setHexDraft(next);
                }}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Saturation</span>
                <span className="font-mono tabular-nums">{s}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={s}
                onChange={(e) => {
                  const [rr, gg, bb] = hslToRgb(h, Number(e.target.value), l);
                  const next = rgbToHex(rr, gg, bb);
                  setHex(next);
                  setHexDraft(next);
                }}
                className="w-full accent-blue-600"
              />
            </div>
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Lightness</span>
                <span className="font-mono tabular-nums">{l}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={l}
                onChange={(e) => {
                  const [rr, gg, bb] = hslToRgb(h, s, Number(e.target.value));
                  const next = rgbToHex(rr, gg, bb);
                  setHex(next);
                  setHexDraft(next);
                }}
                className="w-full accent-blue-600"
              />
            </div>
          </div>

          {/* All Color Spaces */}
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {[
              ['HEX', hex.toUpperCase()],
              ['RGB', `rgb(${r}, ${g}, ${b})`],
              ['HSL', `hsl(${h}, ${s}%, ${l}%)`],
              ['OKLCH', `oklch(${oklch[0]}% ${oklch[1]} ${oklch[2]})`],
              ['CMYK', `cmyk(${cmyk[0]}%, ${cmyk[1]}%, ${cmyk[2]}%, ${cmyk[3]}%)`],
            ].map(([label, val]) => (
              <div key={label} className="py-2.5 flex items-center justify-between gap-4">
                <span className="text-slate-500 font-medium">{label}</span>
                <div className="flex items-center gap-2">
                  <code className="font-mono text-slate-900 dark:text-slate-100 tabular-nums">
                    {val}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyVal(label, val)}
                    className="p-1 text-slate-400 hover:text-blue-600"
                    aria-label={`Copy ${label}`}
                  >
                    {copiedKey === label ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* WCAG Contrast Checker */}
        <div className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              WCAG 2.1 Contrast Audit
            </h2>
            <button
              type="button"
              onClick={() => {
                const prevFg = hex;
                setHex(contrastBg);
                setHexDraft(contrastBg);
                setContrastBg(prevFg);
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              Swap FG / BG
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-500 mb-1">Foreground</label>
              <div className="flex items-center gap-2 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg font-mono">
                <span
                  className="w-4 h-4 rounded border border-slate-300 shrink-0"
                  style={{backgroundColor: hex}}
                />
                <span>{hex.toUpperCase()}</span>
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Background</label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={contrastBg}
                  onChange={(e) => setContrastBg(e.target.value)}
                  className="w-8 h-8 rounded border border-slate-200 dark:border-slate-700 cursor-pointer shrink-0"
                />
                <input
                  type="text"
                  value={contrastBg}
                  onChange={(e) => {
                    const norm = normalizeHex(e.target.value);
                    if (norm) setContrastBg(norm);
                  }}
                  className="flex-1 px-2.5 py-1.5 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div
            className="rounded-xl p-5 border border-slate-200 dark:border-slate-800 space-y-2"
            style={{backgroundColor: contrastBg, color: hex}}
          >
            <div className="text-lg font-bold">Large Heading Text (24px Bold)</div>
            <p className="text-sm leading-relaxed">
              Body copy legibility sample. WCAG AA requires 4.5:1 for normal text and 3.0:1 for
              large text and UI components.
            </p>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            <div>
              <div className="text-xs text-slate-500">Contrast Ratio</div>
              <div className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {contrastRatio.toFixed(2)}:1
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-medium">
              {[
                ['AA Normal (4.5)', contrastRatio >= 4.5],
                ['AAA Normal (7.0)', contrastRatio >= 7.0],
                ['AA Large (3.0)', contrastRatio >= 3.0],
                ['AAA Large (4.5)', contrastRatio >= 4.5],
              ].map(([label, pass]) => (
                <div
                  key={label as string}
                  className={`px-2.5 py-1.5 rounded-md border ${
                    pass
                      ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                  }`}
                >
                  {label as string}: {pass ? 'Pass' : 'Fail'}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tint / Shade Ramp & Harmonies */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            50–950 Tint & Shade Scale
          </h2>
          <button
            type="button"
            onClick={() => {
              const cssVars = shadeScale
                .map((st) => `  --color-brand-${st.label}: ${st.hex};`)
                .join('\n');
              copyVal('css-scale', `:root {\n${cssVars}\n}`);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {copiedKey === 'css-scale' ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedKey === 'css-scale' ? 'Copied CSS Vars' : 'Copy CSS Variables'}
          </button>
        </div>

        <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-11 gap-2">
          {shadeScale.map((st) => (
            <button
              key={st.label}
              type="button"
              onClick={() => copyVal(`shade-${st.label}`, st.hex)}
              className="group text-left space-y-1.5"
            >
              <div
                className="h-14 rounded-lg border border-slate-200/70 dark:border-slate-700/70 transition-transform group-hover:scale-[1.03]"
                style={{backgroundColor: st.hex}}
              />
              <div className="text-[11px] font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                {st.label}
              </div>
              <div className="font-mono text-[11px] text-slate-500 uppercase">{st.hex}</div>
            </button>
          ))}
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {harmonies.map((group) => (
            <div key={group.name} className="space-y-2">
              <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {group.name}
              </div>
              <div className="flex rounded-lg overflow-hidden border border-slate-200 dark:border-slate-800 h-11">
                {group.colors.map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setHex(c);
                      setHexDraft(c);
                    }}
                    className="flex-1 h-full transition-opacity hover:opacity-90"
                    style={{backgroundColor: c}}
                    title={`Select ${c}`}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Gradient Studio */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            CSS Gradient Builder
          </h2>
          <button
            type="button"
            onClick={() => copyVal('gradient', `background-image: ${gradientCss};`)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700"
          >
            {copiedKey === 'gradient' ? (
              <Check className="w-3.5 h-3.5" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            {copiedKey === 'gradient' ? 'Copied CSS' : 'Copy CSS'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Start</span>
            <input
              type="color"
              value={gradStart}
              onChange={(e) => setGradStart(e.target.value)}
              className="w-8 h-8 rounded border border-slate-200 cursor-pointer"
            />
            <code className="font-mono">{gradStart}</code>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-500">End</span>
            <input
              type="color"
              value={gradEnd}
              onChange={(e) => setGradEnd(e.target.value)}
              className="w-8 h-8 rounded border border-slate-200 cursor-pointer"
            />
            <code className="font-mono">{gradEnd}</code>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-slate-500 whitespace-nowrap">Angle {gradAngle}°</span>
            <input
              type="range"
              min={0}
              max={360}
              value={gradAngle}
              onChange={(e) => setGradAngle(Number(e.target.value))}
              className="flex-1 accent-blue-600"
            />
          </div>
        </div>

        <div
          className="h-24 rounded-xl border border-slate-200 dark:border-slate-800"
          style={{backgroundImage: gradientCss}}
        />
        <code className="block font-mono text-xs text-slate-600 dark:text-slate-400">
          background-image: {gradientCss};
        </code>
      </div>
    </div>
  );
};
