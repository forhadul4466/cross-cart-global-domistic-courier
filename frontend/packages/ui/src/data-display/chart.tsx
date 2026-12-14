'use client';
import React from 'react';
import { cn } from '@crosscart/utils';
import { Card, CardContent } from '../primitives/card';
import {
  AreaChart as RechartsAreaChart,
  BarChart as RechartsBarChart,
  PieChart as RechartsPieChart,
  LineChart as RechartsLineChart,
  Area,
  Bar,
  Pie,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
} from 'recharts';

interface ChartWrapperProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
  height?: number;
}

const ChartWrapper = ({ title, children, className, height = 300 }: ChartWrapperProps) => (
  <Card className={cn('bg-card', className)}>
    <CardContent>
      {title && <h3 className="text-base font-semibold text-foreground mb-4">{title}</h3>}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {children as any}
        </ResponsiveContainer>
      </div>
    </CardContent>
  </Card>
);

interface AreaChartProps {
  data: any[];
  areas: { dataKey: string; color: string; name?: string }[];
  title?: string;
  className?: string;
}

export const AreaChart = ({ data, areas = [], title, className }: AreaChartProps) => (
  <ChartWrapper title={title} className={className}>
    <RechartsAreaChart data={data}>
      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
      <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#888" />
      <YAxis tick={{ fontSize: 12 }} stroke="#888" />
      <Tooltip />
      {areas.map((area) => (
        <Area key={area.dataKey} type="monotone" dataKey={area.dataKey} fill={area.color} stroke={area.color} name={area.name} fillOpacity={0.2} />
      ))}
    </RechartsAreaChart>
  </ChartWrapper>
);

interface BarChartProps {
  data: any[];
  bars: { dataKey: string; color: string; name?: string }[];
  title?: string;
  className?: string;
}

export const BarChart = ({ data, bars = [], title, className }: BarChartProps) => (
  <ChartWrapper title={title} className={className}>
    <RechartsBarChart data={data}>
      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
      <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#888" />
      <YAxis tick={{ fontSize: 12 }} stroke="#888" />
      <Tooltip />
      {bars.map((bar) => (
        <Bar key={bar.dataKey} dataKey={bar.dataKey} fill={bar.color} name={bar.name} radius={[4, 4, 0, 0]} />
      ))}
    </RechartsBarChart>
  </ChartWrapper>
);

interface PieChartProps {
  data: { name: string; value: number; color: string }[];
  title?: string;
  className?: string;
}

export const PieChart = ({ data, title, className }: PieChartProps) => (
  <ChartWrapper title={title} className={className}>
    <RechartsPieChart>
      <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
        {data.map((entry, index) => (
          <Cell key={index} fill={entry.color} />
        ))}
      </Pie>
      <Tooltip />
      <Legend />
    </RechartsPieChart>
  </ChartWrapper>
);

interface LineChartProps {
  data: any[];
  lines: { dataKey: string; color: string; name?: string }[];
  title?: string;
  className?: string;
}

export const LineChart = ({ data, lines = [], title, className }: LineChartProps) => (
  <ChartWrapper title={title} className={className}>
    <RechartsLineChart data={data}>
      <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
      <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#888" />
      <YAxis tick={{ fontSize: 12 }} stroke="#888" />
      <Tooltip />
      {lines.map((line) => (
        <Line key={line.dataKey} type="monotone" dataKey={line.dataKey} stroke={line.color} name={line.name} strokeWidth={2} dot={{ r: 4 }} />
      ))}
    </RechartsLineChart>
  </ChartWrapper>
);

export const Chart = { AreaChart, BarChart, PieChart, LineChart };
