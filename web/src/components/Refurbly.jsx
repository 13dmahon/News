// src/components/Refurbly.jsx
import { useState, useMemo } from "react";

// FIXED RATES - Split decoration labour from flooring materials
const RATES = {
  // Decoration LABOUR ONLY (flat rates - doesn't scale much with size)
  decoration: {
    light: { budget: 200, standard: 300, premium: 500 },      // Quick refresh
    standard: { budget: 400, standard: 600, premium: 1000 },  // Full repaint
    full: { budget: 600, standard: 900, premium: 1500 },      // Complete redec
  },
  
  // Flooring per SQM (materials + labour - scales with size)
  flooring: {
    light: { budget: 25, standard: 35, premium: 50 },         // Basic carpet/vinyl
    standard: { budget: 40, standard: 60, premium: 90 },      // Good quality throughout
    full: { budget: 70, standard: 95, premium: 130 },         // Premium materials
  },
  
  // Plastering per SQM (only for standard/full refurbs)
  plastering: {
    light: { budget: 0, standard: 0, premium: 0 },            // No plastering
    standard: { budget: 25, standard: 35, premium: 50 },      // Patch & skim
    full: { budget: 45, standard: 60, premium: 80 },          // Full replaster
  },
  
  // Kitchen costs (fixed by quality)
  kitchen: {
    budget: 5000,
    standard: 8000,
    premium: 15000,
  },
  
  // Bathroom costs (per bathroom)
  bathroom: {
    budget: 3000,
    standard: 4500,
    premium: 7500,
  },
  
  // Additional works (optional add-ons)
  extras: {
    rewire: { budget: 2500, standard: 3500, premium: 5000 },
    heating: { budget: 3000, standard: 4000, premium: 6000 },
    windows: { budget: 4000, standard: 6000, premium: 9000 },
  },
};

export default function Refurbly() {
  const [step, setStep] = useState(1);
  const [formData, setFormData] = useState({
    bedrooms: '2',
    bathrooms: '1',
    propertyType: 'house',
    totalSqm: '75',
    refurbType: 'full', // 'full' or 'custom'
    refurbLevel: 'standard', // 'light', 'standard', 'full'
    quality: 'standard', // 'budget', 'standard', 'premium'
    includeKitchen: true,
    includeBathroom: true,
    includeRewire: false,
    includeHeating: false,
    includeWindows: false,
  });

  const updateForm = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Calculate estimate
  const estimate = useMemo(() => {
    const totalSqm = parseFloat(formData.totalSqm) || 75;
    const bathrooms = parseInt(formData.bathrooms) || 1;
    const { refurbLevel, quality, includeKitchen, includeBathroom, includeRewire, includeHeating, includeWindows } = formData;
    
    let breakdown = {};
    
    // FIXED: Split decoration, flooring, and plastering
    const decorationCost = RATES.decoration[refurbLevel][quality];
    const flooringCost = totalSqm * RATES.flooring[refurbLevel][quality];
    const plasteringCost = totalSqm * RATES.plastering[refurbLevel][quality];
    
    breakdown.decoration = decorationCost;
    breakdown.flooring = flooringCost;
    if (plasteringCost > 0) {
      breakdown.plastering = plasteringCost;
    }
    
    // Kitchen
    if (includeKitchen) {
      breakdown.kitchen = RATES.kitchen[quality];
    }
    
    // Bathrooms
    if (includeBathroom) {
      breakdown.bathrooms = RATES.bathroom[quality] * bathrooms;
    }
    
    // Extras
    if (includeRewire) breakdown.rewire = RATES.extras.rewire[quality];
    if (includeHeating) breakdown.heating = RATES.extras.heating[quality];
    if (includeWindows) breakdown.windows = RATES.extras.windows[quality];
    
    // Subtotal
    const subtotal = Object.values(breakdown).reduce((sum, val) => sum + val, 0);
    
    // Contingency (15%)
    const contingency = Math.round(subtotal * 0.15);
    
    return {
      breakdown,
      subtotal,
      contingency,
      total: subtotal + contingency,
    };
  }, [formData]);

  const handleNext = () => setStep((s) => Math.min(s + 1, 4));
  const handleBack = () => setStep((s) => Math.max(s - 1, 1));

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-50 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-blue-700 flex items-center justify-center shadow-lg shadow-blue-500/30">
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
              </svg>
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">Refurbly</h1>
              <p className="text-xs text-slate-600">Instant refurbishment estimates</p>
            </div>
          </div>
          <div className="text-sm text-slate-600">
            Powered by real trade rates
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Progress indicator */}
        <div className="mb-8">
          <div className="flex items-center justify-between mb-2">
            {[1, 2, 3, 4].map((s) => (
              <div key={s} className="flex items-center flex-1">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold transition-all ${
                    s <= step
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/30'
                      : 'bg-slate-200 text-slate-400'
                  }`}
                >
                  {s}
                </div>
                {s < 4 && (
                  <div
                    className={`h-1 flex-1 mx-2 rounded transition-all ${
                      s < step ? 'bg-blue-600' : 'bg-slate-200'
                    }`}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="flex justify-between text-xs sm:text-sm text-slate-600 mt-2">
            <span>Property</span>
            <span>Refurb Type</span>
            <span>Quality</span>
            <span>Estimate</span>
          </div>
        </div>

        {/* Step content */}
        <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8">
          {step === 1 && (
            <form onSubmit={(e) => e.preventDefault()}>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">Property Details</h2>
              <p className="text-slate-600 mb-6">Tell us about the property you're refurbishing</p>

              <div className="space-y-6">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">Property Type</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {['flat', 'house', 'maisonette'].map((type) => (
                      <button
                        key={type}
                        type="button"
                        onClick={() => updateForm('propertyType', type)}
                        className={`p-4 rounded-xl border-2 font-medium transition-all capitalize ${
                          formData.propertyType === type
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 hover:border-slate-300 text-slate-700'
                        }`}
                      >
                        {type}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Bedrooms</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      min="1"
                      max="10"
                      value={formData.bedrooms}
                      onChange={(e) => updateForm('bedrooms', e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-600 focus:ring-4 focus:ring-blue-100 outline-none transition-all"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-slate-700 mb-2">Bathrooms</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      min="1"
                      max="6"
                      value={formData.bathrooms}
                      onChange={(e) => updateForm('bathrooms', e.target.value)}
                      className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-600 focus:ring-4 focus:ring-blue-100 outline-none transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">
                    Total Floor Area (sqm)
                    <span className="ml-2 text-xs font-normal text-slate-500">Optional - helps with accuracy</span>
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    min="20"
                    max="500"
                    value={formData.totalSqm}
                    onChange={(e) => updateForm('totalSqm', e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border-2 border-slate-200 focus:border-blue-600 focus:ring-4 focus:ring-blue-100 outline-none transition-all"
                    placeholder="e.g., 75"
                  />
                </div>
              </div>
            </form>
          )}

          {step === 2 && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">Refurbishment Scope</h2>
              <p className="text-slate-600 mb-6">What work needs doing?</p>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-3">Refurb Level</label>
                  <div className="space-y-3">
                    {[
                      { value: 'light', label: 'Light Refresh', desc: 'Paint, carpets, cosmetic updates' },
                      { value: 'standard', label: 'Standard Refurb', desc: 'Full decoration, flooring, kitchen & bathroom refresh' },
                      { value: 'full', label: 'Full Refurbishment', desc: 'Complete overhaul - everything renewed' },
                    ].map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => updateForm('refurbLevel', option.value)}
                        className={`w-full p-4 rounded-xl border-2 text-left transition-all ${
                          formData.refurbLevel === option.value
                            ? 'border-blue-600 bg-blue-50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="font-semibold text-slate-900">{option.label}</div>
                        <div className="text-sm text-slate-600 mt-1">{option.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-4 border-t border-slate-200">
                  <label className="block text-sm font-semibold text-slate-700 mb-3">Additional Works</label>
                  <div className="space-y-2">
                    {[
                      { field: 'includeKitchen', label: 'Include kitchen refurb' },
                      { field: 'includeBathroom', label: `Include bathroom refurb (${parseInt(formData.bathrooms) || 1} bathroom${(parseInt(formData.bathrooms) || 1) > 1 ? 's' : ''})` },
                      { field: 'includeRewire', label: 'Full electrical rewire' },
                      { field: 'includeHeating', label: 'New heating system/boiler' },
                      { field: 'includeWindows', label: 'Replace windows' },
                    ].map((checkbox) => (
                      <label key={checkbox.field} className="flex items-center gap-3 p-3 rounded-lg hover:bg-slate-50 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData[checkbox.field]}
                          onChange={(e) => updateForm(checkbox.field, e.target.checked)}
                          className="w-5 h-5 rounded border-slate-300 text-blue-600 focus:ring-4 focus:ring-blue-100"
                        />
                        <span className="text-slate-700">{checkbox.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">Quality Level</h2>
              <p className="text-slate-600 mb-6">What standard of finish are you aiming for?</p>

              <div className="space-y-3">
                {[
                  {
                    value: 'budget',
                    label: 'Budget',
                    desc: 'Basic, functional finish - perfect for rental properties',
                    icon: '💰',
                  },
                  {
                    value: 'standard',
                    label: 'Standard',
                    desc: 'Good quality, mid-range finishes - ideal for owner-occupied homes',
                    icon: '🏡',
                  },
                  {
                    value: 'premium',
                    label: 'Premium',
                    desc: 'High-end finishes and fittings - luxury specification',
                    icon: '⭐',
                  },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => updateForm('quality', option.value)}
                    className={`w-full p-5 rounded-xl border-2 text-left transition-all ${
                      formData.quality === option.value
                        ? 'border-blue-600 bg-blue-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <span className="text-3xl">{option.icon}</span>
                      <div>
                        <div className="font-semibold text-slate-900 text-lg">{option.label}</div>
                        <div className="text-sm text-slate-600 mt-1">{option.desc}</div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {step === 4 && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900 mb-2">Your Estimate</h2>
              <p className="text-slate-600 mb-6">
                Based on your {parseInt(formData.bedrooms) || 2} bed {formData.propertyType} with {formData.quality} quality finish
              </p>

              {/* Breakdown */}
              <div className="space-y-3 mb-6">
                {estimate.breakdown.decoration && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">
                      Decoration Labour
                      <span className="text-xs text-slate-500 ml-2">(painting throughout)</span>
                    </span>
                    <span className="font-semibold text-slate-900">£{estimate.breakdown.decoration.toLocaleString()}</span>
                  </div>
                )}
                {estimate.breakdown.flooring && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">
                      Flooring ({parseFloat(formData.totalSqm) || 75}sqm)
                      <span className="text-xs text-slate-500 ml-2">(materials + labour)</span>
                    </span>
                    <span className="font-semibold text-slate-900">£{Math.round(estimate.breakdown.flooring).toLocaleString()}</span>
                  </div>
                )}
                {estimate.breakdown.plastering && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">
                      Plastering ({parseFloat(formData.totalSqm) || 75}sqm)
                      <span className="text-xs text-slate-500 ml-2">(walls & ceilings)</span>
                    </span>
                    <span className="font-semibold text-slate-900">£{Math.round(estimate.breakdown.plastering).toLocaleString()}</span>
                  </div>
                )}
                {estimate.breakdown.kitchen && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">Kitchen Refurbishment</span>
                    <span className="font-semibold text-slate-900">£{estimate.breakdown.kitchen.toLocaleString()}</span>
                  </div>
                )}
                {estimate.breakdown.bathrooms && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">Bathroom Refurbishment ({parseInt(formData.bathrooms) || 1})</span>
                    <span className="font-semibold text-slate-900">£{estimate.breakdown.bathrooms.toLocaleString()}</span>
                  </div>
                )}
                {estimate.breakdown.rewire && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">Full Electrical Rewire</span>
                    <span className="font-semibold text-slate-900">£{estimate.breakdown.rewire.toLocaleString()}</span>
                  </div>
                )}
                {estimate.breakdown.heating && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">New Heating System</span>
                    <span className="font-semibold text-slate-900">£{estimate.breakdown.heating.toLocaleString()}</span>
                  </div>
                )}
                {estimate.breakdown.windows && (
                  <div className="flex justify-between items-center py-3 border-b border-slate-200">
                    <span className="text-slate-700">Window Replacement</span>
                    <span className="font-semibold text-slate-900">£{estimate.breakdown.windows.toLocaleString()}</span>
                  </div>
                )}

                <div className="flex justify-between items-center py-3 border-b border-slate-300">
                  <span className="text-slate-700 font-medium">Subtotal</span>
                  <span className="font-semibold text-slate-900">£{estimate.subtotal.toLocaleString()}</span>
                </div>

                <div className="flex justify-between items-center py-3 border-b border-slate-300">
                  <span className="text-slate-700 font-medium">Contingency (15%)</span>
                  <span className="font-semibold text-slate-900">£{estimate.contingency.toLocaleString()}</span>
                </div>
              </div>

              {/* Total */}
              <div className="bg-gradient-to-br from-blue-600 to-blue-700 rounded-xl p-6 text-white shadow-lg shadow-blue-500/30">
                <div className="text-sm opacity-90 mb-1">Total Estimated Cost</div>
                <div className="text-4xl font-bold">£{estimate.total.toLocaleString()}</div>
                <div className="text-sm opacity-75 mt-2">Including 15% contingency</div>
              </div>

              {/* Disclaimer */}
              <div className="mt-6 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-600 leading-relaxed">
                  <strong>Important:</strong> This is a rough estimate based on average UK trade rates and typical refurbishment costs. 
                  Actual costs may vary based on your location, specific finishes chosen, property condition, and contractor availability. 
                  We recommend obtaining formal quotes from qualified tradespeople before committing to any work.
                </p>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-3 mt-6">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="flex-1 px-6 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-all"
                >
                  Print Estimate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setFormData({
                      bedrooms: '2',
                      bathrooms: '1',
                      propertyType: 'house',
                      totalSqm: '75',
                      refurbType: 'full',
                      refurbLevel: 'standard',
                      quality: 'standard',
                      includeKitchen: true,
                      includeBathroom: true,
                      includeRewire: false,
                      includeHeating: false,
                      includeWindows: false,
                    });
                  }}
                  className="flex-1 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-all shadow-lg shadow-blue-500/30"
                >
                  New Estimate
                </button>
              </div>
            </div>
          )}

          {/* Navigation */}
          {step < 4 && (
            <div className="flex flex-col sm:flex-row gap-3 mt-8 pt-6 border-t border-slate-200">
              {step > 1 && (
                <button
                  type="button"
                  onClick={handleBack}
                  className="px-6 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-all"
                >
                  Back
                </button>
              )}
              <button
                type="button"
                onClick={handleNext}
                className="flex-1 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-all shadow-lg shadow-blue-500/30"
              >
                {step === 3 ? 'Get Estimate' : 'Next'}
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="mt-12 text-center">
          <p className="text-slate-500 text-sm">
            Refurbly • Powered by real trade rates • For estate agents and property professionals
          </p>
        </div>
      </main>
    </div>
  );
}