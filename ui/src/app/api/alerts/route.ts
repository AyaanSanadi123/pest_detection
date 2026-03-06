import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

// 1. Temporary UI State
let alertsDB: any[] = [];
let idCounter = 0;

function generateUniqueId() {
  idCounter = (idCounter + 1) % 1000;
  return Date.now() * 1000 + idCounter;
}

// 2. CSV Permanent Storage Setup
const LOG_FILE_PATH = path.join(process.cwd(), 'silo_telemetry_log.csv');

// Boot sequence: Create the CSV with advanced headers if it doesn't exist
if (!fs.existsSync(LOG_FILE_PATH)) {
    const headers = 'timestamp,device_id,predicted_class,confidence,inference_time_ms\n';
    fs.writeFileSync(LOG_FILE_PATH, headers);
    console.log("📄 Created new telemetry log: silo_telemetry_log.csv");
}

export async function POST(request: Request) {
  try {
    const payload = await request.json();
    
    // Accept either legacy or new dashboard payload shapes.
    // Legacy (current): { device_id, predicted_class, confidence, rms_energy, inference_time_ms, timestamp }
    // New (requested): { node, species, predicted_class, confidence, timestamp }
    const device_id = payload?.device_id ?? payload?.deviceId ?? payload?.node ?? payload?.device;
    const predicted_class = payload?.predicted_class ?? payload?.predictedClass ?? payload?.insect ?? payload?.species;
    const species = payload?.species ?? payload?.insect ?? predicted_class ?? "Unknown";
    const timestamp = payload?.timestamp ?? new Date().toISOString();
    const rms_energy = payload?.rms_energy ?? payload?.rmsEnergy;
    const inference_time_ms = payload?.inference_time_ms ?? payload?.inferenceTimeMs;

    // confidence may be 0–1 or 0–100; normalize to 0–100 number
    const rawConfidence = payload?.confidence;
    const confidence =
      typeof rawConfidence === "number"
        ? rawConfidence <= 1
          ? rawConfidence * 100
          : rawConfidence
        : Number.isFinite(Number(rawConfidence))
          ? Number(rawConfidence) <= 1
            ? Number(rawConfidence) * 100
            : Number(rawConfidence)
          : 0;
    
    // --- TRACK A: Update the Live Next.js Dashboard ---
    const newAlert = { 
      id: generateUniqueId(),
      // New dashboard fields
      node: String(device_id ?? "Unknown"),
      species: String(species ?? "Unknown"),
      predicted_class: String(predicted_class ?? "Unknown"),
      confidence,
      timestamp,

      // Legacy fields kept for compatibility with older UI code
      deviceId: String(device_id ?? "Unknown"),
      insect: String(predicted_class ?? "Unknown"),
    };
    
    alertsDB.unshift(newAlert);
    if (alertsDB.length > 500) alertsDB.pop(); // Prevent memory bloat

    // --- TRACK B: Append to the CSV for Future Data Science ---
    const csvLine = `${timestamp},${device_id ?? ""},${predicted_class ?? ""},${confidence},${inference_time_ms ?? ""}\n`;
    fs.appendFileSync(LOG_FILE_PATH, csvLine);

    return NextResponse.json({ success: true, alert: newAlert });
    
  } catch (error) {
    console.error("Failed to log alert:", error);
    return NextResponse.json({ success: false, error: "Invalid payload" }, { status: 400 });
  }
}

function loadAlertsFromCsv(): any[] {
  if (!fs.existsSync(LOG_FILE_PATH)) return [];
  try {
    const raw = fs.readFileSync(LOG_FILE_PATH, "utf8");
    const lines = raw.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) return [];
    const [, ...rows] = lines;
    const recent = rows.slice(-500);
    const alerts = recent
      .map((line, idx) => {
        const [timestamp, device_id, predicted_class, confidence, inference_time_ms] = line.split(",");
        if (!timestamp || !device_id) return null;
        return {
          id: (idx * 1000) + (timestamp ? new Date(timestamp).getTime() : Date.now()),
          node: device_id,
          species: predicted_class ?? "Unknown",
          predicted_class: predicted_class ?? "Unknown",
          confidence: Number(confidence) || 0,
          timestamp,
          deviceId: device_id,
          insect: predicted_class ?? "Unknown",
        };
      })
      .filter(Boolean)
      .reverse();
    return alerts;
  } catch (e) {
    console.error("Failed to load CSV:", e);
    return [];
  }
}

export async function GET() {
  if (alertsDB.length === 0) {
    const fromCsv = loadAlertsFromCsv();
    if (fromCsv.length > 0) {
      alertsDB = fromCsv;
    }
  }
  return NextResponse.json({ alerts: alertsDB });
}