"use client";
import React from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CHART_COLORS } from "@/lib/constants";
import { fmtMoney } from "@/lib/utils";
import { Card, CardHeader } from "./ui";

const axis = { fontSize: 11, fill: "#64748b" };
const compact = (v: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(v);

export function ChartCard({ title, subtitle, children, className, height = 260 }: { title: string; subtitle?: string; children: React.ReactNode; className?: string; height?: number }) {
  return (
    <Card className={className}>
      <CardHeader title={title} subtitle={subtitle} />
      <div className="px-3 py-3" style={{ height }}>
        {children}
      </div>
    </Card>
  );
}

function NoData() {
  return <div className="flex h-full items-center justify-center text-xs text-slate-400">No data for this selection yet</div>;
}

function MoneyTooltip({ currency }: { currency: string }) {
  return (
    <Tooltip
      cursor={{ fill: "rgba(148,163,184,0.12)" }}
      contentStyle={{ borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,.06)" }}
      formatter={(v, n) => [fmtMoney(Number(v), currency), String(n)]}
    />
  );
}

export function SimpleBar({ data, dataKey = "value", nameKey = "name", currency, horizontal, color = CHART_COLORS[0] }: { data: Record<string, unknown>[]; dataKey?: string; nameKey?: string; currency: string; horizontal?: boolean; color?: string }) {
  if (!data.length || data.every((d) => !Number(d[dataKey]))) return <NoData />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      {horizontal ? (
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16, top: 4, bottom: 4 }}>
          <CartesianGrid horizontal={false} stroke="#f1f5f9" />
          <XAxis type="number" tick={axis} tickFormatter={compact} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey={nameKey} tick={axis} width={130} axisLine={false} tickLine={false} />
          <MoneyTooltip currency={currency} />
          <Bar dataKey={dataKey} name="Amount" fill={color} radius={[0, 4, 4, 0]} maxBarSize={22} />
        </BarChart>
      ) : (
        <BarChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey={nameKey} tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} tickFormatter={compact} axisLine={false} tickLine={false} width={48} />
          <MoneyTooltip currency={currency} />
          <Bar dataKey={dataKey} name="Amount" fill={color} radius={[4, 4, 0, 0]} maxBarSize={36} />
        </BarChart>
      )}
    </ResponsiveContainer>
  );
}

export function Donut({ data, currency }: { data: { name: string; value: number }[]; currency: string }) {
  const clean = data.filter((d) => d.value > 0);
  if (!clean.length) return <NoData />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={clean} dataKey="value" nameKey="name" innerRadius="55%" outerRadius="80%" paddingAngle={2} stroke="none">
          {clean.map((_, i) => (
            <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
          ))}
        </Pie>
        <MoneyTooltip currency={currency} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} layout="vertical" align="right" verticalAlign="middle" />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function MultiBar({ data, keys, currency, stacked }: { data: Record<string, unknown>[]; keys: { key: string; name: string; color?: string }[]; currency: string; stacked?: boolean }) {
  if (!data.length || data.every((d) => keys.every((k) => !Number(d[k.key])))) return <NoData />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#f1f5f9" />
        <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
        <YAxis tick={axis} tickFormatter={compact} axisLine={false} tickLine={false} width={48} />
        <MoneyTooltip currency={currency} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
        {keys.map((k, i) => (
          <Bar key={k.key} dataKey={k.key} name={k.name} stackId={stacked ? "s" : undefined} fill={k.color || CHART_COLORS[i % CHART_COLORS.length]} radius={stacked ? undefined : [4, 4, 0, 0]} maxBarSize={28} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TrendLines({ data, keys, currency, area }: { data: Record<string, unknown>[]; keys: { key: string; name: string; color?: string }[]; currency: string; area?: boolean }) {
  if (!data.length || data.every((d) => keys.every((k) => !Number(d[k.key])))) return <NoData />;
  if (area)
    return (
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#f1f5f9" />
          <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
          <YAxis tick={axis} tickFormatter={compact} axisLine={false} tickLine={false} width={48} />
          <MoneyTooltip currency={currency} />
          <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
          {keys.map((k, i) => {
            const c = k.color || CHART_COLORS[i % CHART_COLORS.length];
            return <Area key={k.key} type="monotone" dataKey={k.key} name={k.name} stackId="a" stroke={c} fill={c} fillOpacity={0.25} strokeWidth={1.5} />;
          })}
        </AreaChart>
      </ResponsiveContainer>
    );
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
        <CartesianGrid vertical={false} stroke="#f1f5f9" />
        <XAxis dataKey="name" tick={axis} axisLine={false} tickLine={false} />
        <YAxis tick={axis} tickFormatter={compact} axisLine={false} tickLine={false} width={48} />
        <MoneyTooltip currency={currency} />
        <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 11 }} />
        {keys.map((k, i) => (
          <Line key={k.key} type="monotone" dataKey={k.key} name={k.name} stroke={k.color || CHART_COLORS[i % CHART_COLORS.length]} strokeWidth={2} dot={false} />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
}
