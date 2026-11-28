import React, {useMemo, useRef, useState} from 'react';
import {
  ArrowUpRight,
  Clock,
  Pin,
  PinOff,
  Trash2,
  Upload,
} from 'lucide-react';
import {ActivityEntry, HandoffPayload, TOOLS_REGISTRY, ToolId, ToolMeta} from '../types/tools';
import {formatBytes, formatRelativeTime} from '../utils/formatters';
import {getToolIcon} from './CommandPalette';

interface DashboardHomeProps {
  onSelectTool: (id: ToolId) => void;
  onHandoff: (payload: Omit<HandoffPayload, 'nonce'>) => void;
  favorites: ToolId[];
  onToggleFavorite: (id: ToolId) => void;
  activities: ActivityEntry[];
  onClearActivities: () => void;
}

const CATEGORIES = ['All', 'Files & Media', 'Text & Code', 'Math & Science', 'Design'] as const;

export const DashboardHome: React.FC<DashboardHomeProps> = ({
  onSelectTool,
  onHandoff,
  favorites,
  onToggleFavorite,
  activities,
  onClearActivities,
}) => {
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('All');
  const [search, setSearch] = useState('');
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [quickText, setQuickText] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredTools = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = TOOLS_REGISTRY.filter((t) => {
      if (category !== 'All' && t.category !== category) return false;
      if (!q) return true;
      return (
        t.name.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q) ||
        t.keywords.some((k) => k.includes(q))
      );
    });

    // Sort pinned tools first while preserving registry order
    return [...list].sort((a, b) => {
      const aFav = favorites.includes(a.id) ? 0 : 1;
      const bFav = favorites.includes(b.id) ? 0 : 1;
      return aFav - bFav;
    });
  }, [category, search, favorites]);

  const handleFileIntake = (file: File | undefined) => {
    if (!file) return;
    setStagedFile(file);
  };

  const isImageFile = stagedFile ? stagedFile.type.startsWith('image/') : false;
  const isTextLike = stagedFile
    ? /\.(json|csv|tsv|txt|md|xml|html|svg|css|js|ts)$/i.test(stagedFile.name) ||
      stagedFile.type.startsWith('text/')
    : false;

  const routeStagedFile = (target: ToolId) => {
    if (!stagedFile) return;
    onHandoff({target, file: stagedFile});
  };

  const renderToolCard = (tool: ToolMeta) => {
    const isPinned = favorites.includes(tool.id);
    return (
      <div
        key={tool.id}
        className="group relative flex flex-col justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-blue-400 dark:hover:border-blue-600 transition-colors"
      >
        <div>
          <div className="flex items-start justify-between gap-3 mb-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0 group-hover:bg-blue-50 group-hover:text-blue-600 dark:group-hover:bg-blue-950/60 dark:group-hover:text-blue-400 transition-colors">
                {getToolIcon(tool.id, 'w-4 h-4')}
              </div>
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                  {tool.name}
                </h3>
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {tool.category}
                  {isPinned ? ' · Pinned' : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(tool.id);
              }}
              className={`p-1.5 rounded-md transition-colors shrink-0 ${
                isPinned
                  ? 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/50'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
              title={isPinned ? 'Unpin tool' : 'Pin tool to top'}
              aria-label={isPinned ? `Unpin ${tool.name}` : `Pin ${tool.name}`}
            >
              {isPinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
            </button>
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed mb-5">
            {tool.description}
          </p>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-500 dark:text-slate-400 truncate">
            {tool.keywords.slice(0, 3).join(' · ')}
          </span>
          <button
            type="button"
            onClick={() => onSelectTool(tool.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800 hover:bg-blue-600 hover:text-white dark:hover:bg-blue-600 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            Open
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8">
      {/* Intro + Universal Workflow Intake */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-2">
              Unified Local Workspace
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-50 [text-wrap:balance] mb-3">
              Eight essential utilities in one connected dashboard.
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-2xl">
              Process files, edit images, generate QR codes, transform text, inspect binary bytes,
              check color contrast, and convert units directly in your browser. Outputs pass
              seamlessly between tools without re-uploading.
            </p>
          </div>

          <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800">
            <label
              htmlFor="dashboard-quick-text"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-2"
            >
              Quick text or URL handoff
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="dashboard-quick-text"
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder="Paste a URL, JSON snippet, hex color (#2563EB), or text..."
                className="flex-1 min-w-0 px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={!quickText.trim()}
                  onClick={() => onHandoff({target: 'text-tools', text: quickText})}
                  className="px-3.5 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  Text Tools
                </button>
                <button
                  type="button"
                  disabled={!quickText.trim()}
                  onClick={() => onHandoff({target: 'qr-generator', text: quickText})}
                  className="px-3.5 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                >
                  Make QR
                </button>
                {/^#[0-9a-fA-F]{6}$/.test(quickText.trim()) && (
                  <button
                    type="button"
                    onClick={() =>
                      onHandoff({target: 'color-tools', colorHex: quickText.trim()})
                    }
                    className="px-3.5 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
                  >
                    Inspect Color
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Universal File Router */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleFileIntake(e.dataTransfer.files?.[0]);
          }}
          className={`lg:col-span-5 bg-white dark:bg-slate-900 border rounded-xl p-6 flex flex-col justify-between transition-colors ${
            isDragging
              ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
              : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            onChange={(e) => handleFileIntake(e.target.files?.[0])}
          />

          {!stagedFile ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-4">
              <div className="w-11 h-11 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center mb-3">
                <Upload className="w-5 h-5" />
              </div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-1">
                Quick File Router
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mb-4">
                Drop any image, CSV, JSON, Markdown, ZIP, or binary file here to launch it in the
                right utility.
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-4 py-2 text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Choose File
              </button>
            </div>
          ) : (
            <div className="flex flex-col justify-between h-full gap-4">
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-1">
                      Staged for Routing
                    </div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {stagedFile.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                      {formatBytes(stagedFile.size)} · {stagedFile.type || 'application/octet-stream'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStagedFile(null)}
                    className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 px-2 py-1"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => routeStagedFile('file-inspector')}
                  className="px-3 py-2 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap"
                >
                  Inspect Bytes & Hash
                </button>
                <button
                  type="button"
                  onClick={() => routeStagedFile('file-converter')}
                  className="px-3 py-2 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap"
                >
                  Open in Converter
                </button>
                {isImageFile && (
                  <button
                    type="button"
                    onClick={() => routeStagedFile('image-editor')}
                    className="col-span-2 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Edit in Image Studio
                  </button>
                )}
                {isTextLike && !isImageFile && (
                  <button
                    type="button"
                    onClick={() => routeStagedFile('text-tools')}
                    className="col-span-2 px-3 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-800 dark:text-slate-200 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Load into Text Tools
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Filter Toolbar + 8 Tools Directory */}
      <section className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  category === cat
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter tools..."
            aria-label="Filter tools"
            className="w-full md:w-64 px-3.5 py-2 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {filteredTools.map(renderToolCard)}
        </div>
      </section>

      {/* Recent Activity Log */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center justify-between gap-4 mb-4">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-500 dark:text-slate-400" />
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Recent Workflow Activity
            </h2>
          </div>
          {activities.length > 0 && (
            <button
              type="button"
              onClick={onClearActivities}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear History
            </button>
          )}
        </div>

        {activities.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No completed tasks logged yet. Convert a file, inspect hashes, generate a QR code, or
            run a calculation to record your session history here.
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {activities.slice(0, 8).map((entry) => (
              <div
                key={entry.id}
                className="py-2.5 flex items-center justify-between gap-4 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectTool(entry.toolId)}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    {entry.toolName}
                  </button>
                  <span className="text-slate-700 dark:text-slate-300 truncate">
                    {entry.summary}
                  </span>
                </div>
                <span className="text-slate-400 dark:text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                  {formatRelativeTime(entry.timestamp)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
