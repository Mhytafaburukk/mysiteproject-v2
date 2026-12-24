// Charts of the progress page: plain SVG that follows the width of its card, with a tooltip for mouse and keyboard and a table.
import React, { useLayoutEffect, useRef, useState } from 'react';
import { useText } from './ui';

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    watch.observe(ref.current);
    return () => watch.disconnect();
  }, []);
  return [ref, width];
}

const PAD = { left: 38, right: 14, top: 14, bottom: 28 };

/** One focus stop: arrow keys and the pointer move through the positions. */
function Frame({ height, count, label, columns, rows, xOf, children, tip }) {
  const { L } = useText();
  const [ref, width] = useWidth();
  const [at, setAt] = useState(null);
  const move = (e) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < count; i += 1) if (Math.abs(xOf(i, width) - x) < Math.abs(xOf(best, width) - x)) best = i;
    setAt(best);
  };
  const key = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    setAt((v) => Math.max(0, Math.min(count - 1, (v ?? count) + step)));
  };
  const x = at == null ? 0 : xOf(at, width);
  return (
    <figure className="chart">
      <div ref={ref} className="chart-plot" style={{ height }} tabIndex={0} role="group" aria-label={label} onPointerMove={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) setAt(count - 1); }} onBlur={() => setAt(null)}>
        {width > 0 && <svg width={width} height={height} aria-hidden="true">{children(width, at)}</svg>}
        {at != null && <div className="chart-tip" role="status" style={{ left: Math.max(78, Math.min(width - 78, x)) }}>{tip(at)}</div>}
      </div>
      <details><summary>{L('Tablo olarak göster', 'Show as table')}</summary>
        <div className="table-box"><table><thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>)}</tbody></table></div>
      </details>
    </figure>
  );
}

/** Stacked columns. days: [{ label, short, values: [n, …] }], series: [{ name, color }] */
export function ColumnChart({ days, series, label, height = 230 }) {
  const { L } = useText();
  const most = Math.max(...days.map((d) => d.values.reduce((a, b) => a + b, 0)));
  const top = Math.max(4, Math.ceil(most / 4) * 4);
  const plot = height - PAD.top - PAD.bottom;
  const y = (v) => PAD.top + plot * (1 - v / top);
  const slot = (w) => (w - PAD.left - PAD.right) / days.length;
  const xOf = (i, w) => PAD.left + slot(w) * (i + 0.5);
  const every = Math.ceil(days.length / 10);
  return (
    <>
      <ul className="legend">{series.map((s) => <li key={s.name}><i style={{ background: s.color }} />{s.name}</li>)}</ul>
      <Frame
        {...{ height, label, xOf }} count={days.length} columns={[L('Gün', 'Day'), ...series.map((s) => s.name)]} rows={days.map((d) => [d.label, ...d.values]).reverse()}
        tip={(i) => <><span>{days[i].label}</span>{series.map((s, k) => <p key={s.name}><i style={{ background: s.color }} /><b>{days[i].values[k]}</b> {s.name}</p>)}</>}
      >
        {(w, at) => (
          <>
            {[0, 1, 2, 3, 4].map((n) => { const v = (top / 4) * n; return <g key={n}><line className="grid-line" x1={PAD.left} x2={w - PAD.right} y1={y(v)} y2={y(v)} /><text x={PAD.left - 10} y={y(v) + 4} textAnchor="end">{v}</text></g>; })}
            {days.map((d, i) => {
              const bar = Math.min(24, slot(w) * 0.62), x = xOf(i, w) - bar / 2;
              const last = d.values.reduce((found, v, k) => (v ? k : found), -1);
              let sum = 0;
              return (
                <g key={d.label} opacity={at == null || at === i ? 1 : 0.5}>
                  {d.values.map((v, k) => {
                    if (!v) return null;
                    const bottom = y(sum) - (sum ? 2 : 0); sum += v;
                    const up = y(sum), r = k === last ? Math.min(4, bar / 2, bottom - up) : 0;
                    return <path key={k} fill={series[k].color} d={`M${x} ${bottom}V${up + r}Q${x} ${up} ${x + r} ${up}H${x + bar - r}Q${x + bar} ${up} ${x + bar} ${up + r}V${bottom}Z`} />;
                  })}
                  {(days.length - 1 - i) % every === 0 && <text x={xOf(i, w)} y={height - 8} textAnchor="middle">{d.short}</text>}
                </g>
              );
            })}
          </>
        )}
      </Frame>
    </>
  );
}

/** One line from 0 to 100. points: [{ label, short, value, note }], bands: [{ from, name }] */
export function ScoreChart({ points, bands, label, color, height = 250 }) {
  const { L } = useText();
  const low = bands.filter((b) => b.from <= Math.min(...points.map((p) => p.value))).at(-1)?.from ?? 0;
  const high = bands.find((b) => b.from > Math.max(...points.map((p) => p.value)))?.from ?? 100;
  const y = (v) => PAD.top + (height - PAD.top - PAD.bottom) * (1 - (v - low) / (high - low));
  const xOf = (i, w) => PAD.left + ((w - PAD.left - PAD.right - 24) * i) / Math.max(1, points.length - 1) + 6;
  const every = Math.ceil(points.length / 8);
  const end = points.at(-1);
  return (
    <Frame
      {...{ height, label, xOf }} count={points.length} columns={[L('Gün', 'Day'), L('Puan', 'Score'), L('Seviye', 'Level')]} rows={points.map((p) => [p.label, p.value, p.note]).reverse()}
      tip={(i) => <><span>{points[i].label}</span><p><b>{points[i].value}</b> / 100, {points[i].note}</p></>}
    >
      {(w, at) => (
        <>
          {bands.filter((b) => b.from >= low && b.from <= high).map((b) => <g key={b.name}><line className="grid-line" x1={PAD.left} x2={w - PAD.right} y1={y(b.from)} y2={y(b.from)} /><text x={PAD.left - 10} y={y(b.from) + 4} textAnchor="end">{b.name}</text></g>)}
          {at != null && <line className="cross" x1={xOf(at, w)} x2={xOf(at, w)} y1={PAD.top} y2={height - PAD.bottom} />}
          <path d={`M${points.map((p, i) => `${xOf(i, w)} ${y(p.value)}`).join('L')}L${xOf(points.length - 1, w)} ${height - PAD.bottom}L${xOf(0, w)} ${height - PAD.bottom}Z`} fill={color} opacity=".1" />
          <path d={`M${points.map((p, i) => `${xOf(i, w)} ${y(p.value)}`).join('L')}`} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p, i) => ((i === points.length - 1 || i === at) && <circle key={p.label} cx={xOf(i, w)} cy={y(p.value)} r="5" fill={color} className="ring" />))}
          <text className="strong-label" x={xOf(points.length - 1, w)} y={y(end.value) - 12} textAnchor="end">{end.value}</text>
          {points.map((p, i) => (points.length - 1 - i) % every === 0 && <text key={p.label} x={xOf(i, w)} y={height - 8} textAnchor={i === 0 ? 'start' : 'middle'}>{p.short}</text>)}
        </>
      )}
    </Frame>
  );
}
