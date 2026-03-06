import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

type PerClassAcc = {
  className: string;
  correct: number;
  total: number;
  accuracy: number;
};

type EvalPayload = {
  datasetName: string;
  overallAccuracy: number;
  totalSamples: number;
  perClass: PerClassAcc[];
  runAt: string;
};

let lastEval: EvalPayload | null = null;
const EVAL_FILE_PATH = path.join(process.cwd(), "eval_summary.json");

function loadEvalFromFile(): EvalPayload | null {
  if (!fs.existsSync(EVAL_FILE_PATH)) return null;
  try {
    const raw = fs.readFileSync(EVAL_FILE_PATH, "utf8");
    return JSON.parse(raw) as EvalPayload;
  } catch (e) {
    console.error("Failed to load eval summary:", e);
    return null;
  }
}

function saveEvalToFile(data: EvalPayload) {
  try {
    fs.writeFileSync(EVAL_FILE_PATH, JSON.stringify(data, null, 2));
  } catch (e) {
    console.error("Failed to save eval summary:", e);
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Partial<EvalPayload>;

    if (
      typeof body.overallAccuracy !== "number" ||
      typeof body.totalSamples !== "number" ||
      !Array.isArray(body.perClass)
    ) {
      return NextResponse.json(
        { success: false, error: "Invalid eval payload" },
        { status: 400 },
      );
    }

    lastEval = {
      datasetName: body.datasetName ?? "test_small",
      overallAccuracy: body.overallAccuracy,
      totalSamples: body.totalSamples,
      perClass: body.perClass.map((p) => ({
        className: p.className,
        correct: p.correct,
        total: p.total,
        accuracy: p.accuracy,
      })),
      runAt: body.runAt ?? new Date().toISOString(),
    };

    saveEvalToFile(lastEval);

    return NextResponse.json({ success: true, eval: lastEval });
  } catch (error) {
    console.error("Failed to accept eval payload:", error);
    return NextResponse.json(
      { success: false, error: "Invalid payload" },
      { status: 400 },
    );
  }
}

export async function GET() {
  if (!lastEval) {
    lastEval = loadEvalFromFile();
  }
  return NextResponse.json({ eval: lastEval });
}

