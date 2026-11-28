import React, {useMemo, useState} from 'react';
import {ArrowLeftRight, Check, Copy} from 'lucide-react';
import {copyTextToClipboard} from '../utils/formatters';

interface UnitConverterProps {
  onLogActivity: (summary: string) => void;
}

interface UnitDef {
  id: string;
  label: string;
  symbol: string;
  factorToBase: number; // ignored for temperature & css
}

interface CategoryDef {
  id: string;
  name: string;
  units: UnitDef[];
}

const CATEGORIES: CategoryDef[] = [
  {
    id: 'length',
    name: 'Length',
    units: [
      {id: 'm', label: 'Meter', symbol: 'm', factorToBase: 1},
      {id: 'km', label: 'Kilometer', symbol: 'km', factorToBase: 1000},
      {id: 'cm', label: 'Centimeter', symbol: 'cm', factorToBase: 0.01},
      {id: 'mm', label: 'Millimeter', symbol: 'mm', factorToBase: 0.001},
      {id: 'um', label: 'Micrometer', symbol: 'µm', factorToBase: 1e-6},
      {id: 'mi', label: 'Mile', symbol: 'mi', factorToBase: 1609.344},
      {id: 'yd', label: 'Yard', symbol: 'yd', factorToBase: 0.9144},
      {id: 'ft', label: 'Foot', symbol: 'ft', factorToBase: 0.3048},
      {id: 'in', label: 'Inch', symbol: 'in', factorToBase: 0.0254},
      {id: 'nmi', label: 'Nautical Mile', symbol: 'nmi', factorToBase: 1852},
    ],
  },
  {
    id: 'mass',
    name: 'Weight / Mass',
    units: [
      {id: 'kg', label: 'Kilogram', symbol: 'kg', factorToBase: 1},
      {id: 'g', label: 'Gram', symbol: 'g', factorToBase: 0.001},
      {id: 'mg', label: 'Milligram', symbol: 'mg', factorToBase: 1e-6},
      {id: 't', label: 'Metric Ton', symbol: 't', factorToBase: 1000},
      {id: 'lb', label: 'Pound', symbol: 'lb', factorToBase: 0.45359237},
      {id: 'oz', label: 'Ounce', symbol: 'oz', factorToBase: 0.028349523125},
      {id: 'st', label: 'Stone', symbol: 'st', factorToBase: 6.35029318},
    ],
  },
  {
    id: 'temperature',
    name: 'Temperature',
    units: [
      {id: 'c', label: 'Celsius', symbol: '°C', factorToBase: 1},
      {id: 'f', label: 'Fahrenheit', symbol: '°F', factorToBase: 1},
      {id: 'k', label: 'Kelvin', symbol: 'K', factorToBase: 1},
      {id: 'r', label: 'Rankine', symbol: '°R', factorToBase: 1},
    ],
  },
  {
    id: 'data',
    name: 'Data Storage',
    units: [
      {id: 'b', label: 'Byte', symbol: 'B', factorToBase: 1},
      {id: 'bit', label: 'Bit', symbol: 'b', factorToBase: 0.125},
      {id: 'kb', label: 'Kilobyte (10³)', symbol: 'KB', factorToBase: 1e3},
      {id: 'kib', label: 'Kibibyte (2¹⁰)', symbol: 'KiB', factorToBase: 1024},
      {id: 'mb', label: 'Megabyte (10⁶)', symbol: 'MB', factorToBase: 1e6},
      {id: 'mib', label: 'Mebibyte (2²⁰)', symbol: 'MiB', factorToBase: 1048576},
      {id: 'gb', label: 'Gigabyte (10⁹)', symbol: 'GB', factorToBase: 1e9},
      {id: 'gib', label: 'Gibibyte (2³⁰)', symbol: 'GiB', factorToBase: 1073741824},
      {id: 'tb', label: 'Terabyte (10¹²)', symbol: 'TB', factorToBase: 1e12},
      {id: 'tib', label: 'Tebibyte (2⁴⁰)', symbol: 'TiB', factorToBase: 1099511627776},
    ],
  },
  {
    id: 'area',
    name: 'Area',
    units: [
      {id: 'm2', label: 'Square Meter', symbol: 'm²', factorToBase: 1},
      {id: 'km2', label: 'Square Kilometer', symbol: 'km²', factorToBase: 1e6},
      {id: 'cm2', label: 'Square Centimeter', symbol: 'cm²', factorToBase: 1e-4},
      {id: 'ha', label: 'Hectare', symbol: 'ha', factorToBase: 10000},
      {id: 'acre', label: 'Acre', symbol: 'ac', factorToBase: 4046.8564224},
      {id: 'ft2', label: 'Square Foot', symbol: 'ft²', factorToBase: 0.09290304},
      {id: 'in2', label: 'Square Inch', symbol: 'in²', factorToBase: 0.00064516},
      {id: 'mi2', label: 'Square Mile', symbol: 'mi²', factorToBase: 2589988.110336},
    ],
  },
  {
    id: 'volume',
    name: 'Volume',
    units: [
      {id: 'l', label: 'Liter', symbol: 'L', factorToBase: 1},
      {id: 'ml', label: 'Milliliter', symbol: 'mL', factorToBase: 0.001},
      {id: 'm3', label: 'Cubic Meter', symbol: 'm³', factorToBase: 1000},
      {id: 'gal', label: 'US Gallon', symbol: 'gal', factorToBase: 3.785411784},
      {id: 'qt', label: 'US Quart', symbol: 'qt', factorToBase: 0.946352946},
      {id: 'pt', label: 'US Pint', symbol: 'pt', factorToBase: 0.473176473},
      {id: 'cup', label: 'US Cup', symbol: 'cup', factorToBase: 0.2365882365},
      {id: 'floz', label: 'US Fluid Ounce', symbol: 'fl oz', factorToBase: 0.0295735295625},
    ],
  },
  {
    id: 'speed',
    name: 'Speed',
    units: [
      {id: 'ms', label: 'Meters / Second', symbol: 'm/s', factorToBase: 1},
      {id: 'kmh', label: 'Kilometers / Hour', symbol: 'km/h', factorToBase: 1 / 3.6},
      {id: 'mph', label: 'Miles / Hour', symbol: 'mph', factorToBase: 0.44704},
      {id: 'kn', label: 'Knot', symbol: 'kn', factorToBase: 0.5144444444},
      {id: 'mach', label: 'Mach (Sea Level)', symbol: 'Ma', factorToBase: 340.29},
    ],
  },
  {
    id: 'time',
    name: 'Time',
    units: [
      {id: 's', label: 'Second', symbol: 's', factorToBase: 1},
      {id: 'ms', label: 'Millisecond', symbol: 'ms', factorToBase: 0.001},
      {id: 'min', label: 'Minute', symbol: 'min', factorToBase: 60},
      {id: 'hr', label: 'Hour', symbol: 'hr', factorToBase: 3600},
      {id: 'day', label: 'Day', symbol: 'd', factorToBase: 86400},
      {id: 'wk', label: 'Week', symbol: 'wk', factorToBase: 604800},
      {id: 'yr', label: 'Year (365d)', symbol: 'yr', factorToBase: 31536000},
    ],
  },
  {
    id: 'pressure',
    name: 'Pressure',
    units: [
      {id: 'pa', label: 'Pascal', symbol: 'Pa', factorToBase: 1},
      {id: 'kpa', label: 'Kilopascal', symbol: 'kPa', factorToBase: 1000},
      {id: 'bar', label: 'Bar', symbol: 'bar', factorToBase: 100000},
      {id: 'psi', label: 'PSI', symbol: 'psi', factorToBase: 6894.757293},
      {id: 'atm', label: 'Atmosphere', symbol: 'atm', factorToBase: 101325},
    ],
  },
  {
    id: 'energy',
    name: 'Energy',
    units: [
      {id: 'j', label: 'Joule', symbol: 'J', factorToBase: 1},
      {id: 'kj', label: 'Kilojoule', symbol: 'kJ', factorToBase: 1000},
      {id: 'cal', label: 'Calorie (th)', symbol: 'cal', factorToBase: 4.184},
      {id: 'kcal', label: 'Kilocalorie', symbol: 'kcal', factorToBase: 4184},
      {id: 'wh', label: 'Watt-Hour', symbol: 'Wh', factorToBase: 3600},
      {id: 'kwh', label: 'Kilowatt-Hour', symbol: 'kWh', factorToBase: 3600000},
      {id: 'btu', label: 'BTU', symbol: 'BTU', factorToBase: 1055.05585},
    ],
  },
  {
    id: 'css',
    name: 'CSS & Typography',
    units: [
      {id: 'px', label: 'Pixels', symbol: 'px', factorToBase: 1},
      {id: 'rem', label: 'Root EM', symbol: 'rem', factorToBase: 16},
      {id: 'pt', label: 'Points', symbol: 'pt', factorToBase: 96 / 72},
      {id: 'in', label: 'Inches (96dpi)', symbol: 'in', factorToBase: 96},
      {id: 'cm', label: 'Centimeters (96dpi)', symbol: 'cm', factorToBase: 96 / 2.54},
      {id: 'vw', label: 'Viewport Width', symbol: 'vw', factorToBase: 14.4},
    ],
  },
];

function convertValue(
  categoryId: string,
  value: number,
  fromId: string,
  toId: string,
  cssRootPx: number,
  viewportPx: number,
): number {
  if (!Number.isFinite(value)) return 0;

  if (categoryId === 'temperature') {
    let celsius = value;
    if (fromId === 'f') celsius = ((value - 32) * 5) / 9;
    else if (fromId === 'k') celsius = value - 273.15;
    else if (fromId === 'r') celsius = ((value - 491.67) * 5) / 9;

    if (toId === 'c') return celsius;
    if (toId === 'f') return (celsius * 9) / 5 + 32;
    if (toId === 'k') return celsius + 273.15;
    if (toId === 'r') return ((celsius + 273.15) * 9) / 5;
    return celsius;
  }

  const cat = CATEGORIES.find((c) => c.id === categoryId);
  if (!cat) return value;

  const getFactor = (unitId: string) => {
    if (categoryId === 'css') {
      if (unitId === 'rem') return cssRootPx;
      if (unitId === 'vw') return viewportPx / 100;
    }
    return cat.units.find((u) => u.id === unitId)?.factorToBase ?? 1;
  };

  const base = value * getFactor(fromId);
  return base / getFactor(toId);
}

function formatConverted(num: number, precision: number): string {
  if (!Number.isFinite(num)) return '0';
  if (Math.abs(num) > 0 && (Math.abs(num) < 1e-6 || Math.abs(num) >= 1e12)) {
    return num.toExponential(Math.min(precision, 6));
  }
  return Number(num.toFixed(precision)).toString();
}

export const UnitConverter: React.FC<UnitConverterProps> = ({onLogActivity}) => {
  const [categoryId, setCategoryId] = useState('length');
  const [fromUnit, setFromUnit] = useState('m');
  const [toUnit, setToUnit] = useState('ft');
  const [inputVal, setInputVal] = useState('10');
  const [precision, setPrecision] = useState(4);
  const [cssRootPx, setCssRootPx] = useState(16);
  const [viewportPx, setViewportPx] = useState(1440);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const category = useMemo(
    () => CATEGORIES.find((c) => c.id === categoryId) ?? CATEGORIES[0],
    [categoryId],
  );

  const handleCategoryChange = (nextId: string) => {
    setCategoryId(nextId);
    const nextCat = CATEGORIES.find((c) => c.id === nextId);
    if (nextCat && nextCat.units.length >= 2) {
      setFromUnit(nextCat.units[0].id);
      setToUnit(nextCat.units[1].id);
    }
  };

  const numericInput = parseFloat(inputVal);
  const convertedResult = useMemo(() => {
    if (Number.isNaN(numericInput)) return '0';
    return formatConverted(
      convertValue(categoryId, numericInput, fromUnit, toUnit, cssRootPx, viewportPx),
      precision,
    );
  }, [categoryId, numericInput, fromUnit, toUnit, cssRootPx, viewportPx, precision]);

  const allEquivalents = useMemo(() => {
    const val = Number.isNaN(numericInput) ? 0 : numericInput;
    return category.units.map((u) => ({
      ...u,
      value: formatConverted(
        convertValue(categoryId, val, fromUnit, u.id, cssRootPx, viewportPx),
        precision,
      ),
    }));
  }, [category, categoryId, numericInput, fromUnit, cssRootPx, viewportPx, precision]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Unit Converter</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Instant multi-unit conversion across 11 scientific, data, and design categories.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500">Decimals</span>
          <select
            value={precision}
            onChange={(e) => setPrecision(Number(e.target.value))}
            className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg"
          >
            <option value={2}>2</option>
            <option value={4}>4</option>
            <option value={6}>6</option>
            <option value={8}>8</option>
          </select>
        </div>
      </div>

      {/* Category Selector */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => handleCategoryChange(cat.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
              categoryId === cat.id
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {/* Primary Bidirectional Converter */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-5">
        {categoryId === 'css' && (
          <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Root 1rem =</span>
              <input
                type="number"
                value={cssRootPx}
                onChange={(e) => setCssRootPx(Math.max(1, Number(e.target.value) || 16))}
                className="w-16 px-2 py-1 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
              />
              <span className="text-slate-500">px</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Viewport Width =</span>
              <input
                type="number"
                value={viewportPx}
                onChange={(e) => setViewportPx(Math.max(1, Number(e.target.value) || 1440))}
                className="w-20 px-2 py-1 font-mono bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded"
              />
              <span className="text-slate-500">px</span>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-11 gap-3 items-end">
          <div className="md:col-span-5 space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              From
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                className="flex-1 min-w-0 px-3.5 py-2.5 font-mono text-base bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg tabular-nums"
              />
              <select
                value={fromUnit}
                onChange={(e) => setFromUnit(e.target.value)}
                className="w-40 px-2.5 py-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {category.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label} ({u.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="md:col-span-1 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setFromUnit(toUnit);
                setToUnit(fromUnit);
              }}
              className="p-2.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Swap units"
            >
              <ArrowLeftRight className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            </button>
          </div>

          <div className="md:col-span-5 space-y-2">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
              To
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={convertedResult}
                className="flex-1 min-w-0 px-3.5 py-2.5 font-mono text-base font-semibold text-blue-600 dark:text-blue-400 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg tabular-nums"
              />
              <select
                value={toUnit}
                onChange={(e) => setToUnit(e.target.value)}
                className="w-40 px-2.5 py-2.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              >
                {category.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label} ({u.symbol})
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* All Equivalents Matrix */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          All {category.name} Equivalents
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {allEquivalents.map((item) => (
            <div
              key={item.id}
              className={`p-3.5 rounded-lg border flex items-center justify-between gap-3 ${
                item.id === toUnit
                  ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-950/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
              }`}
            >
              <div className="min-w-0">
                <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {item.label}
                </div>
                <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums truncate">
                  {item.value} {item.symbol}
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyTextToClipboard(`${item.value} ${item.symbol}`);
                  if (ok) {
                    setCopiedId(item.id);
                    setTimeout(() => setCopiedId(null), 1500);
                    onLogActivity(`Converted ${inputVal} ${fromUnit} → ${item.value} ${item.symbol}`);
                  }
                }}
                className="p-1.5 text-slate-400 hover:text-blue-600 shrink-0"
                aria-label={`Copy ${item.label}`}
              >
                {copiedId === item.id ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
