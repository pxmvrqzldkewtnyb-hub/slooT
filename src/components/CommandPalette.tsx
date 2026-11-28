import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowRight,
  Calculator,
  FileCode2,
  FileSearch,
  Home,
  Image as ImageIcon,
  Moon,
  Palette,
  QrCode,
  RefreshCw,
  Ruler,
  Search,
  Sun,
  Type,
  X,
} from 'lucide-react';
import {TOOLS_REGISTRY, ToolId} from '../types/tools';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTool: (id: ToolId) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

export function getToolIcon(id: ToolId, className = 'w-4 h-4') {
  switch (id) {
    case 'dashboard':
      return <Home className={className} />;
    case 'file-converter':
      return <RefreshCw className={className} />;
    case 'image-editor':
      return <ImageIcon className={className} />;
    case 'qr-generator':
      return <QrCode className={className} />;
    case 'text-tools':
      return <Type className={className} />;
    case 'calculators':
      return <Calculator className={className} />;
    case 'file-inspector':
      return <FileSearch className={className} />;
    case 'color-tools':
      return <Palette className={className} />;
    case 'unit-converter':
      return <Ruler className={className} />;
    default:
      return <FileCode2 className={className} />;
  }
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  isOpen,
  onClose,
  onSelectTool,
  isDark,
  onToggleTheme,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = [
      {
        id: 'dashboard' as ToolId,
        label: 'Dashboard Overview',
        subtitle: 'All utilities, quick drop intake & recent activity',
        keywords: ['home', 'overview', 'all'],
        action: () => onSelectTool('dashboard'),
      },
      ...TOOLS_REGISTRY.map((t) => ({
        id: t.id,
        label: t.name,
        subtitle: t.description,
        keywords: [t.category.toLowerCase(), ...t.keywords],
        action: () => onSelectTool(t.id),
      })),
      {
        id: 'theme' as const,
        label: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        subtitle: 'Toggle workspace surface appearance',
        keywords: ['dark', 'light', 'theme', 'appearance'],
        action: onToggleTheme,
      },
    ];

    if (!q) return base;
    return base.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.some((k) => k.includes(q)),
    );
  }, [query, isDark, onSelectTool, onToggleTheme]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].action();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Quick command switcher"
    >
      <div
        className="w-full max-w-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to tool or search capability (e.g. hex, csv, crop, wifi, rem)..."
            className="w-full bg-transparent text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md"
            aria-label="Close search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5">
          {items.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No matching tools found for "{query}".
            </div>
          ) : (
            items.map((item, idx) => {
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    item.action();
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                    selected
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="shrink-0 text-slate-500 dark:text-slate-400">
                      {item.id === 'theme' ? (
                        isDark ? (
                          <Sun className="w-4 h-4" />
                        ) : (
                          <Moon className="w-4 h-4" />
                        )
                      ) : (
                        getToolIcon(item.id, 'w-4 h-4')
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{item.label}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className={`w-4 h-4 shrink-0 ${selected ? 'opacity-100' : 'opacity-0'}`} />
                </button>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>Use ↑↓ to navigate · Enter to open</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
};
