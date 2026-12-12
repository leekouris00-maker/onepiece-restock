// Pirate King's frame: a band of light that moves round the gold (screen only; the shared picture is a still).
// Used over the poster canvas on the website (app/poster.jsx) and in the phone app's web view (src/PosterDom.jsx).
import React, { useEffect } from 'react';

export default function Shimmer() {
  useEffect(() => {
    if (typeof document === 'undefined' || document.getElementById('om-shimmer')) return;
    const st = document.createElement('style'); st.id = 'om-shimmer';
    st.textContent = '@keyframes omShimmer{0%{background-position:0% 50%}100%{background-position:200% 50%}}'
      + '@media (prefers-reduced-motion: reduce){.om-shimmer{animation:none!important}}';
    document.head.appendChild(st);
  }, []);
  const band = '3.15%';
  return React.createElement('div', { className: 'om-shimmer', 'aria-hidden': true, style: {
    position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: 'screen', opacity: 0.75, padding: band, boxSizing: 'border-box',
    background: 'linear-gradient(115deg, rgba(255,255,255,0) 30%, rgba(255,240,190,0.9) 45%, rgba(255,140,220,0.55) 50%, rgba(140,220,255,0.55) 55%, rgba(255,255,255,0) 70%)',
    backgroundSize: '200% 100%', animation: 'omShimmer 3.2s linear infinite',
    WebkitMask: 'linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0)', WebkitMaskComposite: 'xor',
    mask: 'linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0)' } });
}
