"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  AlertTriangle,
  BarChart3,
  Bug,
  Clock,
  Cpu,
  Filter,
  Flame,
  History,
  Leaf,
  PieChart as PieChartIcon,
  ShieldCheck,
  Signal,
  Siren,
  Sparkles,
  TrendingUp,
  Waves,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

type Prediction = {
  id: string;
  node: string; // physical sensor node ID (e.g. "Node-1")
  species: string;
  predicted_class: string;
  confidence: number; // 0-100
  timestamp: string; // ISO
};

type EvalPerClass = {
  className: string;
  correct: number;
  total: number;
  accuracy: number;
};

type EvalSummary = {
  datasetName: string;
  overallAccuracy: number;
  totalSamples: number;
  perClass: EvalPerClass[];
  runAt: string;
};

type SortKey = "timestamp" | "node" | "species" | "predicted_class" | "confidence";
type SortDir = "asc" | "desc";

const NODE_OPTIONS = ["All nodes"] as const;

function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

function normalizeConfidence(confidence: unknown): number {
  if (typeof confidence === "number") return clamp(confidence <= 1 ? confidence * 100 : confidence, 0, 100);
  const asNum = Number(confidence);
  if (Number.isFinite(asNum)) return clamp(asNum <= 1 ? asNum * 100 : asNum, 0, 100);
  return 0;
}

function normalizePrediction(raw: any, index: number = 0): Prediction {
  // Prefer explicit node field from firmware, fall back to device ID
  const node = String(raw?.node ?? raw?.deviceId ?? raw?.device_id ?? "Unknown");
  const predicted_class = String(raw?.predicted_class ?? raw?.predictedClass ?? raw?.insect ?? raw?.species ?? "Unknown");
  const species = String(raw?.species ?? raw?.insect ?? predicted_class ?? "Unknown");
  const timestamp = String(raw?.timestamp ?? new Date().toISOString());
  const confidence = normalizeConfidence(raw?.confidence);

  // Ensure unique ID by using server ID or timestamp + node + index
  const id = raw?.id ? String(raw.id) : `${timestamp}-${node}-${index}`;

  return {
    id,
    node,
    species,
    predicted_class,
    confidence,
    timestamp,
  };
}

function formatTimestamp(ts: string) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function confidenceColor(conf: number) {
  if (conf >= 85) return "bg-emerald-500";
  if (conf >= 60) return "bg-amber-500";
  return "bg-rose-500";
}

function confidenceText(conf: number) {
  if (conf >= 85) return "text-emerald-700 dark:text-emerald-300";
  if (conf >= 60) return "text-amber-700 dark:text-amber-300";
  return "text-rose-700 dark:text-rose-300";
}

function confidenceBadgeVariant(conf: number) {
  if (conf >= 85) return "default";
  if (conf >= 60) return "secondary";
  return "destructive";
}

function isToday(ts: string) {
  const d = new Date(ts);
  const now = new Date();
  return (
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate()
  );
}

function mostCommon(values: string[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = { value: "—", count: 0 };
  for (const [value, count] of counts) {
    if (count > best.count) best = { value, count };
  }
  return best.value;
}

function sortCompare(a: Prediction, b: Prediction, key: SortKey) {
  if (key === "confidence") return a.confidence - b.confidence;
  if (key === "timestamp") return new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
  return String(a[key]).localeCompare(String(b[key]));
}

function bucketMinuteLabel(ts: string) {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function axisTickStyle() {
  return { fill: "currentColor", opacity: 0.65, fontSize: 12 };
}

export default function Dashboard() {
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [selectedNode, setSelectedNode] = useState<(typeof NODE_OPTIONS)[number]>("All nodes");
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("timestamp");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [evalSummary, setEvalSummary] = useState<EvalSummary | null>(null);

  useEffect(() => {
    const fetchPredictions = async () => {
      try {
        const res = await fetch("/api/alerts", { cache: "no-store" });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const next = Array.isArray(data?.alerts) 
          ? data.alerts.map((a: any, idx: number) => normalizePrediction(a, idx)) 
          : [];

        setPredictions((prev) => {
          if (next.length > 0 && prev.length > 0 && next[0]?.id !== prev[0]?.id) {
            const latest = next[0];
            toast.error("Pest detected", {
              description: `${latest.species} • ${latest.node} • ${latest.confidence.toFixed(0)}% confidence`,
            });
          }
          return next;
        });

        setIsOnline(true);
        setLastUpdated(new Date());
      } catch {
        setIsOnline(false);
      }
    };

    fetchPredictions();
    const interval = setInterval(fetchPredictions, 2000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const fetchEval = async () => {
      try {
        const res = await fetch("/api/eval", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (data?.eval) {
          setEvalSummary(data.eval as EvalSummary);
        }
      } catch {
        // ignore eval errors in UI
      }
    };

    fetchEval();
    const interval = setInterval(fetchEval, 5000);
    return () => clearInterval(interval);
  }, []);

  const rawNodes = Array.from(new Set(predictions.map((p) => p.node).filter(Boolean)));
  const realNodes = rawNodes.filter((n) => !/^Node-\\d+$/i.test(n));
  const simulatedNodes = rawNodes.filter((n) => /^Node-\\d+$/i.test(n)).sort();
  const availableNodes = [...realNodes, ...simulatedNodes];

  const filtered = predictions.filter((p) => {
    if (selectedNode === "All nodes") return true;
    return p.node === selectedNode;
  });

  const latest = filtered[0] ?? predictions[0] ?? null;

  // Risk: use 30-min window; if all timestamps are older, fall back to total detections
  const nowMs = Date.now();
  const window30MinMs = 30 * 60 * 1000;
  const recentCount30 = filtered.filter((p) => nowMs - new Date(p.timestamp).getTime() <= window30MinMs).length;
  const totalFiltered = filtered.length;
  const effectiveCount = recentCount30 || totalFiltered;
  const highActivity = effectiveCount >= 10;
  const riskLevel = highActivity ? "High" : effectiveCount >= 4 ? "Medium" : "Low";
  const recentCount = effectiveCount; // for KPI + banner copy

  // Summary panel (current view)
  const totalToday = filtered.length;
  const avgConfidence =
    filtered.length === 0 ? 0 : filtered.reduce((acc, p) => acc + p.confidence, 0) / filtered.length;
  const commonSpecies = mostCommon(filtered.map((p) => p.species));

  // Chart data
  const activityMap = new Map<string, number>();
  for (const p of filtered.slice().reverse()) {
    const key = bucketMinuteLabel(p.timestamp);
    activityMap.set(key, (activityMap.get(key) ?? 0) + 1);
  }
  const activitySeries = Array.from(activityMap.entries()).map(([time, count]) => ({ time, count }));
  const confidenceSeries = filtered
    .slice(0, 50)
    .slice()
    .reverse()
    .map((p, i) => ({
      label: `#${i + 1}`,
      time: bucketMinuteLabel(p.timestamp),
      confidence: Number(Number(p.confidence).toFixed(1)),
    }));

  const speciesCounts = new Map<string, number>();
  for (const p of filtered) speciesCounts.set(p.species, (speciesCounts.get(p.species) ?? 0) + 1);
  const totalPie = Array.from(speciesCounts.values()).reduce((a, b) => a + b, 0);
  const speciesPie = Array.from(speciesCounts.entries())
    .map(([name, value]) => ({ name, value, pct: totalPie > 0 ? ((value / totalPie) * 100).toFixed(0) : "0" }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const pieColors = ["#f97316", "#22c55e", "#3b82f6", "#a855f7", "#eab308", "#06b6d4", "#ef4444", "#64748b"];

  const sortedTable = filtered
    .slice()
    .sort((a, b) => {
      const c = sortCompare(a, b, sortKey);
      return sortDir === "asc" ? c : -c;
    })
    .slice(0, 15);

  const toggleSort = (key: SortKey) => {
    setSortKey((prevKey) => {
      if (prevKey !== key) {
        setSortDir("asc");
        return key;
      }
      setSortDir((prevDir) => (prevDir === "asc" ? "desc" : "asc"));
      return prevKey;
    });
  };

  const SortHint = ({ k }: { k: SortKey }) => (
    <span className="ml-1 inline-flex items-center text-[10px] opacity-60">
      {sortKey === k ? (sortDir === "asc" ? "▲" : "▼") : "↕"}
    </span>
  );

  const handleDownloadCsv = (scope: "All" | "ESP32_SILO_01" | "Node-1" | "Node-2" | "Node-3") => {
    const nodeParam = encodeURIComponent(scope);
    if (typeof window !== "undefined") {
      window.open(`/api/history?node=${nodeParam}`, "_blank");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="gradient-mesh">
        <div className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6 lg:p-8">
        {/* Header */}
        <div className="glow-surface animate-fade-in space-y-4 rounded-3xl border bg-white/70 p-5 shadow-sm backdrop-blur dark:bg-slate-900/40 sm:p-6">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 rounded-full border bg-white/70 px-3 py-1 text-xs font-medium text-slate-700 shadow-sm dark:bg-slate-950/40 dark:text-slate-200">
                <Sparkles className="h-3.5 w-3.5" />
                Acoustic AI • IoT Monitoring
              </div>
              <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                Smart Pest Detection Dashboard
              </h1>
              <p className="text-muted-foreground">
                Real-time sound-based classification across silo and warehouse nodes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div
                className={cn(
                  "glow-pill inline-flex items-center gap-2 rounded-full border bg-white/80 px-3 py-1.5 text-sm shadow-sm backdrop-blur transition-colors dark:bg-slate-950/40",
                  isOnline ? "border-emerald-200" : "border-rose-200"
                )}
              >
                {isOnline ? <Wifi className="h-4 w-4 text-emerald-600" /> : <WifiOff className="h-4 w-4 text-rose-600" />}
                <span className="font-medium">{isOnline ? "Online" : "Offline"}</span>
              </div>

              <div className="glow-pill inline-flex items-center gap-2 rounded-full border bg-white/80 px-3 py-1.5 text-sm shadow-sm backdrop-blur dark:bg-slate-950/40">
                <Clock className="h-4 w-4 text-slate-500" />
                <span className="text-muted-foreground">Last updated</span>
                <span className="font-medium">{lastUpdated ? lastUpdated.toLocaleTimeString() : "—"}</span>
              </div>

              <div className="glow-pill inline-flex items-center gap-2 rounded-full border bg-white/80 px-3 py-1.5 text-sm shadow-sm backdrop-blur dark:bg-slate-950/40">
                <Filter className="h-4 w-4 text-slate-500" />
                <label className="text-muted-foreground" htmlFor="node-filter">
                  Node
                </label>
                <select
                  id="node-filter"
                  value={selectedNode}
                  onChange={(e) => setSelectedNode(e.target.value as any)}
                  className="rounded-md bg-transparent text-sm font-medium outline-none"
                >
                  <option value="All nodes">All nodes</option>
                  {availableNodes.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Mini KPIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="glass-card glow-card group rounded-2xl border border-amber-100/80 bg-gradient-to-br from-amber-50/80 via-amber-50/60 to-rose-50/70 p-4 shadow-sm transition-all hover:-translate-y-0.5 dark:border-amber-900/60 dark:from-amber-950/40 dark:via-amber-950/30 dark:to-rose-950/30">
              <div className="flex items-center justify-between">
                <div className="text-xs text-muted-foreground">Risk level</div>
                {riskLevel === "High" ? (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-rose-100 text-rose-600 shadow-sm dark:bg-rose-900/40">
                    <Siren className="h-3.5 w-3.5" />
                  </span>
                ) : riskLevel === "Medium" ? (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-amber-100 text-amber-600 shadow-sm dark:bg-amber-900/40">
                    <Flame className="h-3.5 w-3.5" />
                  </span>
                ) : (
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-sm dark:bg-emerald-900/40">
                    <ShieldCheck className="h-3.5 w-3.5" />
                  </span>
                )}
              </div>
              <div className="mt-2 text-2xl font-bold">{riskLevel}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {recentCount} in 30 min
              </div>
            </div>

            <div className="glass-card glow-card group rounded-2xl border border-slate-100 bg-gradient-to-br from-slate-50/80 to-slate-100/80 p-4 shadow-sm transition-all hover:-translate-y-0.5 dark:border-slate-800/80 dark:from-slate-900/40 dark:to-slate-900/20">
              <div className="flex items-center justify-between">
                <div className="text-xs text-muted-foreground">Detections today</div>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-slate-50 shadow-sm dark:bg-slate-50 dark:text-slate-900">
                  <Signal className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold">{totalToday}</div>
              <div className="mt-1 text-xs text-muted-foreground">Selected scope</div>
            </div>

            <div className="glass-card glow-card group rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50/85 to-emerald-100/80 p-4 shadow-sm transition-all hover:-translate-y-0.5 dark:border-emerald-900/70 dark:from-emerald-950/40 dark:to-emerald-950/20">
              <div className="flex items-center justify-between">
                <div className="text-xs text-muted-foreground">Most common</div>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 shadow-sm dark:bg-emerald-900/40">
                  <Leaf className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2 truncate text-lg font-semibold">{commonSpecies}</div>
              <div className="mt-1 text-xs text-muted-foreground">Today</div>
            </div>

            <div className="glass-card glow-card group rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50/85 via-indigo-50/80 to-slate-50/80 p-4 shadow-sm transition-all hover:-translate-y-0.5 dark:border-indigo-900/70 dark:from-indigo-950/40 dark:via-indigo-950/20 dark:to-slate-950/30">
              <div className="flex items-center justify-between">
                <div className="text-xs text-muted-foreground">Test set accuracy</div>
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-indigo-50 shadow-sm dark:bg-indigo-400 dark:text-slate-950">
                  <Cpu className="h-3.5 w-3.5" />
                </span>
              </div>
              <div className="mt-2 text-2xl font-bold">
                {evalSummary != null
                  ? `${(Number(evalSummary.overallAccuracy) * 100).toFixed(1)}%`
                  : "—"}
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground">
                {evalSummary != null
                  ? `on ${evalSummary.datasetName} (${evalSummary.totalSamples} clips)`
                  : "Run in backend: python eval_test_small.py"}
              </div>
            </div>
          </div>
        </div>

        {highActivity && (
          <div className="animate-fade-in flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-amber-950 shadow-sm backdrop-blur dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-100">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-100 dark:bg-amber-900/40">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div className="flex-1">
              <div className="text-sm font-semibold">⚠ High pest activity detected</div>
              <div className="text-xs opacity-80">{recentCount} detections in the last 30 minutes</div>
            </div>
            <Badge variant="secondary" className="border border-amber-200 bg-white/70 text-amber-900 dark:border-amber-900/40 dark:bg-amber-950/30 dark:text-amber-100">
              Investigate node
            </Badge>
          </div>
        )}

        {/* Top row: latest + summary */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="glass-card glow-card transition-all hover:-translate-y-0.5 lg:col-span-2">
            <CardHeader className="flex flex-row items-start justify-between gap-4">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <Bug className="h-5 w-5 text-slate-600 dark:text-slate-300" />
                  Latest detection
                </CardTitle>
                <CardDescription>Most recent AI classification event.</CardDescription>
              </div>
              {latest ? (
                <div className="flex items-center gap-2">
                  <span className={cn("h-2.5 w-2.5 rounded-full animate-pulse-dot", confidenceColor(latest.confidence))} />
                  <Badge variant={confidenceBadgeVariant(latest.confidence)} className="rounded-full">
                    {latest.confidence.toFixed(0)}%
                  </Badge>
                </div>
              ) : (
                <Badge variant="secondary">No detections</Badge>
              )}
            </CardHeader>
            <CardContent>
              {latest ? (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="group rounded-2xl border bg-white/70 p-3 shadow-sm transition-all hover:shadow-md dark:bg-slate-950/30">
                    <div className="text-xs text-muted-foreground">Node</div>
                    <div className="mt-1 font-semibold">{latest.node}</div>
                  </div>
                  <div className="group rounded-2xl border bg-white/70 p-3 shadow-sm transition-all hover:shadow-md dark:bg-slate-950/30">
                    <div className="text-xs text-muted-foreground">Species</div>
                    <div className="mt-1 font-semibold">{latest.species}</div>
                  </div>
                  <div className="group rounded-2xl border bg-white/70 p-3 shadow-sm transition-all hover:shadow-md dark:bg-slate-950/30">
                    <div className="text-xs text-muted-foreground">Predicted class</div>
                    <div className="mt-1 font-semibold">{latest.predicted_class}</div>
                  </div>
                  <div className="group rounded-2xl border bg-white/70 p-3 shadow-sm transition-all hover:shadow-md dark:bg-slate-950/30">
                    <div className="text-xs text-muted-foreground">Timestamp</div>
                    <div className="mt-1 font-semibold">{formatTimestamp(latest.timestamp)}</div>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border bg-white p-6 text-sm text-muted-foreground shadow-sm dark:bg-slate-900">
                  Listening for acoustic activity…
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="glass-card glow-card transition-all hover:-translate-y-0.5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-slate-600 dark:text-slate-300" />
                Today’s summary
              </CardTitle>
              <CardDescription>Quick snapshot for the selected node.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-2xl border bg-white/70 p-3 shadow-sm dark:bg-slate-950/30">
                <div className="text-xs text-muted-foreground">Total detections today</div>
                <div className="mt-1 text-2xl font-bold">{totalToday}</div>
              </div>
              <div className="rounded-2xl border bg-white/70 p-3 shadow-sm dark:bg-slate-950/30">
                <div className="text-xs text-muted-foreground">Most common pest species</div>
                <div className="mt-1 font-semibold">{commonSpecies}</div>
              </div>
              <div className="rounded-2xl border bg-white/70 p-3 shadow-sm dark:bg-slate-950/30">
                <div className="text-xs text-muted-foreground">Average confidence</div>
                <div className={cn("mt-1 font-semibold", confidenceText(avgConfidence))}>
                  {avgConfidence.toFixed(1)}%
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Charts */}
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="glass-card glow-card transition-all hover:-translate-y-0.5 lg:col-span-2">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Waves className="h-5 w-5" />
                Pest activity over time
              </CardTitle>
              <CardDescription>Detection count by minute.</CardDescription>
            </CardHeader>
            <CardContent className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={activitySeries}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="time" tickMargin={8} tick={axisTickStyle()} />
                  <YAxis allowDecimals={false} tick={axisTickStyle()} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid rgba(148,163,184,.35)",
                      backdropFilter: "blur(10px)",
                      background: "rgba(255,255,255,.85)",
                    }}
                  />
                  <Line type="monotone" dataKey="count" stroke="#2563eb" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>

          <Card className="glass-card glow-card transition-all hover:-translate-y-0.5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <PieChartIcon className="h-5 w-5" />
                Species distribution
              </CardTitle>
              <CardDescription>Share of detected pest species.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Tooltip
                      contentStyle={{
                        borderRadius: 12,
                        border: "1px solid rgba(148,163,184,.35)",
                        backdropFilter: "blur(10px)",
                        background: "rgba(255,255,255,.85)",
                      }}
                    />
                    <Pie
                      data={speciesPie}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={55}
                      outerRadius={88}
                      paddingAngle={2}
                      stroke="rgba(255,255,255,.65)"
                    >
                      {speciesPie.map((_, idx) => (
                        <Cell key={idx} fill={pieColors[idx % pieColors.length]} />
                      ))}
                      <LabelList
                        dataKey="name"
                        position="outside"
                        fill="#1e293b"
                        style={{ fontSize: 12, fontWeight: 600 }}
                        formatter={(value: unknown) => (value != null ? String(value) : "")}
                      />
                    </Pie>
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                {speciesPie.slice(0, 6).map((s, idx) => (
                  <div key={s.name} className="flex items-center gap-2 font-medium text-foreground">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: pieColors[idx % pieColors.length] }} />
                    <span className="truncate">{s.name}</span>
                    <span className="text-muted-foreground">({s.value})</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <Card className="glass-card glow-card transition-all hover:-translate-y-0.5 lg:col-span-3">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5" />
                Confidence trend
              </CardTitle>
              <CardDescription>Confidence score for the most recent detections.</CardDescription>
            </CardHeader>
            <CardContent className="h-[260px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={confidenceSeries} margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.25} />
                  <XAxis dataKey="label" tickMargin={8} tick={axisTickStyle()} />
                  <YAxis domain={[0, 100]} tick={axisTickStyle()} width={28} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 12,
                      border: "1px solid rgba(148,163,184,.35)",
                      backdropFilter: "blur(10px)",
                      background: "rgba(255,255,255,.85)",
                    }}
                    formatter={(value: number | undefined) => [value != null ? `${value}%` : "—", "Confidence"]}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.time ?? ""}
                  />
                  <Line type="monotone" dataKey="confidence" stroke="#22c55e" strokeWidth={2.5} dot={{ r: 4, fill: "#22c55e" }} activeDot={{ r: 6 }} name="Confidence" />
                </LineChart>
              </ResponsiveContainer>
            </CardContent>
          </Card>
        </div>

        {/* Table */}
        <Card className="glass-card glow-card transition-all hover:-translate-y-0.5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <History className="h-5 w-5" /> Detection history
            </CardTitle>
            <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <CardDescription>Sortable, scrollable event log.</CardDescription>
              <div className="flex flex-wrap gap-1.5 text-[11px] sm:justify-end">
                <span className="mr-1 hidden text-muted-foreground sm:inline">Download CSV:</span>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv("All")}
                  className="rounded-full border bg-white/80 px-2.5 py-1 font-medium text-xs text-slate-700 shadow-sm transition hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-900"
                >
                  All nodes
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv("ESP32_SILO_01")}
                  className="rounded-full border bg-white/80 px-2.5 py-1 font-medium text-xs text-slate-700 shadow-sm transition hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-900"
                >
                  ESP32 Silo
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv("Node-1")}
                  className="rounded-full border bg-white/80 px-2.5 py-1 font-medium text-xs text-slate-700 shadow-sm transition hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-900"
                >
                  Node-1
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv("Node-2")}
                  className="rounded-full border bg-white/80 px-2.5 py-1 font-medium text-xs text-slate-700 shadow-sm transition hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-900"
                >
                  Node-2
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv("Node-3")}
                  className="rounded-full border bg-white/80 px-2.5 py-1 font-medium text-xs text-slate-700 shadow-sm transition hover:bg-slate-100 dark:bg-slate-900/70 dark:text-slate-100 dark:hover:bg-slate-900"
                >
                  Node-3
                </button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="rounded-2xl border bg-white/70 shadow-sm backdrop-blur dark:bg-slate-950/30">
              <div className="max-h-[420px] overflow-y-auto">
                <Table className="w-full">
                  <TableHeader className="sticky top-0 bg-white/80 backdrop-blur dark:bg-slate-950/50">
                    <TableRow>
                      <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("node")}>
                        Node <SortHint k="node" />
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("species")}>
                        Species <SortHint k="species" />
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("predicted_class")}>
                        Predicted Class <SortHint k="predicted_class" />
                      </TableHead>
                      <TableHead className="cursor-pointer select-none text-right" onClick={() => toggleSort("confidence")}>
                        Confidence <SortHint k="confidence" />
                      </TableHead>
                      <TableHead className="cursor-pointer select-none" onClick={() => toggleSort("timestamp")}>
                        Timestamp <SortHint k="timestamp" />
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sortedTable.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                          No detections for the selected node yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      sortedTable.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell className="font-medium">{p.node}</TableCell>
                          <TableCell>
                            <Badge variant="secondary" className="transition-colors hover:bg-secondary/80">
                              {p.species}
                            </Badge>
                          </TableCell>
                          <TableCell>{p.predicted_class}</TableCell>
                          <TableCell className={cn("text-right font-semibold", confidenceText(p.confidence))}>
                            {p.confidence.toFixed(0)}%
                          </TableCell>
                          <TableCell className="text-muted-foreground">{formatTimestamp(p.timestamp)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
              <div className="flex items-center justify-between gap-3 border-t px-4 py-3 text-xs text-muted-foreground">
                <div>
                  Sorting: <span className="font-medium text-foreground">{sortKey}</span> ({sortDir})
                </div>
                <div>
                  Showing <span className="font-medium text-foreground">{sortedTable.length}</span> events
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
        </div>
      </div>
    </div>
  );
}