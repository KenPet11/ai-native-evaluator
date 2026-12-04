"use client";

import { LIMITS, type VentureProfile } from "@/lib/assessment-data";
import ChoiceGroup from "./ChoiceGroup";

interface VentureStepProps {
  data: VentureProfile;
  onChange: (data: VentureProfile) => void;
}

const inputClass =
  "w-full px-4 py-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 text-[15px] placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent focus:bg-white transition-colors";

export default function VentureStep({ data, onChange }: VentureStepProps) {
  const set = <K extends keyof VentureProfile>(key: K, value: VentureProfile[K]) => onChange({ ...data, [key]: value });

  return (
    <div className="space-y-6">
      <div>
        <label htmlFor="venture-name" className="block text-sm font-semibold text-slate-800 mb-2">
          Venture name <span className="text-red-500">*</span>
        </label>
        <input
          id="venture-name"
          type="text"
          value={data.name}
          maxLength={LIMITS.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="e.g. Claimwise"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="venture-one-line" className="block text-sm font-semibold text-slate-800 mb-2">
          What it does, in one sentence
        </label>
        <input
          id="venture-one-line"
          type="text"
          value={data.oneLine}
          maxLength={LIMITS.line}
          onChange={(e) => set("oneLine", e.target.value)}
          placeholder="e.g. Agents that file and chase insurance claims for small clinics"
          className={inputClass}
        />
      </div>

      <div>
        <label htmlFor="venture-serves" className="block text-sm font-semibold text-slate-800 mb-2">
          Who it serves
        </label>
        <input
          id="venture-serves"
          type="text"
          value={data.serves}
          maxLength={LIMITS.line}
          onChange={(e) => set("serves", e.target.value)}
          placeholder="e.g. Independent physical therapy clinics in the U.S."
          className={inputClass}
        />
      </div>

      <ChoiceGroup
        label="How far along is it?"
        showLabel
        value={data.stage}
        onChange={(v) => set("stage", v)}
        choices={[
          { value: "idea", label: "Idea" },
          { value: "building", label: "Building" },
          { value: "selling", label: "Selling" },
        ]}
      />

      <ChoiceGroup
        label="How many people work on it?"
        showLabel
        value={data.teamSize}
        onChange={(v) => set("teamSize", v)}
        choices={[
          { value: "1", label: "Just me" },
          { value: "2-5", label: "2 to 5" },
          { value: "6-20", label: "6 to 20" },
          { value: "21+", label: "More than 20" },
        ]}
      />

      <ChoiceGroup
        label="Was it built with agents from the start?"
        showLabel
        value={data.builtWithAgents}
        onChange={(v) => set("builtWithAgents", v)}
        choices={[
          { value: "yes", label: "Yes" },
          { value: "no", label: "No, it began as a business run by people" },
        ]}
      />

      <div>
        <label htmlFor="venture-competitors" className="block text-sm font-semibold text-slate-800 mb-2">
          Competitors you would name <span className="font-normal text-slate-500">(optional)</span>
        </label>
        <input
          id="venture-competitors"
          type="text"
          value={data.competitors}
          maxLength={LIMITS.competitors}
          onChange={(e) => set("competitors", e.target.value)}
          placeholder="e.g. Waystar, a clinic's own billing staff"
          className={inputClass}
        />
        <p className="mt-1.5 text-xs text-slate-500">The evaluator searches the web for these and your market.</p>
      </div>
    </div>
  );
}
