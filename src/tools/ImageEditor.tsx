import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Check,
  Copy,
  Download,
  FileSearch,
  FlipHorizontal,
  FlipVertical,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Upload,
} from 'lucide-react';
import {HandoffPayload} from '../types/tools';
import {downloadBlob, replaceFileExtension} from '../utils/formatters';

interface ImageEditorProps {
  incomingFile?: File | null;
  onConsumeHandoff?: () => void;
  onHandoff: (payload: Omit<HandoffPayload, 'nonce'>) => void;
  onLogActivity: (summary: string) => void;
}

interface EditorState {
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
  sepia: number;
  grayscale: number;
  hueRotate: number;
  invert: number;
  vignette: number;
  rotate90: number;
  straighten: number;
  flipH: boolean;
  flipV: boolean;
  cropAspect: 'original' | '1:1' | '16:9' | '4:3' | '3:2' | '9:16';
  watermarkText: string;
  watermarkColor: string;
  watermarkOpacity: number;
  watermarkPosition: 'bottom-right' | 'bottom-left' | 'center';
}

const DEFAULT_STATE: EditorState = {
  brightness: 100,
  contrast: 100,
  saturation: 100,
  blur: 0,
  sepia: 0,
  grayscale: 0,
  hueRotate: 0,
  invert: 0,
  vignette: 0,
  rotate90: 0,
  straighten: 0,
  flipH: false,
  flipV: false,
  cropAspect: 'original',
  watermarkText: '',
  watermarkColor: '#ffffff',
  watermarkOpacity: 0.75,
  watermarkPosition: 'bottom-right',
};

function createBuiltInSampleImage(): Promise<HTMLImageElement> {
  return new Promise((resolve) => {
    const c = document.createElement('canvas');
    c.width = 1200;
    c.height = 800;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createLinearGradient(0, 0, 1200, 800);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.45, '#1d4ed8');
    grad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1200, 800);

    // Architectural geometric arcs
    ctx.strokeStyle = 'rgba(255,255,255,0.18)';
    ctx.lineWidth = 2;
    for (let r = 120; r <= 720; r += 90) {
      ctx.beginPath();
      ctx.arc(820, 440, r, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Horizon hills
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.bezierCurveTo(320, 440, 620, 620, 1200, 480);
    ctx.lineTo(1200, 800);
    ctx.lineTo(0, 800);
    ctx.closePath();
    ctx.fill();

    // Sun disc
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    ctx.arc(820, 290, 68, 0, Math.PI * 2);
    ctx.fill();

    const img = new Image();
    img.onload = () => resolve(img);
    img.src = c.toDataURL('image/png');
  });
}

export const ImageEditor: React.FC<ImageEditorProps> = ({
  incomingFile,
  onConsumeHandoff,
  onHandoff,
  onLogActivity,
}) => {
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [fileName, setFileName] = useState('sample-studio.png');
  const [state, setState] = useState<EditorState>(DEFAULT_STATE);
  const [exportFormat, setExportFormat] = useState<'image/png' | 'image/jpeg' | 'image/webp'>(
    'image/png',
  );
  const [exportQuality, setExportQuality] = useState(0.92);
  const [resizeScale, setResizeScale] = useState(1);
  const [compareMode, setCompareMode] = useState(false);
  const [comparePos, setComparePos] = useState(50);
  const [copiedImg, setCopiedImg] = useState(false);
  const [outputDimensions, setOutputDimensions] = useState({w: 1200, h: 800});

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const origCanvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadFile = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setSourceImg(img);
      setFileName(file.name);
      setState(DEFAULT_STATE);
      setResizeScale(1);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, []);

  useEffect(() => {
    if (incomingFile && incomingFile.type.startsWith('image/')) {
      loadFile(incomingFile);
      onConsumeHandoff?.();
    }
  }, [incomingFile, loadFile, onConsumeHandoff]);

  useEffect(() => {
    if (!sourceImg) {
      createBuiltInSampleImage().then((img) => setSourceImg(img));
    }
  }, [sourceImg]);

  const computeCropRect = useCallback(
    (imgW: number, imgH: number) => {
      const aspectMap: Record<EditorState['cropAspect'], number | null> = {
        original: null,
        '1:1': 1,
        '16:9': 16 / 9,
        '4:3': 4 / 3,
        '3:2': 3 / 2,
        '9:16': 9 / 16,
      };
      const targetRatio = aspectMap[state.cropAspect];
      if (!targetRatio) return {sx: 0, sy: 0, sw: imgW, sh: imgH};

      const currentRatio = imgW / imgH;
      if (currentRatio > targetRatio) {
        const sw = Math.round(imgH * targetRatio);
        return {sx: Math.round((imgW - sw) / 2), sy: 0, sw, sh: imgH};
      }
      const sh = Math.round(imgW / targetRatio);
      return {sx: 0, sy: Math.round((imgH - sh) / 2), sw: imgW, sh};
    },
    [state.cropAspect],
  );

  const renderCanvas = useCallback(
    (targetCanvas: HTMLCanvasElement, scaleMultiplier: number, applyEdits: boolean) => {
      if (!sourceImg) return;
      const {sx, sy, sw, sh} = computeCropRect(sourceImg.naturalWidth, sourceImg.naturalHeight);
      const isQuarterRotated = Math.abs(state.rotate90) % 180 === 90;
      const baseW = isQuarterRotated ? sh : sw;
      const baseH = isQuarterRotated ? sw : sh;
      const outW = Math.max(1, Math.round(baseW * scaleMultiplier));
      const outH = Math.max(1, Math.round(baseH * scaleMultiplier));

      targetCanvas.width = outW;
      targetCanvas.height = outH;
      const ctx = targetCanvas.getContext('2d');
      if (!ctx) return;

      ctx.clearRect(0, 0, outW, outH);
      ctx.save();

      if (applyEdits) {
        ctx.filter = [
          `brightness(${state.brightness}%)`,
          `contrast(${state.contrast}%)`,
          `saturate(${state.saturation}%)`,
          `blur(${state.blur}px)`,
          `sepia(${state.sepia}%)`,
          `grayscale(${state.grayscale}%)`,
          `hue-rotate(${state.hueRotate}deg)`,
          `invert(${state.invert}%)`,
        ].join(' ');
      }

      ctx.translate(outW / 2, outH / 2);
      const totalRad = ((state.rotate90 + (applyEdits ? state.straighten : 0)) * Math.PI) / 180;
      ctx.rotate(totalRad);
      ctx.scale(state.flipH ? -1 : 1, state.flipV ? -1 : 1);

      // Slight zoom during straighten so corners stay filled
      const straightenZoom =
        applyEdits && state.straighten !== 0
          ? 1 + Math.abs(Math.sin((state.straighten * Math.PI) / 180)) * 0.45
          : 1;

      const drawW = sw * scaleMultiplier * straightenZoom;
      const drawH = sh * scaleMultiplier * straightenZoom;
      ctx.drawImage(sourceImg, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      if (applyEdits && state.vignette > 0) {
        const radGrad = ctx.createRadialGradient(
          outW / 2,
          outH / 2,
          Math.min(outW, outH) * 0.25,
          outW / 2,
          outH / 2,
          Math.max(outW, outH) * 0.72,
        );
        radGrad.addColorStop(0, 'rgba(0,0,0,0)');
        radGrad.addColorStop(1, `rgba(0,0,0,${(state.vignette / 100) * 0.85})`);
        ctx.fillStyle = radGrad;
        ctx.fillRect(0, 0, outW, outH);
      }

      if (applyEdits && state.watermarkText.trim()) {
        ctx.save();
        const fontSize = Math.max(16, Math.round(Math.min(outW, outH) * 0.045));
        ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", sans-serif`;
        ctx.globalAlpha = state.watermarkOpacity;
        ctx.fillStyle = state.watermarkColor;
        ctx.shadowColor = 'rgba(0,0,0,0.45)';
        ctx.shadowBlur = 6;
        const pad = Math.round(fontSize * 0.9);
        if (state.watermarkPosition === 'center') {
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(state.watermarkText, outW / 2, outH / 2);
        } else if (state.watermarkPosition === 'bottom-left') {
          ctx.textAlign = 'left';
          ctx.textBaseline = 'bottom';
          ctx.fillText(state.watermarkText, pad, outH - pad);
        } else {
          ctx.textAlign = 'right';
          ctx.textBaseline = 'bottom';
          ctx.fillText(state.watermarkText, outW - pad, outH - pad);
        }
        ctx.restore();
      }

      if (applyEdits) {
        setOutputDimensions({w: outW, h: outH});
      }
    },
    [sourceImg, state, computeCropRect],
  );

  useEffect(() => {
    if (canvasRef.current) {
      renderCanvas(canvasRef.current, resizeScale, true);
    }
    if (compareMode && origCanvasRef.current) {
      renderCanvas(origCanvasRef.current, resizeScale, false);
    }
  }, [renderCanvas, resizeScale, compareMode]);

  const exportCanvasBlob = (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      if (!canvasRef.current) return resolve(null);
      canvasRef.current.toBlob(
        (blob) => resolve(blob),
        exportFormat,
        exportFormat === 'image/png' ? undefined : exportQuality,
      );
    });
  };

  const handleDownload = async () => {
    const blob = await exportCanvasBlob();
    if (!blob) return;
    const ext =
      exportFormat === 'image/png' ? 'png' : exportFormat === 'image/jpeg' ? 'jpg' : 'webp';
    const outName = replaceFileExtension(fileName, `edited.${ext}`);
    downloadBlob(blob, outName);
    onLogActivity(`Edited & exported ${outName} (${outputDimensions.w}×${outputDimensions.h})`);
  };

  const handleCopyImage = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({'image/png': blob})]);
        setCopiedImg(true);
        setTimeout(() => setCopiedImg(false), 1500);
      } catch {
        // Fallback: ignore if clipboard image API restricted
      }
    }, 'image/png');
  };

  const handleInspectOutput = async () => {
    const blob = await exportCanvasBlob();
    if (!blob) return;
    const ext =
      exportFormat === 'image/png' ? 'png' : exportFormat === 'image/jpeg' ? 'jpg' : 'webp';
    const outFile = new File([blob], replaceFileExtension(fileName, `edited.${ext}`), {
      type: blob.type,
    });
    onHandoff({target: 'file-inspector', file: outFile});
  };

  const applyPreset = (preset: 'vivid' | 'mono' | 'warm' | 'crisp') => {
    if (preset === 'vivid') {
      setState((s) => ({...s, brightness: 105, contrast: 115, saturation: 135, sepia: 0, grayscale: 0}));
    } else if (preset === 'mono') {
      setState((s) => ({...s, grayscale: 100, contrast: 120, brightness: 102, sepia: 0}));
    } else if (preset === 'warm') {
      setState((s) => ({...s, sepia: 32, saturation: 112, brightness: 104, vignette: 24, grayscale: 0}));
    } else if (preset === 'crisp') {
      setState((s) => ({...s, contrast: 128, brightness: 104, saturation: 108, vignette: 12, grayscale: 0}));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Image Editor</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
            {fileName} · Output {outputDimensions.w} × {outputDimensions.h}px
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) loadFile(f);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" />
            Open Image
          </button>
          <button
            type="button"
            onClick={() => setCompareMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg whitespace-nowrap ${
              compareMode
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
            }`}
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
            Compare
          </button>
          <button
            type="button"
            onClick={() => {
              setState(DEFAULT_STATE);
              setResizeScale(1);
            }}
            className="px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            Reset
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Canvas Viewport */}
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f && f.type.startsWith('image/')) loadFile(f);
          }}
          className="xl:col-span-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col gap-3"
        >
          <div className="relative w-full min-h-[420px] max-h-[620px] rounded-lg checkerboard border border-slate-200 dark:border-slate-800 flex items-center justify-center overflow-hidden p-4">
            <div className="relative max-w-full max-h-[560px] flex items-center justify-center">
              <canvas
                ref={canvasRef}
                className="max-w-full max-h-[560px] w-auto h-auto object-contain rounded shadow-sm"
              />
              {compareMode && (
                <canvas
                  ref={origCanvasRef}
                  style={{clipPath: `inset(0 ${100 - comparePos}% 0 0)`}}
                  className="absolute inset-0 max-w-full max-h-[560px] w-auto h-auto object-contain rounded pointer-events-none"
                />
              )}
            </div>
          </div>

          {compareMode && (
            <div className="flex items-center gap-3 px-2 text-xs">
              <span className="text-slate-500 whitespace-nowrap">Original</span>
              <input
                type="range"
                min={0}
                max={100}
                value={comparePos}
                onChange={(e) => setComparePos(Number(e.target.value))}
                className="flex-1 accent-blue-600"
              />
              <span className="text-slate-500 whitespace-nowrap">Edited</span>
            </div>
          )}

          {/* Quick Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={exportFormat}
                onChange={(e) =>
                  setExportFormat(e.target.value as 'image/png' | 'image/jpeg' | 'image/webp')
                }
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
              >
                <option value="image/png">PNG (Lossless)</option>
                <option value="image/jpeg">JPEG</option>
                <option value="image/webp">WebP</option>
              </select>

              {exportFormat !== 'image/png' && (
                <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                  <span>Quality</span>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.04}
                    value={exportQuality}
                    onChange={(e) => setExportQuality(parseFloat(e.target.value))}
                    className="w-24 accent-blue-600"
                  />
                  <span className="font-mono tabular-nums">
                    {Math.round(exportQuality * 100)}%
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyImage}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                {copiedImg ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedImg ? 'Copied PNG' : 'Copy PNG'}
              </button>
              <button
                type="button"
                onClick={handleInspectOutput}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                <FileSearch className="w-3.5 h-3.5" />
                Inspect Output
              </button>
            </div>
          </div>
        </div>

        {/* Inspector / Controls Panel */}
        <div className="xl:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5 max-h-[700px] overflow-y-auto">
          {/* Transform */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
              Transform & Crop
            </h2>

            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setState((s) => ({...s, rotate90: (s.rotate90 - 90) % 360}))}
                className="flex flex-col items-center gap-1 py-2 text-[11px] border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                -90°
              </button>
              <button
                type="button"
                onClick={() => setState((s) => ({...s, rotate90: (s.rotate90 + 90) % 360}))}
                className="flex flex-col items-center gap-1 py-2 text-[11px] border border-slate-200 dark:border-slate-800 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCw className="w-3.5 h-3.5" />
                +90°
              </button>
              <button
                type="button"
                onClick={() => setState((s) => ({...s, flipH: !s.flipH}))}
                className={`flex flex-col items-center gap-1 py-2 text-[11px] border rounded-lg ${
                  state.flipH
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <FlipHorizontal className="w-3.5 h-3.5" />
                Flip H
              </button>
              <button
                type="button"
                onClick={() => setState((s) => ({...s, flipV: !s.flipV}))}
                className={`flex flex-col items-center gap-1 py-2 text-[11px] border rounded-lg ${
                  state.flipV
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <FlipVertical className="w-3.5 h-3.5" />
                Flip V
              </button>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Crop Aspect</span>
                <span className="text-slate-500">{state.cropAspect}</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['original', '1:1', '16:9', '4:3', '3:2', '9:16'] as const).map((ratio) => (
                  <button
                    key={ratio}
                    type="button"
                    onClick={() => setState((s) => ({...s, cropAspect: ratio}))}
                    className={`py-1.5 text-xs rounded-md border ${
                      state.cropAspect === ratio
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-medium'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {ratio}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Straighten</span>
                <span className="font-mono tabular-nums text-slate-500">{state.straighten}°</span>
              </div>
              <input
                type="range"
                min={-45}
                max={45}
                step={1}
                value={state.straighten}
                onChange={(e) => setState((s) => ({...s, straighten: Number(e.target.value)}))}
                className="w-full accent-blue-600"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-600 dark:text-slate-400">Output Scale</span>
                <span className="font-mono tabular-nums text-slate-500">
                  {Math.round(resizeScale * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.25}
                max={1.5}
                step={0.05}
                value={resizeScale}
                onChange={(e) => setResizeScale(parseFloat(e.target.value))}
                className="w-full accent-blue-600"
              />
            </div>
          </div>

          {/* Presets */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Quick Presets
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  ['vivid', 'Vivid'],
                  ['crisp', 'Crisp'],
                  ['warm', 'Warm'],
                  ['mono', 'Mono'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => applyPreset(key)}
                  className="py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-800 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Color & Tone Sliders */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Tone & Filter Adjustments
            </div>

            {(
              [
                ['brightness', 'Brightness', 20, 200, '%'],
                ['contrast', 'Contrast', 20, 200, '%'],
                ['saturation', 'Saturation', 0, 200, '%'],
                ['hueRotate', 'Hue Shift', -180, 180, '°'],
                ['blur', 'Blur', 0, 16, 'px'],
                ['sepia', 'Sepia', 0, 100, '%'],
                ['grayscale', 'Grayscale', 0, 100, '%'],
                ['vignette', 'Vignette', 0, 100, '%'],
              ] as const
            ).map(([key, label, min, max, unit]) => (
              <div key={key}>
                <div className="flex justify-between text-xs mb-0.5">
                  <span className="text-slate-600 dark:text-slate-400">{label}</span>
                  <span className="font-mono tabular-nums text-slate-500">
                    {state[key]}
                    {unit}
                  </span>
                </div>
                <input
                  type="range"
                  min={min}
                  max={max}
                  value={state[key]}
                  onChange={(e) =>
                    setState((s) => ({...s, [key]: Number(e.target.value)}))
                  }
                  className="w-full accent-blue-600"
                />
              </div>
            ))}
          </div>

          {/* Text Watermark Overlay */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Caption / Watermark
            </div>
            <input
              type="text"
              value={state.watermarkText}
              onChange={(e) => setState((s) => ({...s, watermarkText: e.target.value}))}
              placeholder="Optional overlay text..."
              className="w-full px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100"
            />
            {state.watermarkText && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <select
                  value={state.watermarkPosition}
                  onChange={(e) =>
                    setState((s) => ({
                      ...s,
                      watermarkPosition: e.target.value as EditorState['watermarkPosition'],
                    }))
                  }
                  className="px-2 py-1 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded text-slate-800 dark:text-slate-200"
                >
                  <option value="bottom-right">Bottom Right</option>
                  <option value="bottom-left">Bottom Left</option>
                  <option value="center">Center</option>
                </select>
                <input
                  type="color"
                  value={state.watermarkColor}
                  onChange={(e) => setState((s) => ({...s, watermarkColor: e.target.value}))}
                  className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 cursor-pointer"
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
