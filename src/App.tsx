import React, {useCallback, useEffect, useState} from 'react';
import {Menu, Moon, Pin, Search, Sun, X} from 'lucide-react';
import {CommandPalette, getToolIcon} from './components/CommandPalette';
import {DashboardHome} from './components/DashboardHome';
import {Calculators} from './tools/Calculators';
import {ColorTools} from './tools/ColorTools';
import {FileConverter} from './tools/FileConverter';
import {FileInspector} from './tools/FileInspector';
import {ImageEditor} from './tools/ImageEditor';
import {QrGenerator} from './tools/QrGenerator';
import {TextTools} from './tools/TextTools';
import {UnitConverter} from './tools/UnitConverter';
import {ActivityEntry, HandoffPayload, TOOLS_REGISTRY, ToolId} from './types/tools';

const STORAGE_FAVS_KEY = 'benchwork_favorites_v1';
const STORAGE_ACTIVITY_KEY = 'benchwork_activity_v1';
const STORAGE_THEME_KEY = 'benchwork_theme_v1';

const CATEGORY_ORDER = ['Files & Media', 'Text & Code', 'Math & Science', 'Design'] as const;

export default function App() {
  const [activeTool, setActiveTool] = useState<ToolId>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [handoff, setHandoff] = useState<HandoffPayload | null>(null);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  const [favorites, setFavorites] = useState<ToolId[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_FAVS_KEY);
      return raw ? (JSON.parse(raw) as ToolId[]) : ['file-converter', 'image-editor'];
    } catch {
      return ['file-converter', 'image-editor'];
    }
  });

  const [activities, setActivities] = useState<ActivityEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_ACTIVITY_KEY);
      return raw ? (JSON.parse(raw) as ActivityEntry[]) : [];
    } catch {
      return [];
    }
  });

  // Sync theme class on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  // Persist favorites
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FAVS_KEY, JSON.stringify(favorites));
    } catch {
      // Ignore
    }
  }, [favorites]);

  // Persist activity
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ACTIVITY_KEY, JSON.stringify(activities));
    } catch {
      // Ignore
    }
  }, [activities]);

  // Global Cmd/Ctrl+K command palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const selectTool = useCallback((id: ToolId) => {
    setActiveTool(id);
    setMobileMenuOpen(false);
  }, []);

  const toggleFavorite = useCallback((id: ToolId) => {
    setFavorites((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }, []);

  const logActivity = useCallback((toolId: ToolId, summary: string) => {
    const tool = TOOLS_REGISTRY.find((t) => t.id === toolId);
    const entry: ActivityEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      toolId,
      toolName: tool?.name ?? 'Utility',
      summary,
      timestamp: Date.now(),
    };
    setActivities((prev) => [entry, ...prev].slice(0, 20));
  }, []);

  const handleHandoff = useCallback((payload: Omit<HandoffPayload, 'nonce'>) => {
    setHandoff({...payload, nonce: Date.now()});
    setActiveTool(payload.target);
    setMobileMenuOpen(false);
  }, []);

  const consumeHandoff = useCallback(() => {
    setHandoff(null);
  }, []);

  const activeToolMeta = TOOLS_REGISTRY.find((t) => t.id === activeTool);

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => selectTool('dashboard')}
          className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-50 font-display whitespace-nowrap shrink-0"
        >
          Benchwork
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="p-3 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setPaletteOpen(true)}
          className="w-full flex items-center justify-between gap-2 px-3 py-2 text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg hover:border-slate-300 dark:hover:border-slate-700 transition-colors"
        >
          <span className="inline-flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span>Quick switch...</span>
          </span>
          <span className="font-mono text-[11px] text-slate-400 shrink-0">⌘K</span>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto p-3 space-y-5" aria-label="Utilities navigation">
        <div>
          <button
            type="button"
            onClick={() => selectTool('dashboard')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
              activeTool === 'dashboard'
                ? 'bg-blue-600 text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
            }`}
          >
            {getToolIcon('dashboard', 'w-4 h-4 shrink-0')}
            <span className="truncate">Dashboard Overview</span>
          </button>
        </div>

        {CATEGORY_ORDER.map((category) => {
          const group = TOOLS_REGISTRY.filter((t) => t.category === category);
          return (
            <div key={category} className="space-y-1">
              <div className="px-3 text-[11px] font-medium text-slate-400 dark:text-slate-500">
                {category}
              </div>
              {group.map((tool) => {
                const isActive = activeTool === tool.id;
                const isPinned = favorites.includes(tool.id);
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => selectTool(tool.id)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-xs font-medium rounded-lg transition-colors ${
                      isActive
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {getToolIcon(tool.id, 'w-4 h-4 shrink-0')}
                      <span className="truncate">{tool.name}</span>
                    </span>
                    {isPinned && !isActive && (
                      <Pin className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-slate-950/50"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="w-64 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full"
            onClick={(e) => e.stopPropagation()}
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-4 sm:px-6 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-8 sticky top-0 z-30">
          {/* Left: Contextual Breadcrumbs */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <button
                type="button"
                onClick={() => selectTool('dashboard')}
                className="text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
              >
                Benchwork
              </button>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {activeTool === 'dashboard' ? 'Overview' : activeToolMeta?.name}
              </span>
            </div>
          </div>

          {/* Right: 1 Primary Action + Theme Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              className="p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 rounded-lg hover:bg-slate-800 dark:hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
            >
              All Tools (⌘K)
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
          {activeTool === 'dashboard' && (
            <DashboardHome
              onSelectTool={selectTool}
              onHandoff={handleHandoff}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              activities={activities}
              onClearActivities={() => setActivities([])}
            />
          )}

          {activeTool === 'file-converter' && (
            <FileConverter
              incomingFile={handoff?.target === 'file-converter' ? handoff.file : null}
              onConsumeHandoff={consumeHandoff}
              onHandoff={handleHandoff}
              onLogActivity={(s) => logActivity('file-converter', s)}
            />
          )}

          {activeTool === 'image-editor' && (
            <ImageEditor
              incomingFile={handoff?.target === 'image-editor' ? handoff.file : null}
              onConsumeHandoff={consumeHandoff}
              onHandoff={handleHandoff}
              onLogActivity={(s) => logActivity('image-editor', s)}
            />
          )}

          {activeTool === 'qr-generator' && (
            <QrGenerator
              incomingText={handoff?.target === 'qr-generator' ? handoff.text : null}
              incomingColor={
                handoff?.target === 'qr-generator' && handoff.colorHex
                  ? {hex: handoff.colorHex, role: handoff.colorRole}
                  : null
              }
              onConsumeHandoff={consumeHandoff}
              onHandoff={handleHandoff}
              onLogActivity={(s) => logActivity('qr-generator', s)}
            />
          )}

          {activeTool === 'text-tools' && (
            <TextTools
              incomingText={handoff?.target === 'text-tools' ? handoff.text : null}
              incomingFile={handoff?.target === 'text-tools' ? handoff.file : null}
              onConsumeHandoff={consumeHandoff}
              onHandoff={handleHandoff}
              onLogActivity={(s) => logActivity('text-tools', s)}
            />
          )}

          {activeTool === 'calculators' && (
            <Calculators onLogActivity={(s) => logActivity('calculators', s)} />
          )}

          {activeTool === 'file-inspector' && (
            <FileInspector
              incomingFile={handoff?.target === 'file-inspector' ? handoff.file : null}
              onConsumeHandoff={consumeHandoff}
              onHandoff={handleHandoff}
              onLogActivity={(s) => logActivity('file-inspector', s)}
            />
          )}

          {activeTool === 'color-tools' && (
            <ColorTools
              incomingHex={handoff?.target === 'color-tools' ? handoff.colorHex : null}
              onConsumeHandoff={consumeHandoff}
              onHandoff={handleHandoff}
              onLogActivity={(s) => logActivity('color-tools', s)}
            />
          )}

          {activeTool === 'unit-converter' && (
            <UnitConverter onLogActivity={(s) => logActivity('unit-converter', s)} />
          )}
        </main>
      </div>

      <CommandPalette
        isOpen={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectTool={selectTool}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
      />
    </div>
  );
}
