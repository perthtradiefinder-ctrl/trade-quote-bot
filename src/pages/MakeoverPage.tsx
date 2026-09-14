import { Check, ImagePlus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, Card, ErrorBanner, Field, Input, LoadingBlock, Page, PageHeader, Select } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { readQuoteBuilderDraft, writeQuoteBuilderDraft } from "../features/quotes/presentation";
import { approveJobMakeover, listJobs } from "../lib/data";
import { supabase } from "../lib/supabase";
import type { Job } from "../lib/types";

type Point = { x: number; y: number };

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(new Error("Photo could not be read"));
    reader.readAsDataURL(file);
  });
}

function dataUrlBlob(value: string): Blob {
  const match = /^data:(image\/(jpeg|png|webp));base64,(.+)$/s.exec(value);
  if (!match) throw new Error("Makeover image could not be prepared for storage");
  const binary = atob(match[3]);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return new Blob([bytes], { type: match[1] });
}

async function authToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session?.access_token) throw new Error("Sign in again and retry");
  return data.session.access_token;
}

function polygonMask(width: number, height: number, points: Point[]): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Mask canvas is unavailable");
  context.fillStyle = "rgba(0,0,0,1)";
  context.fillRect(0, 0, width, height);
  context.globalCompositeOperation = "destination-out";
  context.beginPath();
  points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
  context.closePath();
  context.fill();
  return canvas.toDataURL("image/png");
}

function generationSourceDataUrl(image: HTMLImageElement, width: number, height: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Photo canvas is unavailable");
  context.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", 0.9);
}

export function MakeoverPage() {
  const { business } = useBusiness();
  const [searchParams] = useSearchParams();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [jobId, setJobId] = useState(searchParams.get("job") ?? "");
  const [source, setSource] = useState("");
  const [points, setPoints] = useState<Point[]>([]);
  const [product, setProduct] = useState("Atlas Nuovo Pave");
  const [size, setSize] = useState("190 x 190 x 60 mm");
  const [mainColour, setMainColour] = useState("Charcoal");
  const [pattern, setPattern] = useState("Straight / stack bond");
  const [borderEnabled, setBorderEnabled] = useState(true);
  const [borderColour, setBorderColour] = useState("Limestone");
  const [borderCourses, setBorderCourses] = useState("1");
  const [borderPosition, setBorderPosition] = useState("1 course inset");
  const [generated, setGenerated] = useState("");
  const [approvedId, setApprovedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    void listJobs(business.businessId)
      .then((next) => setJobs(next.filter((job) => !["completed", "cancelled"].includes(job.status))))
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Jobs failed to load"))
      .finally(() => setLoading(false));
  }, [business?.businessId]);

  useEffect(() => {
    if (!source) return;
    const image = new Image();
    image.onload = () => {
      imageRef.current = image;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const max = 1200;
      const scale = Math.min(1, max / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.round(image.naturalWidth * scale);
      canvas.height = Math.round(image.naturalHeight * scale);
      setPoints([]);
      draw(image, []);
    };
    image.src = source;
  }, [source]);

  function draw(image = imageRef.current, nextPoints = points) {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (!nextPoints.length) return;
    context.strokeStyle = "#FF6400";
    context.fillStyle = "rgba(255,100,0,0.18)";
    context.lineWidth = Math.max(3, canvas.width / 220);
    context.beginPath();
    nextPoints.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
    if (nextPoints.length > 2) context.closePath();
    context.stroke();
    if (nextPoints.length > 2) context.fill();
    nextPoints.forEach((point) => {
      context.beginPath();
      context.arc(point.x, point.y, Math.max(5, canvas.width / 130), 0, Math.PI * 2);
      context.fillStyle = "#FF6400";
      context.fill();
    });
  }

  async function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Choose an image file");
    if (file.size > 3_000_000) return setError("Use a photo smaller than 3 MB");
    setError(null);
    setGenerated("");
    setApprovedId(null);
    setSource(await readImage(file));
  }

  function mark(event: ReactPointerEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas || !source) return;
    const rect = canvas.getBoundingClientRect();
    const point = { x: (event.clientX - rect.left) * canvas.width / rect.width, y: (event.clientY - rect.top) * canvas.height / rect.height };
    const next = [...points, point];
    setPoints(next);
    draw(imageRef.current, next);
  }

  function visualSpec(): Record<string, unknown> {
    return {
      product: product.trim(),
      size: size.trim(),
      mainColour: mainColour.trim(),
      pattern: pattern.trim(),
      border: {
        enabled: borderEnabled,
        colour: borderEnabled ? borderColour.trim() : null,
        courses: borderEnabled ? Number(borderCourses || "1") : 0,
        position: borderEnabled ? borderPosition.trim() : null,
      },
    };
  }

  async function generate() {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image || !source || points.length < 3) return setError("Upload a photo and mark at least 3 points around the paving area");
    if (!jobId) return setError("Select the job before generating a quote concept");
    setBusy(true);
    setError(null);
    setApprovedId(null);
    try {
      const token = await authToken();
      const response = await fetch("/api/generate-makeover", {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: generationSourceDataUrl(image, canvas.width, canvas.height),
          maskDataUrl: polygonMask(canvas.width, canvas.height, points),
          paver: { name: product, size, mainColour, borderColour },
          pattern,
          border: { enabled: borderEnabled, courses: Number(borderCourses || "1"), position: borderPosition },
        }),
      });
      const payload = await response.json() as { imageDataUrl?: string; error?: string };
      if (!response.ok || !payload.imageDataUrl) throw new Error(payload.error || "Makeover generation failed");
      setGenerated(payload.imageDataUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Makeover generation failed");
    } finally {
      setBusy(false);
    }
  }

  async function approve() {
    if (!business || !jobId || !source || !generated) return;
    setBusy(true);
    setError(null);
    try {
      const sourceBlob = dataUrlBlob(source);
      const conceptBlob = dataUrlBlob(generated);
      const saved = await approveJobMakeover({
        businessId: business.businessId,
        jobId,
        sourceBlob,
        conceptBlob,
        visualSpec: visualSpec(),
      });
      const draft = readQuoteBuilderDraft(jobId);
      writeQuoteBuilderDraft(jobId, { ...draft, makeoverId: saved.makeoverId });
      setApprovedId(saved.makeoverId);
    } catch (cause) {
      setError(cause instanceof Error ? `Approve failed: ${cause.message}` : "Makeover approval could not be stored");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Page><LoadingBlock label="Loading Paver Makeover…" /></Page>;

  return (
    <Page>
      <PageHeader title="Paver Makeover" description="Visualise contractor-confirmed paving selections. This tool never measures or prices the job." />
      {error ? <ErrorBanner message={error} /> : null}
      <div className="space-y-4">
        <Card className="space-y-4">
          <Field label="Job"><Select value={jobId} onChange={(event) => { setJobId(event.target.value); setGenerated(""); setApprovedId(null); }}><option value="">Select job</option>{jobs.map((job) => <option key={job.id} value={job.id}>{job.label}</option>)}</Select></Field>
          <div className="rounded-xl border border-orange-200 bg-orange-50 p-3 text-xs leading-5 text-orange-900"><strong>AI visualises. MakQuote calculates. Contractor confirms.</strong> The marked photo area is visual only and never changes measured m², border run, waste, purchasing or price.</div>
          <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-extrabold text-[#1F2328]"><ImagePlus size={19} /> Choose site photo<input className="hidden" type="file" accept="image/*" onChange={(event) => void choosePhoto(event)} /></label>
          {source ? <><p className="text-xs leading-5 text-slate-500">Tap around the paving area to create a polygon. Use Reset if you need to mark it again.</p><canvas ref={canvasRef} onPointerDown={mark} className="w-full touch-none rounded-xl border border-slate-200 bg-slate-100" /><Button type="button" variant="secondary" className="w-full" onClick={() => { setPoints([]); draw(imageRef.current, []); }}><Trash2 size={17} className="mr-2 inline" /> Reset marked area</Button></> : null}
        </Card>

        <Card className="space-y-3">
          <h2 className="font-bold text-slate-950">Confirmed visual selections</h2>
          <Field label="Paver product"><Input value={product} onChange={(event) => setProduct(event.target.value)} /></Field>
          <Field label="Paver size"><Input value={size} onChange={(event) => setSize(event.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-3"><Field label="Main colour"><Input value={mainColour} onChange={(event) => setMainColour(event.target.value)} /></Field><Field label="Pattern"><Input value={pattern} onChange={(event) => setPattern(event.target.value)} /></Field></div>
          <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={borderEnabled} onChange={(event) => setBorderEnabled(event.target.checked)} /><span><strong className="block">Border / feature course</strong><span className="text-xs text-slate-500">Visual instruction only. Confirmed border quantity stays in Materials.</span></span></label>
          {borderEnabled ? <div className="grid gap-3 sm:grid-cols-3"><Field label="Border colour"><Input value={borderColour} onChange={(event) => setBorderColour(event.target.value)} /></Field><Field label="Courses"><Input inputMode="numeric" value={borderCourses} onChange={(event) => setBorderCourses(event.target.value)} /></Field><Field label="Position"><Select value={borderPosition} onChange={(event) => setBorderPosition(event.target.value)}><option>Outer edge</option><option>1 course inset</option><option>2 courses inset</option><option>Custom inset</option></Select></Field></div> : null}
          <Button type="button" className="w-full" disabled={busy || !jobId || !source || points.length < 3} onClick={() => void generate()}><Sparkles size={18} className="mr-2 inline" />{busy ? "Generating…" : "Generate Makeover"}</Button>
        </Card>

        {generated ? <Card className="space-y-3"><h2 className="font-bold text-slate-950">Concept result</h2><img src={generated} alt="Generated paving concept" className="w-full rounded-xl border border-slate-200" /><p className="text-xs leading-5 text-slate-500"><strong>Concept visualisation:</strong> indicative only. Final appearance may vary with site conditions, lighting, product batch and installation details. Confirmed quote specifications and measurements remain authoritative.</p><div className="grid grid-cols-2 gap-2"><Button variant="secondary" disabled={busy} onClick={() => { setGenerated(""); setApprovedId(null); }}>Regenerate</Button><Button disabled={busy || Boolean(approvedId)} onClick={() => void approve()}><Check size={17} className="mr-1 inline" /> {approvedId ? "Approved" : busy ? "Saving…" : "Approve for quote"}</Button></div>{approvedId ? <><div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-bold text-emerald-800">Approved concept stored against this job and selected for the next immutable quote version.</div><Link to={`/quote-builder?job=${encodeURIComponent(jobId)}`} className="block text-center text-sm font-semibold text-slate-700 underline">Review in Quote Builder</Link></> : null}</Card> : null}
      </div>
    </Page>
  );
}
