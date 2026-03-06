import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const LOG_FILE_PATH = path.join(process.cwd(), "silo_telemetry_log.csv");

export async function GET(request: Request) {
  try {
    if (!fs.existsSync(LOG_FILE_PATH)) {
      return new NextResponse("No history available.\n", {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="detections_empty.csv"`,
        },
      });
    }

    const url = new URL(request.url);
    const node = url.searchParams.get("node") || "All";

    const raw = fs.readFileSync(LOG_FILE_PATH, "utf8");
    const lines = raw.split(/\r?\n/).filter(Boolean);
    if (lines.length === 0) {
      return new NextResponse("No history available.\n", {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="detections_empty.csv"`,
        },
      });
    }

    const [header, ...rows] = lines;
    const filteredRows =
      node === "All"
        ? rows
        : rows.filter((line) => {
            const cols = line.split(",");
            const deviceId = cols[1] ?? "";
            return deviceId === node;
          });

    const filenameSafeNode = node === "All" ? "all-nodes" : node.replace(/[^a-zA-Z0-9_-]+/g, "_");
    const body = [header, ...filteredRows].join("\n") + "\n";

    return new NextResponse(body, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="detections_${filenameSafeNode}.csv"`,
      },
    });
  } catch (error) {
    console.error("Failed to read history CSV:", error);
    return new NextResponse("Failed to read history.\n", {
      status: 500,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
}

