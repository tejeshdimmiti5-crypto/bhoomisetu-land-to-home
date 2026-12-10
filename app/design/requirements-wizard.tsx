"use client";

import { useState } from "react";
import { ArrowRight, House, Sparkles } from "lucide-react";
import {
  DEFAULT_COUNTS, MAX_REQUIREMENT_SPACES, MAX_SPECIAL_REQUEST_LENGTH, ROOM_TYPES,
  STYLE_OPTIONS, buildRequirementsRequest, normalizeStyle, totalSpaces,
  type HouseRequirementsRequest,
} from "../../lib/requirements";

type Props = {
  onGenerate: (request: HouseRequirementsRequest) => void;
  onCancel: () => void;
};

export default function HouseRequirementsWizard({ onGenerate, onCancel }: Props) {
  const [counts, setCounts] = useState<Record<string, number>>({ ...DEFAULT_COUNTS });
  const [style, setStyle] = useState<string>(STYLE_OPTIONS[0]);
  const [special, setSpecial] = useState("");
  const [error, setError] = useState("");
  const roomTotal = totalSpaces(counts);

  function submit() {
    const built = buildRequirementsRequest(counts, style, special);
    if (!built.ok) {
      setError(built.error);
      return;
    }
    setError("");
    onGenerate(built.request);
  }

  return (
    <section className="requirements-wizard" aria-labelledby="requirements-title">
      <div className="requirements-heading">
        <div className="requirements-icon"><House size={21}/></div>
        <div>
          <span className="design-kicker">PERSONALISE YOUR HOME</span>
          <h2 id="requirements-title">Start with your family&apos;s needs</h2>
          <p>Choose room types and quantities. We&apos;ll create room requirements and prepare layout options for the selected plot or entered rectangular dimensions.</p>
        </div>
      </div>
      <div className="requirements-grid">
        {ROOM_TYPES.map((item) => (
          <div className="requirements-field" key={item.key} role="group" aria-label={item.label}>
            <span className="requirements-field-title">{item.label}</span>
            <span className="requirements-field-hint">{item.hint}</span>
            <span className="requirements-stepper">
              <button type="button" aria-label={`Remove one ${item.label.toLowerCase()}`} disabled={counts[item.key] <= 0} onClick={() => setCounts(current => ({ ...current, [item.key]: Math.max(0, current[item.key] - 1) }))}>−</button>
              <strong aria-live="polite">{counts[item.key]}</strong>
              <button type="button" aria-label={`Add one ${item.label.toLowerCase()}`} disabled={counts[item.key] >= item.max || roomTotal >= MAX_REQUIREMENT_SPACES} onClick={() => setCounts(current => ({ ...current, [item.key]: Math.min(item.max, current[item.key] + 1) }))}>+</button>
            </span>
          </div>
        ))}
      </div>
      <div className="requirements-bottom-grid">
        <label className="design-label">Preferred style
          <select className="design-input" value={style} onChange={event => setStyle(normalizeStyle(event.target.value))}>
            {STYLE_OPTIONS.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        <label className="design-label">Special requirements (optional)
          <textarea className="design-input requirements-textarea" value={special} maxLength={MAX_SPECIAL_REQUEST_LENGTH} onChange={event => setSpecial(event.target.value)} placeholder="e.g. attached bathroom, east-facing entrance, elderly-friendly access…"/>
        </label>
      </div>
      <div className="requirements-footer">
        <div><strong>{roomTotal} spaces</strong><span>Default room sizes are starting estimates and can be edited later. Special requirements are recorded for review and do not change room positions.</span></div>
        <div className="requirements-actions">
          <button type="button" className="design-export" onClick={onCancel}>Cancel</button>
          <button type="button" className="design-save" disabled={roomTotal === 0 || roomTotal > MAX_REQUIREMENT_SPACES} onClick={submit}><Sparkles size={15}/> Generate layout options <ArrowRight size={15}/></button>
        </div>
      </div>
      {error && <p className="requirements-disclaimer" role="alert">{error}</p>}
      <p className="requirements-disclaimer">Concept planning only. This first version generates a single-floor room layout; multi-floor planning, exact setbacks, structural design, ventilation and local-code compliance require separate review. A saved plot is not modified.</p>
    </section>
  );
}
