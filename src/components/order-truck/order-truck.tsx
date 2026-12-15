import { component$ } from "@builder.io/qwik";

/** Order success scene: a slip ticks off, drops into a box that is taped and
 *  stickered, then the Wills truck drives in over it and the check pops in.
 *  Pure SVG + CSS (styles in global.css, "Order success animation"). Shown in
 *  the checkout's success modal and on the payment-success page. */
export const OrderTruck = component$(() => {
  return (
    <div class="order-confirm__scene" aria-hidden="true">
      <svg class="oc-truck" viewBox="0 0 240 116">
        <line class="oc-road" x1="0" y1="109" x2="240" y2="109" />
        <g class="oc-slip-drop"><g class="oc-slip">
          <rect class="oc-paper" x="96" y="14" width="48" height="62" rx="3" />
          <path class="oc-paper-head" d="M99 14H141Q144 14 144 17V29H96V17Q96 14 99 14Z" />
          <image href="/favicon-192.png" x="99" y="16.5" width="10" height="10" />
          <rect class="oc-head-line" x="112" y="18.5" width="20" height="2.4" rx="1.2" />
          <rect class="oc-head-line oc-head-line--sub" x="112" y="23" width="13" height="2" rx="1" />
          <path class="oc-tick oc-tick--1" d="M103 40l3 3 5-6" /><rect class="oc-line" x="116" y="38.5" width="21" height="3" rx="1.5" />
          <path class="oc-tick oc-tick--2" d="M103 52l3 3 5-6" /><rect class="oc-line" x="116" y="50.5" width="17" height="3" rx="1.5" />
          <path class="oc-tick oc-tick--3" d="M103 64l3 3 5-6" /><rect class="oc-line" x="116" y="62.5" width="19" height="3" rx="1.5" />
        </g></g>
        <g class="oc-parcel"><g class="oc-parcel-in">
          <ellipse class="oc-shadow" cx="120" cy="108.5" rx="38" ry="2.6" />
          <rect class="oc-flap oc-flap--l" x="86" y="62.5" width="34" height="4" />
          <rect class="oc-flap oc-flap--r" x="120" y="62.5" width="34" height="4" />
          <rect class="oc-carton" x="86" y="66" width="68" height="42" rx="1.5" />
          <rect class="oc-carton-lip" x="86.5" y="66.5" width="67" height="4" />
          <line class="oc-carton-seam" x1="120" y1="62.5" x2="120" y2="70.5" />
          <rect class="oc-tape" x="115" y="62" width="10" height="20" />
          <g class="oc-sticker">
            <rect class="oc-label" x="128" y="79" width="22" height="21" rx="1.5" />
            <image href="/favicon-192.png" x="129" y="80" width="10.5" height="10.5" />
            <rect class="oc-label-line" x="140" y="82.5" width="8" height="1.6" rx="0.8" />
            <rect class="oc-label-line" x="140" y="86" width="6" height="1.6" rx="0.8" />
            <path class="oc-barcode" d="M130.5 92.5v5M132 92.5v5M134.5 92.5v5M136 92.5v5M138.5 92.5v5M141 92.5v5M142.5 92.5v5M145 92.5v5M147.5 92.5v5" />
          </g>
        </g></g>
        <g class="oc-van">
          <ellipse class="oc-shadow" cx="128" cy="109" rx="96" ry="3" />
          <g class="oc-puffs">
            <circle class="oc-puff oc-puff--1" cx="32" cy="90" r="4" />
            <circle class="oc-puff oc-puff--2" cx="32" cy="90" r="4" />
            <circle class="oc-puff oc-puff--3" cx="32" cy="90" r="4" />
          </g>
          <g class="oc-speed">
            <line x1="10" y1="48" x2="30" y2="48" />
            <line x1="0" y1="62" x2="30" y2="62" />
            <line x1="14" y1="76" x2="30" y2="76" />
          </g>
          <g class="oc-settle">
          <g class="oc-body">
            <rect class="oc-box" x="38" y="28" width="134" height="66" rx="9" />
            <rect class="oc-stripe" x="38" y="84" width="134" height="6" />
            <image href="/logo-black.png" x="53" y="44" width="104" height="22.5" preserveAspectRatio="xMidYMid meet" />
            <path class="oc-cab" d="M166 44H196Q203 44 206 50L216 70Q218 74 218 78V88Q218 94 212 94H166Z" />
            <path class="oc-window" d="M177 50H195Q199 50 201 54L208 69H177Z" />
            <rect class="oc-light" x="212" y="77" width="6" height="5" rx="1.5" />
            <rect class="oc-handle" x="180" y="74" width="9" height="2.5" rx="1.25" />
            <line class="oc-seam" x1="45" y1="34" x2="45" y2="82" />
            <path class="oc-arch" d="M56 94a16 16 0 0 1 32 0Z" />
            <path class="oc-arch" d="M174 94a16 16 0 0 1 32 0Z" />
          </g>
          <g class="oc-wheel"><circle class="oc-tire" cx="72" cy="96" r="13" /><circle class="oc-hub" cx="72" cy="96" r="5.5" /><path class="oc-spoke" d="M72 86.5v19M62.5 96h19" /></g>
          <g class="oc-wheel"><circle class="oc-tire" cx="190" cy="96" r="13" /><circle class="oc-hub" cx="190" cy="96" r="5.5" /><path class="oc-spoke" d="M190 86.5v19M180.5 96h19" /></g>
          </g>
        </g>
      </svg>
      <span class="oc-ring"></span>
      <svg class="order-confirm__check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.75" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
    </div>
  );
});
