import React, {useMemo, useState} from 'react';
import {Delete, RotateCcw} from 'lucide-react';

interface CalculatorsProps {
  onLogActivity: (summary: string) => void;
}

type CalcMode = 'scientific' | 'programmer' | 'percentage' | 'date' | 'finance';

// Safe recursive-descent math expression evaluator (no eval/Function)
function evaluateMathExpression(expr: string, degMode: boolean): number {
  const clean = expr.replace(/\s+/g, '');
  if (!clean) throw new Error('Empty expression');
  let pos = 0;

  const peek = () => clean[pos] ?? '';
  const consume = () => clean[pos++];

  const toRad = (v: number) => (degMode ? (v * Math.PI) / 180 : v);
  const fromRad = (v: number) => (degMode ? (v * 180) / Math.PI : v);

  function parseExpression(): number {
    let val = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      val = op === '+' ? val + right : val - right;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePower();
    while (peek() === '*' || peek() === '/' || peek() === '%') {
      const op = consume();
      const right = parsePower();
      if (op === '*') val *= right;
      else if (op === '/') {
        if (right === 0) throw new Error('Division by zero');
        val /= right;
      } else {
        val %= right;
      }
    }
    return val;
  }

  function parsePower(): number {
    let base = parseUnary();
    if (peek() === '^') {
      consume();
      const exp = parsePower();
      base = Math.pow(base, exp);
    }
    return base;
  }

  function parseUnary(): number {
    if (peek() === '+') {
      consume();
      return parseUnary();
    }
    if (peek() === '-') {
      consume();
      return -parseUnary();
    }
    return parsePostfix();
  }

  function parsePostfix(): number {
    let val = parsePrimary();
    while (peek() === '!') {
      consume();
      if (val < 0 || !Number.isInteger(val) || val > 170) {
        throw new Error('Factorial requires integer 0..170');
      }
      let f = 1;
      for (let i = 2; i <= val; i++) f *= i;
      val = f;
    }
    return val;
  }

  function parsePrimary(): number {
    if (peek() === '(') {
      consume();
      const val = parseExpression();
      if (consume() !== ')') throw new Error('Missing closing parenthesis');
      return val;
    }

    // Number literal
    if (/[0-9.]/.test(peek())) {
      const start = pos;
      while (/[0-9.]/.test(peek())) pos++;
      if (peek() === 'e' || peek() === 'E') {
        pos++;
        if (peek() === '+' || peek() === '-') pos++;
        while (/[0-9]/.test(peek())) pos++;
      }
      const num = Number(clean.slice(start, pos));
      if (!Number.isFinite(num)) throw new Error('Invalid number');
      return num;
    }

    // Identifier / function
    if (/[a-zA-Z]/.test(peek())) {
      const start = pos;
      while (/[a-zA-Z0-9]/.test(peek())) pos++;
      const name = clean.slice(start, pos).toLowerCase();
      if (name === 'pi') return Math.PI;
      if (name === 'e') return Math.E;

      if (consume() !== '(') throw new Error(`Expected '(' after ${name}`);
      const arg = parseExpression();
      if (consume() !== ')') throw new Error(`Missing ')' after ${name}(...)`);

      switch (name) {
        case 'sin':
          return Math.sin(toRad(arg));
        case 'cos':
          return Math.cos(toRad(arg));
        case 'tan':
          return Math.tan(toRad(arg));
        case 'asin':
          return fromRad(Math.asin(arg));
        case 'acos':
          return fromRad(Math.acos(arg));
        case 'atan':
          return fromRad(Math.atan(arg));
        case 'sqrt':
          if (arg < 0) throw new Error('Square root of negative');
          return Math.sqrt(arg);
        case 'log':
          if (arg <= 0) throw new Error('Logarithm domain error');
          return Math.log10(arg);
        case 'ln':
          if (arg <= 0) throw new Error('Natural log domain error');
          return Math.log(arg);
        case 'abs':
          return Math.abs(arg);
        case 'round':
          return Math.round(arg);
        case 'floor':
          return Math.floor(arg);
        case 'ceil':
          return Math.ceil(arg);
        default:
          throw new Error(`Unknown function: ${name}`);
      }
    }

    throw new Error(`Unexpected token '${peek() || 'EOF'}'`);
  }

  const result = parseExpression();
  if (pos < clean.length) throw new Error(`Unexpected '${clean.slice(pos)}'`);
  if (!Number.isFinite(result)) throw new Error('Result out of range');
  return result;
}

export const Calculators: React.FC<CalculatorsProps> = ({onLogActivity}) => {
  const [mode, setMode] = useState<CalcMode>('scientific');

  // Scientific state
  const [expr, setExpr] = useState('(1250 * 0.85) + sqrt(144)');
  const [degMode, setDegMode] = useState(true);
  const [history, setHistory] = useState<Array<{expr: string; result: string}>>([]);
  const [sciError, setSciError] = useState('');

  // Programmer state (32-bit unsigned value)
  const [progVal, setProgVal] = useState<number>(255);
  const [bitOperand, setBitOperand] = useState<number>(15);

  // Percentage & Margin state
  const [pctA, setPctA] = useState('18');
  const [pctB, setPctB] = useState('450');
  const [costVal, setCostVal] = useState('64');
  const [priceVal, setPriceVal] = useState('96');

  // Date & Time state
  const todayIso = new Date().toISOString().slice(0, 10);
  const [dateStart, setDateStart] = useState(todayIso);
  const [dateEnd, setDateEnd] = useState('2026-12-31');
  const [offsetBase, setOffsetBase] = useState(todayIso);
  const [offsetDays, setOffsetDays] = useState('30');

  // Finance state
  const [loanPrincipal, setLoanPrincipal] = useState('250000');
  const [loanRate, setLoanRate] = useState('6.25');
  const [loanYears, setLoanYears] = useState('30');
  const [compoundInit, setCompoundInit] = useState('10000');
  const [compoundMonthly, setCompoundMonthly] = useState('500');
  const [compoundRate, setCompoundRate] = useState('7');
  const [compoundYears, setCompoundYears] = useState('10');

  const liveResult = useMemo(() => {
    try {
      const val = evaluateMathExpression(expr, degMode);
      const formatted = Number.isInteger(val)
        ? String(val)
        : Number(val.toPrecision(12)).toString();
      return {ok: true as const, value: formatted};
    } catch (err) {
      return {ok: false as const, error: err instanceof Error ? err.message : 'Invalid expression'};
    }
  }, [expr, degMode]);

  const commitScientific = () => {
    if (!liveResult.ok) {
      setSciError(liveResult.error);
      return;
    }
    setSciError('');
    setHistory((prev) => [{expr, result: liveResult.value}, ...prev.slice(0, 14)]);
    onLogActivity(`Calculated ${expr} = ${liveResult.value}`);
    setExpr(liveResult.value);
  };

  const appendToken = (tok: string) => {
    setSciError('');
    setExpr((prev) => (prev === '0' && /[0-9]/.test(tok) ? tok : prev + tok));
  };

  // Programmer bitwise helpers
  const u32 = progVal >>> 0;
  const binStr = u32.toString(2).padStart(32, '0');
  const toggleBit = (bitIndexFromLeft: number) => {
    const bitPos = 31 - bitIndexFromLeft;
    setProgVal((u32 ^ (1 << bitPos)) >>> 0);
  };

  // Date diff calculation
  const dateStats = useMemo(() => {
    const d1 = new Date(`${dateStart}T00:00:00`);
    const d2 = new Date(`${dateEnd}T00:00:00`);
    if (isNaN(d1.getTime()) || isNaN(d2.getTime())) return null;
    const ms = d2.getTime() - d1.getTime();
    const totalDays = Math.round(ms / 86400000);
    const step = totalDays >= 0 ? 1 : -1;
    let weekdays = 0;
    const cur = new Date(d1);
    for (let i = 0; i < Math.abs(totalDays); i++) {
      cur.setDate(cur.getDate() + step);
      const day = cur.getDay();
      if (day !== 0 && day !== 6) weekdays++;
    }
    return {
      totalDays,
      weeks: (totalDays / 7).toFixed(2),
      monthsApprox: (totalDays / 30.4375).toFixed(2),
      weekdays: totalDays >= 0 ? weekdays : -weekdays,
    };
  }, [dateStart, dateEnd]);

  const offsetResultDate = useMemo(() => {
    const base = new Date(`${offsetBase}T00:00:00`);
    const days = Number(offsetDays);
    if (isNaN(base.getTime()) || !Number.isFinite(days)) return '—';
    base.setDate(base.getDate() + Math.trunc(days));
    return base.toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  }, [offsetBase, offsetDays]);

  // Loan & Compound calculations
  const loanStats = useMemo(() => {
    const P = Number(loanPrincipal);
    const annual = Number(loanRate);
    const years = Number(loanYears);
    if (P <= 0 || years <= 0 || !Number.isFinite(annual)) return null;
    const n = years * 12;
    const r = annual / 100 / 12;
    const monthly = r === 0 ? P / n : (P * r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    const totalPaid = monthly * n;
    const totalInterest = totalPaid - P;
    return {monthly, totalPaid, totalInterest};
  }, [loanPrincipal, loanRate, loanYears]);

  const compoundStats = useMemo(() => {
    const init = Number(compoundInit);
    const pmt = Number(compoundMonthly);
    const r = Number(compoundRate) / 100 / 12;
    const years = Number(compoundYears);
    if (years <= 0 || !Number.isFinite(init) || !Number.isFinite(pmt) || !Number.isFinite(r)) {
      return null;
    }
    const months = years * 12;
    let balance = init;
    for (let i = 0; i < months; i++) {
      balance = balance * (1 + r) + pmt;
    }
    const contributed = init + pmt * months;
    return {balance, contributed, interest: balance - contributed};
  }, [compoundInit, compoundMonthly, compoundRate, compoundYears]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Calculators</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Scientific expression solver, programmer bases, percentage & margin, dates, and finance.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-x-auto">
          {(
            [
              ['scientific', 'Scientific'],
              ['programmer', 'Programmer'],
              ['percentage', 'Percentage'],
              ['date', 'Date & Time'],
              ['finance', 'Finance'],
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

      {mode === 'scientific' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <div className="bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => setDegMode((d) => !d)}
                  className="px-2 py-0.5 font-mono font-medium bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded"
                >
                  {degMode ? 'DEG' : 'RAD'}
                </button>
                <span className="text-slate-500 dark:text-slate-400">
                  Supports sin, cos, tan, sqrt, log, ln, pi, e, ^, !
                </span>
              </div>
              <input
                type="text"
                value={expr}
                onChange={(e) => {
                  setExpr(e.target.value);
                  setSciError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitScientific();
                }}
                className="w-full bg-transparent font-mono text-lg text-slate-900 dark:text-slate-100 focus:outline-none"
                placeholder="Enter expression..."
              />
              <div className="text-right font-mono text-2xl font-semibold tabular-nums text-blue-600 dark:text-blue-400 min-h-[32px]">
                {liveResult.ok ? `= ${liveResult.value}` : sciError || '—'}
              </div>
            </div>

            <div className="grid grid-cols-5 gap-2">
              {[
                ['sin(', 'sin'],
                ['cos(', 'cos'],
                ['tan(', 'tan'],
                ['sqrt(', '√'],
                ['^', 'xʸ'],
                ['log(', 'log'],
                ['ln(', 'ln'],
                ['(', '('],
                [')', ')'],
                ['/', '÷'],
                ['pi', 'π'],
                ['7', '7'],
                ['8', '8'],
                ['9', '9'],
                ['*', '×'],
                ['e', 'e'],
                ['4', '4'],
                ['5', '5'],
                ['6', '6'],
                ['-', '−'],
                ['!', 'n!'],
                ['1', '1'],
                ['2', '2'],
                ['3', '3'],
                ['+', '+'],
                ['abs(', '|x|'],
                ['0', '0'],
                ['.', '.'],
                ['%', 'mod'],
              ].map(([tok, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => appendToken(tok)}
                  className={`py-2.5 text-sm font-mono font-medium rounded-lg border transition-colors ${
                    /[0-9.]/.test(label)
                      ? 'bg-slate-50 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                onClick={commitScientific}
                className="py-2.5 text-sm font-mono font-semibold bg-blue-600 text-white rounded-lg hover:bg-blue-700"
              >
                =
              </button>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setExpr((prev) => prev.slice(0, -1))}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Delete className="w-3.5 h-3.5" />
                Backspace
              </button>
              <button
                type="button"
                onClick={() => setExpr('')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Calculation Tape
              </h2>
              {history.length > 0 && (
                <button
                  type="button"
                  onClick={() => setHistory([])}
                  className="text-xs text-slate-500 hover:text-red-600"
                >
                  Clear
                </button>
              )}
            </div>
            {history.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Press Enter or = to save results to your tape. Click any past entry to reuse it.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setExpr(item.expr)}
                    className="w-full py-2.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 px-2 rounded transition-colors"
                  >
                    <div className="font-mono text-xs text-slate-500 truncate">{item.expr}</div>
                    <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                      = {item.result}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {mode === 'programmer' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(
              [
                ['Decimal (Base 10)', 10, u32.toString(10)],
                ['Hexadecimal (Base 16)', 16, u32.toString(16).toUpperCase()],
                ['Octal (Base 8)', 8, u32.toString(8)],
                ['Binary (Base 2)', 2, u32.toString(2)],
              ] as const
            ).map(([label, radix, display]) => (
              <div key={radix}>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  {label}
                </label>
                <input
                  type="text"
                  value={display}
                  onChange={(e) => {
                    const raw = e.target.value.trim();
                    if (raw === '') {
                      setProgVal(0);
                      return;
                    }
                    const parsed = parseInt(raw, radix);
                    if (!Number.isNaN(parsed)) setProgVal(parsed >>> 0);
                  }}
                  className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg tabular-nums"
                />
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                32-Bit Interactive Toggle Register
              </span>
              <span className="font-mono text-slate-500 tabular-nums">
                Signed i32: {u32 | 0}
              </span>
            </div>
            <div className="grid grid-cols-8 sm:grid-cols-16 gap-1.5">
              {binStr.split('').map((bit, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => toggleBit(idx)}
                  className={`py-2 rounded border font-mono text-xs font-semibold transition-colors ${
                    bit === '1'
                      ? 'bg-blue-600 border-blue-600 text-white'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-500'
                  }`}
                  title={`Bit ${31 - idx}`}
                >
                  {bit}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-600 dark:text-slate-400">Operand B (DEC):</span>
              <input
                type="number"
                value={bitOperand}
                onChange={(e) => setBitOperand(Number(e.target.value) || 0)}
                className="w-28 px-2.5 py-1.5 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                ['AND', () => setProgVal((u32 & bitOperand) >>> 0)],
                ['OR', () => setProgVal((u32 | bitOperand) >>> 0)],
                ['XOR', () => setProgVal((u32 ^ bitOperand) >>> 0)],
                ['NOT (~A)', () => setProgVal(~u32 >>> 0)],
                ['A << 1', () => setProgVal((u32 << 1) >>> 0)],
                ['A >> 1', () => setProgVal(u32 >>> 1)],
              ].map(([label, fn]) => (
                <button
                  key={label as string}
                  type="button"
                  onClick={fn as () => void}
                  className="px-3 py-1.5 font-mono text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  {label as string}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {mode === 'percentage' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Percentage Solver
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Value A</label>
                <input
                  type="number"
                  value={pctA}
                  onChange={(e) => setPctA(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Value B</label>
                <input
                  type="number"
                  value={pctB}
                  onChange={(e) => setPctB(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {pctA || 0}% of {pctB || 0}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {((Number(pctA) / 100) * Number(pctB)).toFixed(4)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  {pctA || 0} is what % of {pctB || 0}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {Number(pctB) ? ((Number(pctA) / Number(pctB)) * 100).toFixed(2) : '0.00'}%
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">
                  % change from {pctA || 0} to {pctB || 0}
                </span>
                <span className="font-mono font-semibold tabular-nums">
                  {Number(pctA)
                    ? (((Number(pctB) - Number(pctA)) / Number(pctA)) * 100).toFixed(2)
                    : '0.00'}
                  %
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cost, Margin & Markup
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Unit Cost</label>
                <input
                  type="number"
                  value={costVal}
                  onChange={(e) => setCostVal(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Selling Price</label>
                <input
                  type="number"
                  value={priceVal}
                  onChange={(e) => setPriceVal(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Gross Profit</span>
                <span className="font-mono font-semibold tabular-nums">
                  {(Number(priceVal) - Number(costVal)).toFixed(2)}
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Gross Margin</span>
                <span className="font-mono font-semibold tabular-nums">
                  {Number(priceVal)
                    ? (((Number(priceVal) - Number(costVal)) / Number(priceVal)) * 100).toFixed(2)
                    : '0.00'}
                  %
                </span>
              </div>
              <div className="py-2.5 flex justify-between">
                <span className="text-slate-600 dark:text-slate-400">Markup</span>
                <span className="font-mono font-semibold tabular-nums">
                  {Number(costVal)
                    ? (((Number(priceVal) - Number(costVal)) / Number(costVal)) * 100).toFixed(2)
                    : '0.00'}
                  %
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'date' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Duration Between Dates
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Start Date</label>
                <input
                  type="date"
                  value={dateStart}
                  onChange={(e) => setDateStart(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">End Date</label>
                <input
                  type="date"
                  value={dateEnd}
                  onChange={(e) => setDateEnd(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            {dateStats && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Calendar Days</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {dateStats.totalDays} days
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Business Weekdays</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {dateStats.weekdays} days
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Weeks</span>
                  <span className="font-mono font-semibold tabular-nums">{dateStats.weeks}</span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Approx. Months</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {dateStats.monthsApprox}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Add / Subtract Days
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Base Date</label>
                <input
                  type="date"
                  value={offsetBase}
                  onChange={(e) => setOffsetBase(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Offset (+/- Days)</label>
                <input
                  type="number"
                  value={offsetDays}
                  onChange={(e) => setOffsetDays(e.target.value)}
                  className="w-full px-3 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div className="text-xs text-slate-500 mb-1">Resulting Date</div>
              <div className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {offsetResultDate}
              </div>
            </div>
          </div>
        </div>
      )}

      {mode === 'finance' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Loan / Mortgage Amortization
            </h2>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Principal</label>
                <input
                  type="number"
                  value={loanPrincipal}
                  onChange={(e) => setLoanPrincipal(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">APR (%)</label>
                <input
                  type="number"
                  step="0.05"
                  value={loanRate}
                  onChange={(e) => setLoanRate(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Years</label>
                <input
                  type="number"
                  value={loanYears}
                  onChange={(e) => setLoanYears(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            {loanStats && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Monthly Payment</span>
                  <span className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    ${loanStats.monthly.toLocaleString(undefined, {maximumFractionDigits: 2})}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Total Interest</span>
                  <span className="font-mono font-semibold tabular-nums">
                    ${loanStats.totalInterest.toLocaleString(undefined, {maximumFractionDigits: 2})}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Total Repayment</span>
                  <span className="font-mono font-semibold tabular-nums">
                    ${loanStats.totalPaid.toLocaleString(undefined, {maximumFractionDigits: 2})}
                  </span>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Compound Growth
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Initial</label>
                <input
                  type="number"
                  value={compoundInit}
                  onChange={(e) => setCompoundInit(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Monthly</label>
                <input
                  type="number"
                  value={compoundMonthly}
                  onChange={(e) => setCompoundMonthly(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Return %</label>
                <input
                  type="number"
                  step="0.1"
                  value={compoundRate}
                  onChange={(e) => setCompoundRate(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Years</label>
                <input
                  type="number"
                  value={compoundYears}
                  onChange={(e) => setCompoundYears(e.target.value)}
                  className="w-full px-2.5 py-2 font-mono text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                />
              </div>
            </div>
            {compoundStats && (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Future Balance</span>
                  <span className="font-mono text-sm font-semibold text-blue-600 dark:text-blue-400 tabular-nums">
                    ${compoundStats.balance.toLocaleString(undefined, {maximumFractionDigits: 2})}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Total Contributed</span>
                  <span className="font-mono font-semibold tabular-nums">
                    ${compoundStats.contributed.toLocaleString(undefined, {maximumFractionDigits: 2})}
                  </span>
                </div>
                <div className="py-2.5 flex justify-between">
                  <span className="text-slate-600 dark:text-slate-400">Interest Earned</span>
                  <span className="font-mono font-semibold tabular-nums">
                    ${compoundStats.interest.toLocaleString(undefined, {maximumFractionDigits: 2})}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
