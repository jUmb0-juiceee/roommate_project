import { createServer } from "node:http";
import { monitorEventLoopDelay } from "node:perf_hooks";
import { queryCount } from "./db";
import { streams } from "./stream";

const buckets = [5, 10, 25, 50, 100, 250, 500, 1000, 2000, 5000, 10000, 30000];
const counts = new Map<number, number>();
const durations = new Map<
  string,
  { sum: number; count: number; bins: number[] }
>();
export function observeTiming(path: string, status: number, ms: number) {
  // Only allowlisted route families from observe(), never IDs or query strings.
  const family = path.split("/")[3] ?? "other";
  const d = durations.get(family) ?? {
    sum: 0,
    count: 0,
    bins: buckets.map(() => 0),
  };
  d.sum += ms;
  d.count++;
  buckets.forEach((v, i) => {
    if (ms <= v) d.bins[i]++;
  });
  durations.set(family, d);
  counts.set(status, (counts.get(status) ?? 0) + 1);
}
type JobStats = {
  jobs: number;
  skips: number;
  failures: number;
  lastSuccess: string | null;
  jobMs: number;
};
function render(stats: JobStats, lag: number) {
  const memory = process.memoryUsage(),
    cpu = process.cpuUsage(),
    sse = streams.metrics();
  const metrics = {
    rss_bytes: memory.rss,
    heap_bytes: memory.heapUsed,
    cpu_seconds_total: (cpu.user + cpu.system) / 1e6,
    uptime_seconds: process.uptime(),
    event_loop_p95_seconds: lag,
    sql_calls_total: queryCount,
    jobs_total: stats.jobs,
    jobs_failed_total: stats.failures,
    jobs_skipped_total: stats.skips,
    last_job_seconds: stats.jobMs / 1000,
    last_success_timestamp_seconds: stats.lastSuccess
      ? Date.parse(stats.lastSuccess) / 1000
      : 0,
    sse_active: sse.active,
    sse_signals_total: sse.signals,
    sse_failures_total: sse.failures,
    sse_refreshes_total: sse.refreshes,
  };
  const lines = Object.entries(metrics).map(
    ([k, v]) => "roommate_" + k + " " + v,
  );
  for (const [code, n] of counts)
    lines.push(`roommate_requests_total{code="${code}"} ${n}`);
  const name = "roommate_http_duration_seconds";
  lines.push("# TYPE " + name + " histogram");
  for (const [key, d] of durations) {
    const label = `family="${key}"`;
    buckets.forEach((v, i) =>
      lines.push(`${name}_bucket{${label},le="${v / 1000}"} ${d.bins[i]}`),
    );
    lines.push(
      `${name}_bucket{${label},le="+Inf"} ${d.count}`,
      `${name}_count{${label}} ${d.count}`,
      `${name}_sum{${label}} ${d.sum / 1000}`,
    );
  }
  return lines.join("\n") + "\n";
}
export function exporter(stats: JobStats) {
  const lag = monitorEventLoopDelay({ resolution: 20 });
  lag.enable();
  const server = createServer((req, res) => {
    if (req.method !== "GET" || req.url !== "/metrics") {
      res.writeHead(404).end();
      return;
    }
    res.setHeader("Content-Type", "text/plain; version=0.0.4");
    res.end(render(stats, lag.percentile(95) / 1e9));
  });
  server.listen(9090, "0.0.0.0");
  return () => {
    lag.disable();
    server.close();
  };
}
