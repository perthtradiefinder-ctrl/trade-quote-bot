import { BookOpen, ChevronRight, ClipboardList, Palette, Settings } from "lucide-react";
import { Link } from "react-router-dom";
import { Page, PageHeader } from "../components/ui";

const items = [
  {
    to: "/quote-desk",
    label: "Quote Desk · Pilot",
    description: "Assisted paving intake under the active contractor account",
    icon: ClipboardList,
  },
  {
    to: "/price-book",
    label: "Price Book",
    description: "Approved materials, labour, machinery and other rates",
    icon: BookOpen,
  },
  {
    to: "/branding",
    label: "Branding",
    description: "Logo, colours and customer-facing brand settings",
    icon: Palette,
  },
  {
    to: "/settings",
    label: "Settings",
    description: "Business defaults, pricing rules and integrations",
    icon: Settings,
  },
];

export function MorePage() {
  return (
    <Page>
      <PageHeader title="More" description="Business tools and configuration." />
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {items.map(({ to, label, description, icon: Icon }, index) => (
          <Link
            key={to}
            to={to}
            className={`flex min-h-[78px] items-center gap-3 px-4 py-3 transition hover:bg-slate-50 ${index ? "border-t border-slate-100" : ""}`}
          >
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-800">
              <Icon size={21} strokeWidth={2.1} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-extrabold text-slate-950">{label}</span>
              <span className="mt-0.5 block text-xs leading-5 text-slate-500">{description}</span>
            </span>
            <ChevronRight size={19} className="shrink-0 text-slate-400" />
          </Link>
        ))}
      </div>
    </Page>
  );
}
