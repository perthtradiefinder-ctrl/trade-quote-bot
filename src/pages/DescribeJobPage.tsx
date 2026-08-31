import { Camera, Check, ImagePlus, Mic, MicOff, Sparkles, Type, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, ErrorBanner, Field, Input, LoadingBlock, Select, Textarea } from "../components/ui";
import { useBusiness } from "../features/business/BusinessProvider";
import { extractJobIntake, listCustomers, listJobs, uploadJobPhoto, type JobIntakeSuggestion } from "../lib/data";
import type { Customer, Job } from "../lib/types";

const SERVICE_TYPES = ["New paving installation", "Driveway paving", "Remove and replace paving", "Pool paving", "Paving repairs"] as const;

type SpeechRecognitionEventLike = {
  resultIndex: number;
  results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
};

type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

type PhotoDraft = {
  id: string;
  name: string;
  dataUrl: string;
  uploaded: boolean;
};

type IntakeMeasurement = {
  lengthM: number;
  widthM: number;
  areaM2: number;
};

type IntakeSuggestionWithMeasurements = JobIntakeSuggestion & {
  measurements?: IntakeMeasurement[];
};

function speechCtor(): SpeechRecognitionCtor | null {
  const scoped = window as typeof window & {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return scoped.SpeechRecognition ?? scoped.webkitSpeechRecognition ?? null;
}

function dataUrlFor(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Photo could not be read"));
    reader.readAsDataURL(blob);
  });
}

async function compressPhoto(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const width = Math.max(1, Math.round(image.naturalWidth * scale));
    const height = Math.max(1, Math.round(image.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Photo processing is unavailable on this device");
    context.drawImage(image, 0, 0, width, height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((next) => next ? resolve(next) : reject(new Error("Photo could not be compressed")), "image/jpeg", 0.76);
    });
    return { blob, dataUrl: await dataUrlFor(blob) };
  } finally {
    URL.revokeObjectURL(source);
  }
}

function normalizeService(value: string | null): typeof SERVICE_TYPES[number] {
  const text = (value ?? "").toLowerCase();
  if (text.includes("driveway")) return "Driveway paving";
  if (text.includes("pool")) return "Pool paving";
  if (text.includes("repair")) return "Paving repairs";
  if (text.includes("remove") || text.includes("replace")) return "Remove and replace paving";
  return "New paving installation";
}

function stringValue(value: number | null): string {
  return value === null ? "" : String(value);
}

function isMeasurementSummaryNote(value: string): boolean {
  const text = value.trim();
  if (/^measurements?:/i.test(text)) return true;
  return /\b(?:areas?|sections?)\b/i.test(text) && /\d+(?:\.\d+)?\s*(?:x|×|by)\s*\d+(?:\.\d+)?\s*m\b/i.test(text);
}

export function DescribeJobPage() {
  const { business } = useBusiness();
  const navigate = useNavigate();
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [jobId, setJobId] = useState("");
  const [mode, setMode] = useState<"voice" | "type">("voice");
  const [description, setDescription] = useState("");
  const [listening, setListening] = useState(false);
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [suggestion, setSuggestion] = useState<JobIntakeSuggestion | null>(null);
  const [serviceType, setServiceType] = useState<typeof SERVICE_TYPES[number]>(SERVICE_TYPES[0]);
  const [areaM2, setAreaM2] = useState("");
  const [existingPaversRemovalAreaM2, setExistingPaversRemovalAreaM2] = useState("");
  const [excavationAreaM2, setExcavationAreaM2] = useState("");
  const [excavationDepthMm, setExcavationDepthMm] = useState("");
  const [baseDepthMm, setBaseDepthMm] = useState("");
  const [beddingDepthMm, setBeddingDepthMm] = useState("");
  const [edgingM, setEdgingM] = useState("");
  const [siteNotes, setSiteNotes] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!business) return;
    setLoading(true);
    setError(null);
    void Promise.all([listCustomers(business.businessId), listJobs(business.businessId)])
      .then(([nextCustomers, nextJobs]) => {
        setCustomers(nextCustomers.filter((customer) => customer.status === "active"));
        setJobs(nextJobs);
      })
      .catch((cause) => setError(cause instanceof Error ? cause.message : "Job intake failed to load"))
      .finally(() => setLoading(false));
    return () => recognitionRef.current?.stop();
  }, [business?.businessId]);

  const filteredJobs = useMemo(() => customerId ? jobs.filter((job) => job.customer_id === customerId) : [], [jobs, customerId]);
  const selectedJob = jobs.find((job) => job.id === jobId);
  const measurements = ((suggestion as IntakeSuggestionWithMeasurements | null)?.measurements ?? []);
  const calculatedAreaM2 = measurements.reduce((sum, item) => sum + item.areaM2, 0);

  function startVoice() {
    setError(null);
    const Ctor = speechCtor();
    if (!Ctor) {
      setMode("type");
      setError("Voice recognition is not available in this browser. Type the job description instead.");
      return;
    }
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-AU";
    recognition.onresult = (event) => {
      let finalText = "";
      for (let index = event.resultIndex; index < event.results.length; index += 1) {
        if (event.results[index].isFinal) finalText += `${event.results[index][0].transcript} `;
      }
      if (finalText.trim()) setDescription((current) => `${current}${current.trim() ? " " : ""}${finalText.trim()}`);
    };
    recognition.onerror = () => {
      setListening(false);
      setError("Microphone capture stopped. You can retry or type the description.");
    };
    recognition.onend = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  }

  function stopVoice() {
    recognitionRef.current?.stop();
    setListening(false);
  }

  async function addPhotos(files: FileList | null) {
    if (!business || !files?.length) return;
    if (!jobId) {
      setError("Choose the customer and job before adding site photos.");
      return;
    }
    const room = Math.max(0, 3 - photos.length);
    if (!room) {
      setError("Up to 3 site photos can be analysed at once.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      for (const file of Array.from(files).slice(0, room)) {
        const compressed = await compressPhoto(file);
        if (compressed.blob.size > 1_000_000) throw new Error("Photo is still too large after compression. Try a different photo.");
        const id = crypto.randomUUID();
        setPhotos((current) => [...current, { id, name: file.name || "site-photo.jpg", dataUrl: compressed.dataUrl, uploaded: false }]);
        await uploadJobPhoto({ businessId: business.businessId, jobId, blob: compressed.blob, originalFilename: file.name || "site-photo.jpg" });
        setPhotos((current) => current.map((photo) => photo.id === id ? { ...photo, uploaded: true } : photo));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Photo upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function analyse() {
    if (!business || !jobId) return;
    if (!description.trim() && photos.length === 0) {
      setError("Describe the job or add at least one site photo.");
      return;
    }
    setBusy(true);
    setError(null);
    setConfirmed(false);
    try {
      const result = await extractJobIntake({ businessId: business.businessId, text: description, images: photos.map((photo) => photo.dataUrl) });
      setSuggestion(result);
      setServiceType(normalizeService(result.serviceType));
      setAreaM2(stringValue(result.areaM2));
      setExistingPaversRemovalAreaM2(stringValue(result.existingPaversRemovalAreaM2 ?? null));
      setExcavationAreaM2(stringValue(result.excavationAreaM2 ?? null));
      setExcavationDepthMm(stringValue(result.excavationDepthMm));
      setBaseDepthMm(stringValue(result.baseDepthMm));
      setBeddingDepthMm(stringValue(result.beddingDepthMm));
      setEdgingM(stringValue(result.edgingM));
      const notes = [result.accessNotes, result.materialNotes, result.demolitionNotes, ...result.otherNotes];
      setSiteNotes(notes
        .filter((value): value is string => typeof value === "string" && Boolean(value.trim()))
        .filter((value) => !isMeasurementSummaryNote(value))
        .join("\n"));
    } catch (cause) {
      setSuggestion(null);
      setError(cause instanceof Error ? cause.message : "AI extraction failed");
    } finally {
      setBusy(false);
    }
  }

  function continueToQuote() {
    if (!jobId || !confirmed) return;
    const payload = {
      serviceType,
      areaM2,
      existingPaversRemovalAreaM2,
      excavationAreaM2,
      excavationDepthMm,
      baseDepthMm,
      beddingDepthMm,
      edgingM,
      measurements,
      notes: siteNotes,
      description: description.trim(),
    };
    sessionStorage.setItem(`quickquote:intake:${jobId}`, JSON.stringify(payload));
    navigate(`/quotes/new?job=${encodeURIComponent(jobId)}&intake=1`);
  }

  if (loading) return <main className="min-h-screen bg-[#0b1016] px-4 py-8 text-white"><LoadingBlock label="Loading AI job intake…" /></main>;

  return (
    <main className="min-h-[calc(100vh-74px)] bg-[#0b1016] pb-28 text-white lg:pb-10">
      <div className="mx-auto w-full max-w-2xl px-4 pb-10 pt-5 sm:px-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black tracking-[-0.04em]">Describe the job</h1>
            <p className="mt-1 text-sm leading-6 text-slate-400">Speak, type or add photos. You confirm every detail before pricing.</p>
          </div>
          <Sparkles className="mt-1 text-[#ff9200]" size={24} />
        </div>

        {error ? <div className="mt-4"><ErrorBanner message={error} /></div> : null}

        <section className="mt-5 rounded-[18px] bg-white p-4 text-[#0b1016] shadow-[0_8px_28px_rgba(0,0,0,0.2)]">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Customer"><Select value={customerId} onChange={(event) => { setCustomerId(event.target.value); setJobId(""); setPhotos([]); }}><option value="">Select customer</option>{customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.display_name}</option>)}</Select></Field>
            <Field label="Job"><Select value={jobId} disabled={!customerId} onChange={(event) => { setJobId(event.target.value); setPhotos([]); }}><option value="">Select job</option>{filteredJobs.map((job) => <option key={job.id} value={job.id}>{job.label}</option>)}</Select></Field>
          </div>
          <div className="mt-3 flex gap-4 text-xs font-bold text-slate-500"><Link to="/customers/new" className="underline">Add customer</Link>{customerId ? <Link to={`/customers/${customerId}/jobs/new`} className="underline">Add job</Link> : null}</div>
        </section>

        <section className="mt-4 overflow-hidden rounded-[18px] bg-white text-[#0b1016] shadow-[0_8px_28px_rgba(0,0,0,0.2)]">
          <div className="grid grid-cols-2 border-b border-slate-100 p-1.5">
            <button type="button" onClick={() => setMode("voice")} className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-black ${mode === "voice" ? "bg-[#0b1016] text-white" : "text-slate-500"}`}><Mic size={17} /> Voice</button>
            <button type="button" onClick={() => setMode("type")} className={`flex min-h-11 items-center justify-center gap-2 rounded-xl text-sm font-black ${mode === "type" ? "bg-[#0b1016] text-white" : "text-slate-500"}`}><Type size={17} /> Type</button>
          </div>
          <div className="p-4">
            {mode === "voice" ? <div className="text-center">
              <button type="button" onClick={listening ? stopVoice : startVoice} className={`mx-auto grid h-24 w-24 place-items-center rounded-full shadow-lg transition ${listening ? "bg-red-500 text-white" : "bg-[#ff9200] text-[#0b1016]"}`} aria-label={listening ? "Stop recording" : "Start voice input"}>{listening ? <MicOff size={34} /> : <Mic size={36} />}</button>
              <p className="mt-3 text-sm font-black">{listening ? "Listening… tap to stop" : "Tap and describe the job"}</p>
              <p className="mt-1 text-xs text-slate-500">Example: “50 squares driveway, 150 excavation, 100 base, 30 bedding.”</p>
            </div> : null}
            <Field label={mode === "voice" ? "Transcript" : "Job description"}><Textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Describe area, removal, depths, edging, access, products and anything unusual…" maxLength={12000} /></Field>
          </div>
        </section>

        <section className="mt-4 rounded-[18px] bg-white p-4 text-[#0b1016] shadow-[0_8px_28px_rgba(0,0,0,0.2)]">
          <div className="flex items-center justify-between gap-3"><div><h2 className="font-black">Site photos</h2><p className="mt-1 text-xs text-slate-500">Stored against {selectedJob?.label ?? "the selected job"}. Photos can suggest conditions, never measurements or price.</p></div><span className="text-xs font-bold text-slate-400">{photos.length}/3</span></div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#0b1016] text-sm font-black text-white ${!jobId || busy ? "pointer-events-none opacity-40" : ""}`}><Camera size={18} /> Take photo<input className="hidden" type="file" accept="image/*" capture="environment" onChange={(event) => void addPhotos(event.target.files)} /></label>
            <label className={`flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 text-sm font-black ${!jobId || busy ? "pointer-events-none opacity-40" : ""}`}><ImagePlus size={18} /> Choose photo<input className="hidden" type="file" accept="image/*" multiple onChange={(event) => void addPhotos(event.target.files)} /></label>
          </div>
          {photos.length ? <div className="mt-3 grid grid-cols-3 gap-2">{photos.map((photo) => <div key={photo.id} className="relative aspect-square overflow-hidden rounded-xl bg-slate-100"><img src={photo.dataUrl} alt="Site upload" className="h-full w-full object-cover" /><span className={`absolute bottom-1 left-1 rounded-md px-1.5 py-0.5 text-[9px] font-black ${photo.uploaded ? "bg-emerald-500 text-white" : "bg-black/70 text-white"}`}>{photo.uploaded ? "SAVED" : "UPLOADING"}</span><button type="button" onClick={() => setPhotos((current) => current.filter((item) => item.id !== photo.id))} className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white" aria-label="Remove photo from AI analysis"><X size={14} /></button></div>)}</div> : null}
        </section>

        <Button className="mt-4 w-full" disabled={!jobId || busy || (!description.trim() && photos.length === 0)} onClick={() => void analyse()}><Sparkles size={18} className="mr-2 inline" />{busy ? "Analysing…" : "Extract job details"}</Button>

        {suggestion ? <section className="mt-4 rounded-[18px] bg-white p-4 text-[#0b1016] shadow-[0_8px_28px_rgba(0,0,0,0.2)]">
          <div className="flex items-start gap-3"><div className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-emerald-100 text-emerald-700"><Check size={18} /></div><div><h2 className="font-black">Confirm extracted details</h2><p className="mt-1 text-xs leading-5 text-slate-500">AI suggestions are editable. Nothing below reaches the pricing engine until you confirm.</p></div></div>
          {suggestion.requiresConfirmation.length ? <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-900"><strong>Check carefully:</strong> {suggestion.requiresConfirmation.join(", ")}</div> : null}
          <div className="mt-4 space-y-3">
            <Field label="Paving template"><Select value={serviceType} onChange={(event) => setServiceType(event.target.value as typeof SERVICE_TYPES[number])}>{SERVICE_TYPES.map((item) => <option key={item}>{item}</option>)}</Select></Field>
            <div className="grid grid-cols-2 gap-3"><Field label={measurements.length ? "Paving total m²" : "Paving area m²"}><Input inputMode="decimal" value={areaM2} onChange={(event) => setAreaM2(event.target.value)} /></Field><Field label="Edging m"><Input inputMode="decimal" value={edgingM} onChange={(event) => setEdgingM(event.target.value)} /></Field></div>
            <div className="grid grid-cols-2 gap-3"><Field label="Existing paver removal m²" hint="Leave blank only when removal covers the full paving area."><Input inputMode="decimal" value={existingPaversRemovalAreaM2} onChange={(event) => setExistingPaversRemovalAreaM2(event.target.value)} /></Field><Field label="Excavation area m²" hint="Leave blank only when excavation covers the full paving area."><Input inputMode="decimal" value={excavationAreaM2} onChange={(event) => setExcavationAreaM2(event.target.value)} /></Field></div>
            {measurements.length ? <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="flex items-start justify-between gap-3"><div><h3 className="text-sm font-black">Measurements</h3><p className="mt-0.5 text-[11px] text-slate-500">Calculated from the dimensions you supplied.</p></div><span className="rounded-full bg-white px-2 py-1 text-[10px] font-black text-slate-500">{measurements.length} AREAS</span></div>
              <div className="mt-3 divide-y divide-slate-200">{measurements.map((item, index) => <div key={`${item.lengthM}-${item.widthM}-${index}`} className="grid grid-cols-[1fr_auto] gap-3 py-2 text-sm"><span><strong>Area {index + 1}</strong><span className="ml-2 text-slate-500">{item.lengthM} × {item.widthM} m</span></span><strong>{item.areaM2.toFixed(2)} m²</strong></div>)}</div>
              <div className="mt-2 flex items-center justify-between border-t border-slate-300 pt-2 text-sm"><span className="font-black">Calculated total</span><strong className="text-base">{calculatedAreaM2.toFixed(2)} m²</strong></div>
            </div> : null}
            <div className="grid grid-cols-3 gap-2"><Field label="Excav. mm"><Input inputMode="numeric" value={excavationDepthMm} onChange={(event) => setExcavationDepthMm(event.target.value)} /></Field><Field label="Base mm"><Input inputMode="numeric" value={baseDepthMm} onChange={(event) => setBaseDepthMm(event.target.value)} /></Field><Field label="Bedding mm"><Input inputMode="numeric" value={beddingDepthMm} onChange={(event) => setBeddingDepthMm(event.target.value)} /></Field></div>
            <Field label="Site / material notes"><Textarea value={siteNotes} onChange={(event) => setSiteNotes(event.target.value)} /></Field>
          </div>
          <label className="mt-4 flex items-start gap-3 rounded-xl bg-slate-50 p-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span><strong className="block">I confirm these job details</strong><span className="mt-1 block text-xs leading-5 text-slate-500">QuickQuote will still use the deterministic quantity and approved price-book pricing engine.</span></span></label>
          <Button className="mt-4 w-full" disabled={!confirmed} onClick={continueToQuote}>Continue to measurements</Button>
        </section> : null}
      </div>
    </main>
  );
}
