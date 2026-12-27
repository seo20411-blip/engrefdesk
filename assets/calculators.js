/* EngRefDesk Engineering Calculation Engine & Live SVG Renderers */
(function () {
  "use strict";

  const G = 9.80665;

  function fmt(num, digits) {
    if (!Number.isFinite(num)) return "N/A";
    const d = digits !== undefined ? digits : Math.abs(num) >= 100 ? 1 : Math.abs(num) >= 10 ? 2 : 3;
    return Number(num).toLocaleString("en-US", {
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    });
  }

  function clamp(val, min, max) {
    return Math.min(Math.max(val, min), max);
  }

  /* 1. Darcy-Weisbach Pipe Pressure Drop */
  function calcPipePressureDrop(inputs) {
    const isUS = inputs.unit === "us";
    const flowM3s = isUS ? inputs.flow * 0.0000630902 : inputs.flow / 3600;
    const diaM = isUS ? inputs.diameter * 0.0254 : inputs.diameter / 1000;
    const lenM = isUS ? inputs.length * 0.3048 : inputs.length;
    const rho = isUS ? inputs.density * 16.01846 : inputs.density;
    const mu = inputs.viscosity * 0.001; // cP -> Pa*s
    const epsM = inputs.roughness / 1000; // mm -> m

    const area = (Math.PI * diaM * diaM) / 4;
    const velocity = flowM3s / area;
    const reynolds = (rho * velocity * diaM) / mu;

    let frictionFactor;
    let regime;
    if (reynolds < 2300) {
      frictionFactor = 64 / Math.max(reynolds, 1);
      regime = "Laminar flow (Re < 2,300)";
    } else {
      const term = epsM / (3.7 * diaM) + 5.74 / Math.pow(reynolds, 0.9);
      frictionFactor = 0.25 / Math.pow(Math.log10(term), 2);
      regime = reynolds < 4000 ? "Transitional flow (2,300 to 4,000)" : "Turbulent flow (Re >= 4,000)";
    }

    const dpPa = frictionFactor * (lenM / diaM) * 0.5 * rho * velocity * velocity;
    const dpBar = dpPa / 1e5;
    const dpPsi = dpPa / 6894.757;
    const headLossM = dpPa / (rho * G);
    const headLossFt = headLossM * 3.28084;
    const velFps = velocity * 3.28084;

    let statusText = regime + ". Fluid velocity is within typical liquid piping design limits.";
    let statusClass = "";
    if (velocity > 3.0) {
      statusText = regime + ". High velocity detected (> 3.0 m/s): check erosion and noise limits.";
      statusClass = "is-warn";
    } else if (velocity < 0.5) {
      statusText = regime + ". Low velocity (< 0.5 m/s): watch for suspended solid settling.";
      statusClass = "is-warn";
    }

    const velRatio = clamp(velocity / 4.0, 0.08, 1.0);
    const arrowLen = Math.round(50 + velRatio * 140);
    const dpBarWidth = Math.round(clamp(dpBar / 2.5, 0.05, 1.0) * 200);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Pipe flow velocity and pressure drop profile">
        <rect x="20" y="30" width="420" height="62" rx="4" fill="#edf2f7" stroke="#0f1d2e" stroke-width="2"/>
        <line x1="20" y1="61" x2="440" y2="61" stroke="#b6c6d8" stroke-dasharray="5 4" stroke-width="1"/>
        <rect x="22" y="32" width="${dpBarWidth}" height="58" fill="#dce8f8" opacity="0.85"/>
        <line x1="48" y1="61" x2="${48 + arrowLen}" y2="61" stroke="#164e9f" stroke-width="3.5"/>
        <polygon points="${48 + arrowLen},53 ${62 + arrowLen},61 ${48 + arrowLen},69" fill="#164e9f"/>
        <text x="24" y="20" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Inlet P1</text>
        <text x="440" y="20" text-anchor="end" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Outlet P2 (-${isUS ? fmt(dpPsi, 2) + " psi" : fmt(dpBar, 3) + " bar"})</text>
        <text x="24" y="116" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">v = ${isUS ? fmt(velFps, 2) + " ft/s" : fmt(velocity, 2) + " m/s"} | Re = ${fmt(reynolds, 0)} | f = ${fmt(frictionFactor, 4)}</text>
        <text x="24" y="138" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Head loss = ${isUS ? fmt(headLossFt, 2) + " ft" : fmt(headLossM, 2) + " m"} | Roughness e/D = ${fmt(epsM / diaM, 5)}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        {
          label: "Pressure drop",
          value: isUS ? fmt(dpPsi, 2) + " psi" : fmt(dpBar, 3) + " bar",
          sub: isUS ? fmt(dpBar, 3) + " bar (" + fmt(dpPa / 1000, 1) + " kPa)" : fmt(dpPa / 1000, 1) + " kPa (" + fmt(dpPsi, 2) + " psi)",
        },
        {
          label: "Mean fluid velocity",
          value: isUS ? fmt(velFps, 2) + " ft/s" : fmt(velocity, 2) + " m/s",
          sub: isUS ? fmt(velocity, 2) + " m/s" : fmt(velFps, 2) + " ft/s",
        },
        {
          label: "Reynolds number",
          value: fmt(reynolds, 0),
          sub: "Darcy f = " + fmt(frictionFactor, 4),
        },
        {
          label: "Friction head loss",
          value: isUS ? fmt(headLossFt, 2) + " ft" : fmt(headLossM, 2) + " m",
          sub: "Per " + (isUS ? fmt(inputs.length, 0) + " ft" : fmt(inputs.length, 0) + " m") + " pipe run",
        },
      ],
      svg,
      caption: "Darcy-Weisbach friction loss computed with the Swamee-Jain explicit Colebrook approximation.",
    };
  }

  /* 2. Centrifugal Pump Power & Efficiency */
  function calcPumpPower(inputs) {
    const isUS = inputs.unit === "us";
    const flowM3h = isUS ? inputs.flow * 0.2271247 : inputs.flow;
    const flowM3s = flowM3h / 3600;
    const headM = isUS ? inputs.head * 0.3048 : inputs.head;
    const sg = inputs.sg;
    const rho = sg * 1000;
    const pumpEff = clamp(inputs.pumpEff, 5, 98) / 100;
    const motorEff = clamp(inputs.motorEff, 10, 99) / 100;

    const hydKw = (rho * G * flowM3s * headM) / 1000;
    const shaftKw = hydKw / pumpEff;
    const elecKw = shaftKw / motorEff;
    const shaftHp = shaftKw * 1.341022;
    const elecHp = elecKw * 1.341022;
    const diffBar = (rho * G * headM) / 1e5;
    const diffPsi = diffBar * 14.50377;
    const wireToWater = pumpEff * motorEff * 100;
    const annualKwh = elecKw * inputs.hours;

    let statusText = "Overall wire-to-water efficiency is " + fmt(wireToWater, 1) + "%.";
    let statusClass = "";
    if (wireToWater < 50) {
      statusText = "Low wire-to-water efficiency (" + fmt(wireToWater, 1) + "%). Review impeller sizing or VFD speed control.";
      statusClass = "is-warn";
    }

    const maxBar = Math.max(elecKw, 0.01);
    const wHyd = Math.round((hydKw / maxBar) * 240);
    const wShaft = Math.round((shaftKw / maxBar) * 240);
    const wElec = 240;

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Pump power cascade from hydraulic to electrical input">
        <text x="16" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Hydraulic</text>
        <rect x="115" y="14" width="${Math.max(wHyd, 6)}" height="22" rx="3" fill="#126b46"/>
        <text x="${123 + Math.max(wHyd, 6)}" y="29" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(hydKw, 2)} kW</text>

        <text x="16" y="68" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Shaft (BHP)</text>
        <rect x="115" y="54" width="${Math.max(wShaft, 6)}" height="22" rx="3" fill="#164e9f"/>
        <text x="${123 + Math.max(wShaft, 6)}" y="69" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(shaftKw, 2)} kW</text>

        <text x="16" y="108" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Motor Input</text>
        <rect x="115" y="94" width="240" height="22" rx="3" fill="#425466"/>
        <text x="363" y="109" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(elecKw, 2)} kW</text>

        <text x="16" y="142" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Losses: Pump ${fmt(shaftKw - hydKw, 2)} kW | Motor ${fmt(elecKw - shaftKw, 2)} kW | Overall ${fmt(wireToWater, 1)}%</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        {
          label: "Hydraulic power",
          value: isUS ? fmt(hydKw * 1.341022, 2) + " HP" : fmt(hydKw, 2) + " kW",
          sub: isUS ? fmt(hydKw, 2) + " kW" : fmt(hydKw * 1.341022, 2) + " HP",
        },
        {
          label: "Brake shaft power",
          value: isUS ? fmt(shaftHp, 2) + " BHP" : fmt(shaftKw, 2) + " kW",
          sub: "Recommended motor >= " + fmt(shaftKw * 1.15, 1) + " kW",
        },
        {
          label: "Electrical input power",
          value: fmt(elecKw, 2) + " kW",
          sub: fmt(elecHp, 2) + " HP (" + fmt(annualKwh, 0) + " kWh/yr)",
        },
        {
          label: "Differential pressure",
          value: isUS ? fmt(diffPsi, 1) + " psi" : fmt(diffBar, 2) + " bar",
          sub: isUS ? fmt(diffBar, 2) + " bar" : fmt(diffPsi, 1) + " psi",
        },
      ],
      svg,
      caption: "Power loss breakdown from fluid hydraulic work through pump mechanical efficiency and motor electrical efficiency.",
    };
  }

  /* 3. Heat Exchanger LMTD & Duty */
  function calcHeatExchangerLmtd(inputs) {
    const isUS = inputs.unit === "us";
    const thIn = isUS ? (inputs.thIn - 32) * (5 / 9) : inputs.thIn;
    const thOut = isUS ? (inputs.thOut - 32) * (5 / 9) : inputs.thOut;
    const tcIn = isUS ? (inputs.tcIn - 32) * (5 / 9) : inputs.tcIn;
    const tcOut = isUS ? (inputs.tcOut - 32) * (5 / 9) : inputs.tcOut;
    const flowMode = inputs.flowMode;
    const uVal = isUS ? inputs.uVal * 5.678263 : inputs.uVal; // BTU/(hr*ft2*F) -> W/(m2*K)
    const areaM2 = isUS ? inputs.area * 0.092903 : inputs.area;
    const ftFactor = clamp(inputs.ftFactor, 0.5, 1.0);

    let dt1, dt2;
    if (flowMode === "parallel") {
      dt1 = thIn - tcIn;
      dt2 = thOut - tcOut;
    } else {
      dt1 = thIn - tcOut;
      dt2 = thOut - tcIn;
    }

    if (dt1 <= 0 || dt2 <= 0) {
      return {
        statusText: "Temperature cross detected: terminal temperature differences must be positive (T_hot > T_cold at both ends).",
        statusClass: "is-danger",
        metrics: [
          { label: "Terminal dT1", value: fmt(dt1, 2) + " C", sub: "Must be > 0" },
          { label: "Terminal dT2", value: fmt(dt2, 2) + " C", sub: "Must be > 0" },
          { label: "LMTD", value: "Invalid", sub: "Check inlet/outlet values" },
          { label: "Heat duty Q", value: "Invalid", sub: "Adjust temperatures" },
        ],
        svg: `<svg viewBox="0 0 460 120"><text x="20" y="62" font-size="13" fill="#a62626" font-family="IBM Plex Sans, sans-serif">Invalid temperature profile: hot stream cannot drop below cold stream temperature.</text></svg>`,
        caption: "Thermodynamic crossover prevents a real positive log-mean temperature difference.",
      };
    }

    const lmtdC = Math.abs(dt1 - dt2) < 1e-6 ? dt1 : (dt1 - dt2) / Math.log(dt1 / dt2);
    const effLmtdC = lmtdC * ftFactor;
    const lmtdF = lmtdC * 1.8;
    const dutyKw = (uVal * areaM2 * effLmtdC) / 1000;
    const dutyMmbtu = dutyKw * 0.00341214;

    const maxT = Math.max(thIn, thOut, tcIn, tcOut) + 10;
    const minT = Math.min(thIn, thOut, tcIn, tcOut) - 10;
    const mapY = (t) => Math.round(125 - ((t - minT) / Math.max(maxT - minT, 1)) * 95);
    const yH1 = mapY(thIn);
    const yH2 = mapY(thOut);
    const yC1 = flowMode === "parallel" ? mapY(tcIn) : mapY(tcOut);
    const yC2 = flowMode === "parallel" ? mapY(tcOut) : mapY(tcIn);

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Heat exchanger temperature profile">
        <line x1="48" y1="20" x2="48" y2="132" stroke="#b6c6d8" stroke-width="1.5"/>
        <line x1="48" y1="132" x2="420" y2="132" stroke="#b6c6d8" stroke-width="1.5"/>
        <line x1="65" y1="${yH1}" x2="400" y2="${yH2}" stroke="#a62626" stroke-width="3"/>
        <line x1="65" y1="${yC1}" x2="400" y2="${yC2}" stroke="#164e9f" stroke-width="3"/>
        <circle cx="65" cy="${yH1}" r="4" fill="#a62626"/>
        <circle cx="400" cy="${yH2}" r="4" fill="#a62626"/>
        <circle cx="65" cy="${yC1}" r="4" fill="#164e9f"/>
        <circle cx="400" cy="${yC2}" r="4" fill="#164e9f"/>
        <text x="68" y="${Math.max(yH1 - 7, 15)}" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">Th,in ${fmt(inputs.thIn, 1)}</text>
        <text x="330" y="${Math.max(yH2 - 7, 15)}" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">Th,out ${fmt(inputs.thOut, 1)}</text>
        <text x="68" y="${Math.min(yC1 + 15, 128)}" font-size="11" fill="#164e9f" font-family="IBM Plex Mono, monospace">${flowMode === "parallel" ? "Tc,in " + fmt(inputs.tcIn, 1) : "Tc,out " + fmt(inputs.tcOut, 1)}</text>
        <text x="330" y="${Math.min(yC2 + 15, 128)}" font-size="11" fill="#164e9f" font-family="IBM Plex Mono, monospace">${flowMode === "parallel" ? "Tc,out " + fmt(inputs.tcOut, 1) : "Tc,in " + fmt(inputs.tcIn, 1)}</text>
        <text x="50" y="149" font-size="11" fill="#425466" font-family="IBM Plex Mono, monospace">Mode: ${flowMode === "parallel" ? "Parallel-flow" : "Counter-flow"} | Ft = ${fmt(ftFactor, 2)} | Effective LMTD = ${isUS ? fmt(effLmtdC * 1.8, 2) + " F" : fmt(effLmtdC, 2) + " C"}</text>
      </svg>`;

    return {
      statusText:
        ftFactor < 0.75
          ? "Correction factor Ft is below 0.75. Multi-shell passes or pure counter-flow arrangement is normally required."
          : "Valid " + (flowMode === "parallel" ? "parallel-flow" : "counter-flow") + " thermal profile with positive terminal approach.",
      statusClass: ftFactor < 0.75 ? "is-warn" : "",
      metrics: [
        {
          label: "Uncorrected LMTD",
          value: isUS ? fmt(lmtdF, 2) + " F" : fmt(lmtdC, 2) + " C",
          sub: isUS ? fmt(lmtdC, 2) + " C" : fmt(lmtdF, 2) + " F",
        },
        {
          label: "Effective LMTD (Ft x LMTD)",
          value: isUS ? fmt(effLmtdC * 1.8, 2) + " F" : fmt(effLmtdC, 2) + " C",
          sub: "Ft = " + fmt(ftFactor, 2),
        },
        {
          label: "Heat transfer duty Q",
          value: isUS ? fmt(dutyMmbtu, 3) + " MMBtu/h" : fmt(dutyKw, 1) + " kW",
          sub: isUS ? fmt(dutyKw, 1) + " kW" : fmt(dutyMmbtu, 3) + " MMBtu/h",
        },
        {
          label: "Terminal differences",
          value: fmt(isUS ? dt1 * 1.8 : dt1, 1) + " / " + fmt(isUS ? dt2 * 1.8 : dt2, 1) + (isUS ? " F" : " C"),
          sub: "Hot end dT1 / Cold end dT2",
        },
      ],
      svg,
      caption: "Hot fluid (red) and cold fluid (blue) terminal temperature progression across exchanger length.",
    };
  }

  /* 4. Three-Phase AC Motor Power, Current & Power Factor */
  function calcThreePhaseMotor(inputs) {
    const mode = inputs.calcMode;
    const voltage = inputs.voltage;
    const pf = clamp(inputs.pf, 0.3, 1.0);
    const eff = clamp(inputs.eff, 40, 99) / 100;
    const sqrt3 = Math.sqrt(3);

    let elecKw, shaftKw, currentA;
    if (mode === "from_amps") {
      currentA = inputs.current;
      elecKw = (sqrt3 * voltage * currentA * pf) / 1000;
      shaftKw = elecKw * eff;
    } else {
      shaftKw = inputs.powerUnit === "hp" ? inputs.shaftPower * 0.74569987 : inputs.shaftPower;
      elecKw = shaftKw / eff;
      currentA = (elecKw * 1000) / (sqrt3 * voltage * pf);
    }

    const kva = elecKw / pf;
    const kvar = Math.sqrt(Math.max(kva * kva - elecKw * elecKw, 0));
    const shaftHp = shaftKw / 0.74569987;

    let statusText = "Balanced 3-phase steady-state load computed at " + fmt(voltage, 0) + " V line-to-line.";
    let statusClass = "";
    if (pf < 0.8) {
      statusText = "Power factor is below 0.80 (" + fmt(pf, 2) + "). Utility reactive power penalties or capacitor bank sizing may apply.";
      statusClass = "is-warn";
    }

    const baseLen = Math.round(clamp(pf, 0.35, 0.98) * 180);
    const heightLen = Math.round(clamp(Math.sqrt(1 - pf * pf), 0.12, 0.9) * 105);
    const x0 = 60;
    const y0 = 122;
    const x1 = x0 + baseLen;
    const y1 = y0 - heightLen;

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Three-phase AC power triangle">
        <polygon points="${x0},${y0} ${x1},${y0} ${x1},${y1}" fill="#eef4fc" stroke="#164e9f" stroke-width="2.5"/>
        <text x="${Math.round((x0 + x1) / 2 - 36)}" y="${y0 + 18}" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">Real P = ${fmt(elecKw, 2)} kW</text>
        <text x="${x1 + 10}" y="${Math.round((y0 + y1) / 2 + 4)}" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Reactive Q = ${fmt(kvar, 2)} kVAR</text>
        <text x="${Math.round((x0 + x1) / 2 - 42)}" y="${Math.max(y1 - 8, 18)}" font-size="12" fill="#164e9f" font-family="IBM Plex Mono, monospace">Apparent S = ${fmt(kva, 2)} kVA</text>
        <text x="275" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Phase angle: ${fmt((Math.acos(pf) * 180) / Math.PI, 1)} deg</text>
        <text x="275" y="54" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Line Current: ${fmt(currentA, 1)} A</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Line current (FLA)", value: fmt(currentA, 1) + " A", sub: "At " + fmt(voltage, 0) + " V, 3-phase" },
        { label: "Electrical input power", value: fmt(elecKw, 2) + " kW", sub: "Apparent " + fmt(kva, 2) + " kVA" },
        { label: "Mechanical shaft output", value: fmt(shaftKw, 2) + " kW", sub: fmt(shaftHp, 2) + " HP (eff " + fmt(eff * 100, 1) + "%)" },
        { label: "Reactive power (kVAR)", value: fmt(kvar, 2) + " kVAR", sub: "cos(phi) = " + fmt(pf, 2) },
      ],
      svg,
      caption: "AC power triangle showing real power (kW), reactive power (kVAR), and apparent power (kVA).",
    };
  }

  /* 5. Saturated Steam Properties (Pressure -> Temperature & Enthalpy, 0.1 to 100 bar abs) */
  function steamTempFromBarAbs(pBar) {
    // High-accuracy piecewise fit against IAPWS-97 saturated water/steam tables (0.1 to 100 bar abs)
    const pts = [
      [0.1, 45.81, 191.8, 2583.9],
      [0.5, 81.32, 340.5, 2645.2],
      [1.01325, 100.0, 419.1, 2675.6],
      [2.0, 120.21, 504.7, 2706.2],
      [4.0, 143.61, 604.7, 2738.1],
      [6.0, 158.83, 670.5, 2756.1],
      [10.0, 179.88, 762.5, 2777.1],
      [15.0, 198.29, 844.6, 2791.0],
      [20.0, 212.38, 908.5, 2798.3],
      [30.0, 233.85, 1008.3, 2803.2],
      [40.0, 250.35, 1087.4, 2800.8],
      [60.0, 275.59, 1213.9, 2784.6],
      [80.0, 295.01, 1317.3, 2758.7],
      [100.0, 311.0, 1408.1, 2725.5],
    ];
    const p = clamp(pBar, 0.1, 100.0);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (p >= a[0] && p <= b[0]) {
        const t = (Math.log(p) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
        const tempC = a[1] + t * (b[1] - a[1]);
        const hf = a[2] + t * (b[2] - a[2]);
        const hg = a[3] + t * (b[3] - a[3]);
        return { tempC, hf, hg, hfg: hg - hf };
      }
    }
    const last = pts[pts.length - 1];
    return { tempC: last[1], hf: last[2], hg: last[3], hfg: last[3] - last[2] };
  }

  function calcSaturatedSteam(inputs) {
    const isUS = inputs.unit === "us";
    let pBarAbs;
    if (isUS) {
      const psia = inputs.pressureBasis === "gauge" ? inputs.pressure + 14.696 : inputs.pressure;
      pBarAbs = psia / 14.50377;
    } else {
      pBarAbs = inputs.pressureBasis === "gauge" ? inputs.pressure + 1.01325 : inputs.pressure;
    }

    const outOfRange = pBarAbs < 0.1 || pBarAbs > 100.0;
    const props = steamTempFromBarAbs(pBarAbs);
    const tempF = props.tempC * 1.8 + 32;
    const hfBtu = props.hf * 0.429923;
    const hgBtu = props.hg * 0.429923;
    const hfgBtu = props.hfg * 0.429923;
    const dryness = clamp(inputs.dryness, 0.5, 1.0);
    const hMix = props.hf + dryness * props.hfg;
    const hMixBtu = hMix * 0.429923;

    const massKgS = isUS ? (inputs.steamFlow * 0.453592) / 3600 : inputs.steamFlow / 3600;
    const latentKw = massKgS * (dryness * props.hfg);

    const statusText = outOfRange
      ? "Input pressure was clamped to the validated 0.1 to 100 bar(a) saturated steam range."
      : "Interpolated from IAPWS-97 saturated steam anchor points at " + fmt(pBarAbs, 2) + " bar(a).";

    const xDot = Math.round(52 + (Math.log10(clamp(pBarAbs, 0.1, 100)) + 1) * 120);
    const yDot = Math.round(126 - ((props.tempC - 40) / 280) * 98);

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Saturated steam pressure-temperature curve">
        <line x1="48" y1="20" x2="48" y2="128" stroke="#b6c6d8" stroke-width="1.5"/>
        <line x1="48" y1="128" x2="425" y2="128" stroke="#b6c6d8" stroke-width="1.5"/>
        <path d="M 52 124 Q 170 98, 290 66 T 412 31" fill="none" stroke="#164e9f" stroke-width="2.5"/>
        <line x1="${xDot}" y1="${yDot}" x2="${xDot}" y2="128" stroke="#945200" stroke-dasharray="4 3"/>
        <line x1="48" y1="${yDot}" x2="${xDot}" y2="${yDot}" stroke="#945200" stroke-dasharray="4 3"/>
        <circle cx="${xDot}" cy="${yDot}" r="5" fill="#a62626"/>
        <text x="58" y="28" font-size="11" fill="#425466" font-family="IBM Plex Mono, monospace">T_sat = ${isUS ? fmt(tempF, 1) + " F" : fmt(props.tempC, 1) + " C"}</text>
        <text x="58" y="45" font-size="11" fill="#425466" font-family="IBM Plex Mono, monospace">h_fg = ${isUS ? fmt(hfgBtu, 1) + " Btu/lb" : fmt(props.hfg, 1) + " kJ/kg"}</text>
        <text x="52" y="147" font-size="11" fill="#425466" font-family="IBM Plex Mono, monospace">Log pressure axis: 0.1 bar(a) to 100 bar(a) | Dryness x = ${fmt(dryness, 2)}</text>
      </svg>`;

    return {
      statusText,
      statusClass: outOfRange ? "is-warn" : "",
      metrics: [
        {
          label: "Saturation temperature",
          value: isUS ? fmt(tempF, 1) + " F" : fmt(props.tempC, 1) + " C",
          sub: isUS ? fmt(props.tempC, 1) + " C" : fmt(tempF, 1) + " F",
        },
        {
          label: "Latent heat (hfg)",
          value: isUS ? fmt(hfgBtu, 1) + " Btu/lb" : fmt(props.hfg, 1) + " kJ/kg",
          sub: "Condensing heat release",
        },
        {
          label: "Wet/dry steam enthalpy",
          value: isUS ? fmt(hMixBtu, 1) + " Btu/lb" : fmt(hMix, 1) + " kJ/kg",
          sub: "hf " + fmt(isUS ? hfBtu : props.hf, 1) + " / hg " + fmt(isUS ? hgBtu : props.hg, 1),
        },
        {
          label: "Available latent duty",
          value: fmt(latentKw, 1) + " kW",
          sub: fmt(latentKw * 0.00341214, 3) + " MMBtu/h",
        },
      ],
      svg,
      caption: "Saturation temperature rises sharply with log pressure while latent heat of vaporization decreases at higher pressures.",
    };
  }

  /* 6. Liquid Control Valve Cv Sizing (ISA-75.01 standard) */
  function calcControlValveCv(inputs) {
    const isUS = inputs.unit === "us";
    const flowGpm = isUS ? inputs.flow : inputs.flow * 4.4028675;
    const p1Psi = isUS ? inputs.p1 : inputs.p1 * 14.50377;
    const p2Psi = isUS ? inputs.p2 : inputs.p2 * 14.50377;
    const pvPsi = isUS ? inputs.pv : inputs.pv * 14.50377;
    const sg = inputs.sg;
    const fl = clamp(inputs.fl, 0.5, 0.98);

    const dpActual = p1Psi - p2Psi;
    if (dpActual <= 0) {
      return {
        statusText: "Inlet pressure P1 must exceed outlet pressure P2 to generate forward flow.",
        statusClass: "is-danger",
        metrics: [
          { label: "Required Cv", value: "Invalid", sub: "P1 must be > P2" },
          { label: "Required Kv", value: "Invalid", sub: "Check pressures" },
          { label: "Actual dP", value: fmt(dpActual, 2) + " psi", sub: "Must be positive" },
          { label: "Choked dP limit", value: "N/A", sub: "Check inlet pressure" },
        ],
        svg: `<svg viewBox="0 0 460 110"><text x="20" y="55" font-size="13" fill="#a62626" font-family="IBM Plex Sans, sans-serif">Invalid pressure drop: P1 must be higher than P2.</text></svg>`,
        caption: "Positive differential pressure across the valve trim is required.",
      };
    }

    // Simplified ISA critical pressure ratio factor FF ~ 0.96 - 0.28*sqrt(Pv/Pc), water Pc = 3200.1 psia
    const ff = Math.max(0.5, 0.96 - 0.28 * Math.sqrt(Math.max(pvPsi, 0.01) / 3200.1));
    const dpChoked = fl * fl * (p1Psi - ff * pvPsi);
    const isChoked = dpActual >= dpChoked;
    const isFlashing = p2Psi <= pvPsi;
    const dpSizing = Math.min(dpActual, Math.max(dpChoked, 0.05));

    const cv = flowGpm * Math.sqrt(sg / dpSizing);
    const kv = cv * 0.865;
    const recValveCv = cv / 0.7;

    let statusText = "Non-choked liquid service. Recommended nominal valve Cv (70% capacity) is " + fmt(recValveCv, 1) + ".";
    let statusClass = "";
    if (isFlashing) {
      statusText = "Flashing service detected (P2 <= Pv): downstream vapor will persist. Specify hardened trim.";
      statusClass = "is-danger";
    } else if (isChoked) {
      statusText = "Choked / cavitating flow warning (dP >= dP_choked): Cv calculated using choked limit " + fmt(dpChoked, 1) + " psi.";
      statusClass = "is-warn";
    }

    const ratio = clamp(dpActual / Math.max(dpChoked, 1), 0.08, 1.35);
    const barW = Math.round(clamp(ratio / 1.35, 0.05, 1.0) * 320);
    const limitX = Math.round(60 + (1 / 1.35) * 320);

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Control valve pressure drop versus choked flow limit">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Actual dP vs Choked Cavitation Limit</text>
        <rect x="60" y="42" width="320" height="30" rx="4" fill="#edf2f7" stroke="#b6c6d8"/>
        <rect x="60" y="42" width="${barW}" height="30" rx="4" fill="${isFlashing ? "#a62626" : isChoked ? "#945200" : "#164e9f"}"/>
        <line x1="${limitX}" y1="34" x2="${limitX}" y2="82" stroke="#a62626" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="${limitX - 42}" y="98" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">dP_choked (${isUS ? fmt(dpChoked, 1) + " psi" : fmt(dpChoked / 14.50377, 2) + " bar"})</text>
        <text x="60" y="124" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Cv = ${fmt(cv, 2)} | Kv = ${fmt(kv, 2)} | FL = ${fmt(fl, 2)} | FF = ${fmt(ff, 3)}</text>
        <text x="60" y="144" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Actual dP = ${isUS ? fmt(dpActual, 1) + " psi" : fmt(dpActual / 14.50377, 2) + " bar"}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Required Cv (US)", value: fmt(cv, 2), sub: "Target trim >= " + fmt(recValveCv, 1) + " Cv" },
        { label: "Required Kv (Metric)", value: fmt(kv, 2) + " m3/h", sub: "Kv = 0.865 x Cv" },
        {
          label: "Actual differential dP",
          value: isUS ? fmt(dpActual, 1) + " psi" : fmt(dpActual / 14.50377, 2) + " bar",
          sub: isChoked ? "Choked limited" : "Subcritical",
        },
        {
          label: "Choked dP limit",
          value: isUS ? fmt(dpChoked, 1) + " psi" : fmt(dpChoked / 14.50377, 2) + " bar",
          sub: "FF = " + fmt(ff, 3) + ", FL = " + fmt(fl, 2),
        },
      ],
      svg,
      caption: "Actual valve differential pressure compared with the ISA-75.01 choked flow threshold.",
    };
  }

  /* 7. Orifice Plate Flow (ISO 5167 liquid) */
  function calcOrificePlate(inputs) {
    const isUS = inputs.unit === "us";
    const pipeM = isUS ? inputs.pipeId * 0.0254 : inputs.pipeId / 1000;
    const boreM = isUS ? inputs.orificeD * 0.0254 : inputs.orificeD / 1000;
    const dpPa = isUS ? inputs.dp * 249.089 : inputs.dp * 1000;
    const rho = isUS ? inputs.density * 16.01846 : inputs.density;
    const cd = clamp(inputs.cd, 0.5, 0.75);
    const beta = boreM / Math.max(pipeM, 0.001);

    if (beta <= 0.05 || beta >= 0.92) {
      return {
        statusText: "Invalid beta ratio (d/D = " + fmt(beta, 3) + "). Orifice bore must be smaller than pipe ID (recommended 0.25 to 0.70).",
        statusClass: "is-danger",
        metrics: [
          { label: "Beta ratio (d/D)", value: fmt(beta, 3), sub: "Out of valid range" },
          { label: "Volumetric flow", value: "Invalid", sub: "Adjust d or D" },
          { label: "Mass flow", value: "Invalid", sub: "Adjust d or D" },
          { label: "Permanent DP loss", value: "Invalid", sub: "Adjust d or D" },
        ],
        svg: `<svg viewBox="0 0 460 110"><text x="20" y="55" font-size="13" fill="#a62626" font-family="IBM Plex Sans, sans-serif">Orifice bore diameter d must be smaller than pipe internal diameter D.</text></svg>`,
        caption: "ISO 5167 concentric orifice bounds violated.",
      };
    }

    const areaOrifice = (Math.PI * boreM * boreM) / 4;
    const qM3s = cd * areaOrifice * Math.sqrt((2 * dpPa) / (rho * (1 - Math.pow(beta, 4))));
    const qM3h = qM3s * 3600;
    const qGpm = qM3h * 4.4028675;
    const massKgh = qM3s * rho * 3600;
    const massLbh = massKgh * 2.20462;
    const permFrac = 1 - Math.pow(beta, 1.9);
    const permKpa = (dpPa / 1000) * permFrac;
    const permInH2O = (dpPa / 249.089) * permFrac;

    let statusText = "Beta ratio " + fmt(beta, 3) + " sits within standard ISO 5167 accuracy band (0.25 to 0.70).";
    let statusClass = "";
    if (beta < 0.25 || beta > 0.70) {
      statusText = "Beta ratio " + fmt(beta, 3) + " is outside preferred 0.25 to 0.70 range. Verify straight-run length or permanent loss.";
      statusClass = "is-warn";
    }

    const openPx = Math.round(clamp(beta, 0.2, 0.8) * 56);
    const topWall = Math.round(61 - openPx / 2);
    const botWall = Math.round(61 + openPx / 2);

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Orifice plate restriction and permanent pressure loss">
        <rect x="24" y="28" width="412" height="66" rx="4" fill="#edf2f7" stroke="#0f1d2e" stroke-width="2"/>
        <rect x="198" y="28" width="8" height="${topWall - 28}" fill="#0f1d2e"/>
        <rect x="198" y="${botWall}" width="8" height="${94 - botWall}" fill="#0f1d2e"/>
        <line x1="60" y1="61" x2="180" y2="61" stroke="#164e9f" stroke-width="3"/>
        <polygon points="180,55 192,61 180,67" fill="#164e9f"/>
        <line x1="214" y1="61" x2="340" y2="61" stroke="#945200" stroke-width="2.5" stroke-dasharray="5 3"/>
        <text x="24" y="19" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Upstream P1</text>
        <text x="436" y="19" text-anchor="end" font-size="12" fill="#945200" font-family="IBM Plex Sans, sans-serif" font-weight="600">Perm. loss: ${fmt(permFrac * 100, 0)}% of dP</text>
        <text x="24" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">beta = ${fmt(beta, 3)} | Q = ${isUS ? fmt(qGpm, 1) + " GPM" : fmt(qM3h, 1) + " m3/h"} | Cd = ${fmt(cd, 3)}</text>
        <text x="24" y="139" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Measured dP = ${isUS ? fmt(inputs.dp, 1) + " inH2O" : fmt(inputs.dp, 1) + " kPa"} | Unrecovered = ${isUS ? fmt(permInH2O, 1) + " inH2O" : fmt(permKpa, 1) + " kPa"}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Volumetric flow rate", value: isUS ? fmt(qGpm, 1) + " GPM" : fmt(qM3h, 1) + " m3/h", sub: isUS ? fmt(qM3h, 1) + " m3/h" : fmt(qGpm, 1) + " GPM" },
        { label: "Mass flow rate", value: isUS ? fmt(massLbh, 0) + " lb/h" : fmt(massKgh, 0) + " kg/h", sub: fmt(qM3s * rho, 2) + " kg/s" },
        { label: "Beta ratio (d / D)", value: fmt(beta, 3), sub: "1 / sqrt(1-b^4) = " + fmt(1 / Math.sqrt(1 - Math.pow(beta, 4)), 3) },
        { label: "Permanent pressure loss", value: isUS ? fmt(permInH2O, 1) + " inH2O" : fmt(permKpa, 1) + " kPa", sub: fmt(permFrac * 100, 1) + "% of measured dP" },
      ],
      svg,
      caption: "Concentric orifice restriction and unrecovered downstream pressure loss estimated per ISO 5167.",
    };
  }

  /* 8. Compressed Air Pipe Sizing */
  function calcCompressedAirPipe(inputs) {
    const isUS = inputs.unit === "us";
    const nm3h = isUS ? inputs.freeFlow * 1.6085 : inputs.freeFlow;
    const pBarG = isUS ? inputs.pressure / 14.50377 : inputs.pressure;
    const pBarAbs = pBarG + 1.01325;
    const diaM = isUS ? inputs.diameter * 0.0254 : inputs.diameter / 1000;
    const lenM = isUS ? inputs.length * 0.3048 : inputs.length;
    const tempC = isUS ? (inputs.temp - 32) * (5 / 9) : inputs.temp;
    const tempK = tempC + 273.15;

    const qActualM3h = nm3h * (1.01325 / pBarAbs) * (tempK / 273.15);
    const qActualM3s = qActualM3h / 3600;
    const rhoAir = (pBarAbs * 1e5) / (287.05 * tempK);
    const muAir = 0.0000185;
    const area = (Math.PI * diaM * diaM) / 4;
    const vel = qActualM3s / area;
    const re = (rhoAir * vel * diaM) / muAir;
    const epsM = 0.000045;
    const f = re < 2300 ? 64 / Math.max(re, 1) : 0.25 / Math.pow(Math.log10(epsM / (3.7 * diaM) + 5.74 / Math.pow(re, 0.9)), 2);
    const dpPa = f * (lenM / diaM) * 0.5 * rhoAir * vel * vel;
    const dpBar = dpPa / 1e5;
    const dpPsi = dpBar * 14.50377;
    const dpPct = (dpBar / pBarAbs) * 100;
    const velFps = vel * 3.28084;

    let statusText = "Pressure drop (" + fmt(dpBar, 3) + " bar) and velocity (" + fmt(vel, 1) + " m/s) meet industrial compressed air header guidelines.";
    let statusClass = "";
    if (dpBar > 0.25 || vel > 12) {
      statusText = "High compressed air pressure drop (" + fmt(dpBar, 2) + " bar) or velocity (" + fmt(vel, 1) + " m/s). Upsize pipe to save compressor power.";
      statusClass = "is-warn";
    }

    const barW = Math.round(clamp(dpBar / 0.5, 0.06, 1.0) * 320);
    const limitX = Math.round(60 + (0.2 / 0.5) * 320);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Compressed air header pressure drop against 0.2 bar target">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Header Pressure Drop vs 0.20 bar Design Limit</text>
        <rect x="60" y="42" width="320" height="30" rx="4" fill="#edf2f7" stroke="#b6c6d8"/>
        <rect x="60" y="42" width="${barW}" height="30" rx="4" fill="${dpBar > 0.25 ? "#945200" : "#164e9f"}"/>
        <line x1="${limitX}" y1="34" x2="${limitX}" y2="82" stroke="#a62626" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="${limitX - 30}" y="98" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">0.20 bar (2.9 psi) target</text>
        <text x="60" y="124" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Actual vel = ${isUS ? fmt(velFps, 1) + " ft/s" : fmt(vel, 1) + " m/s"} | Air rho = ${fmt(rhoAir, 2)} kg/m3</text>
        <text x="60" y="144" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Actual flow = ${fmt(qActualM3h, 1)} Am3/h | dP = ${fmt(dpPct, 2)}% of P_abs</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Line pressure drop", value: isUS ? fmt(dpPsi, 2) + " psi" : fmt(dpBar, 3) + " bar", sub: fmt(dpPct, 2) + "% of absolute pressure" },
        { label: "Actual air velocity", value: isUS ? fmt(velFps, 1) + " ft/s" : fmt(vel, 2) + " m/s", sub: "Target 6 to 10 m/s main header" },
        { label: "Actual compressed flow", value: isUS ? fmt(qActualM3h * 0.5886, 1) + " ACFM" : fmt(qActualM3h, 1) + " Am3/h", sub: "At " + fmt(pBarAbs, 2) + " bar(a)" },
        { label: "Compressed air density", value: fmt(rhoAir, 2) + " kg/m3", sub: "Darcy f = " + fmt(f, 4) },
      ],
      svg,
      caption: "Isothermal compressed air pressure drop compared against the 0.20 bar distribution energy benchmark.",
    };
  }

  /* 9. Horizontal Cylindrical Tank Volume */
  function calcHorizontalTank(inputs) {
    const isUS = inputs.unit === "us";
    const dM = isUS ? inputs.diameter * 0.3048 : inputs.diameter;
    const lM = isUS ? inputs.length * 0.3048 : inputs.length;
    const hM = clamp(isUS ? inputs.depth * 0.3048 : inputs.depth, 0, dM);
    const r = dM / 2;
    const headDepth = inputs.headType === "hemi" ? r : inputs.headType === "elliptical" ? r / 2 : 0;

    const cosArg = clamp((r - hM) / Math.max(r, 1e-6), -1, 1);
    const segArea = r * r * Math.acos(cosArg) - (r - hM) * Math.sqrt(Math.max(2 * r * hM - hM * hM, 0));
    const vShell = segArea * lM;
    const vHeads = headDepth > 0 ? ((Math.PI * headDepth) / (3 * r)) * hM * hM * (3 * r - hM) : 0;
    const vTotalFull = Math.PI * r * r * lM + (4 / 3) * Math.PI * r * r * headDepth;
    const vLiquid = vShell + vHeads;
    const pctFull = (vLiquid / Math.max(vTotalFull, 1e-6)) * 100;
    const pctDepth = (hM / Math.max(dM, 1e-6)) * 100;
    const massKg = vLiquid * inputs.sg * 1000;
    const vGal = vLiquid * 264.172;
    const vFullGal = vTotalFull * 264.172;

    let statusText = "At " + fmt(pctDepth, 1) + "% depth, the horizontal vessel holds " + fmt(pctFull, 1) + "% of total capacity.";
    let statusClass = "";
    if (pctDepth > 85) {
      statusText = "High fill level (" + fmt(pctDepth, 1) + "% depth, " + fmt(pctFull, 1) + "% volume): verify thermal expansion ullage margin.";
      statusClass = "is-warn";
    }

    const cy = 78;
    const radPx = 54;
    const fillY = Math.round(cy + radPx - (hM / Math.max(dM, 0.01)) * (2 * radPx));

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Horizontal tank cross-section liquid fill level">
        <defs><clipPath id="tankClip"><circle cx="105" cy="${cy}" r="${radPx}"/></clipPath></defs>
        <circle cx="105" cy="${cy}" r="${radPx}" fill="#edf2f7" stroke="#0f1d2e" stroke-width="2.5"/>
        <rect x="48" y="${fillY}" width="114" height="${cy + radPx - fillY + 4}" fill="#93bce8" clip-path="url(#tankClip)"/>
        <line x1="51" y1="${fillY}" x2="159" y2="${fillY}" stroke="#164e9f" stroke-width="2" clip-path="url(#tankClip)"/>
        <circle cx="105" cy="${cy}" r="${radPx}" fill="none" stroke="#0f1d2e" stroke-width="2.5"/>
        <text x="195" y="42" font-size="13" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Fill depth: ${fmt(pctDepth, 1)}% -> Volume: ${fmt(pctFull, 1)}%</text>
        <text x="195" y="68" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Shell vol: ${fmt(vShell, 2)} m3 | Heads: ${fmt(vHeads, 2)} m3</text>
        <text x="195" y="92" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Liquid: ${isUS ? fmt(vGal, 0) + " US gal" : fmt(vLiquid, 2) + " m3"}</text>
        <text x="195" y="116" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Ullage: ${isUS ? fmt(vFullGal - vGal, 0) + " US gal" : fmt(vTotalFull - vLiquid, 2) + " m3"}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Liquid volume", value: isUS ? fmt(vGal, 0) + " gal" : fmt(vLiquid, 2) + " m3", sub: fmt(vLiquid * 1000, 0) + " L (" + fmt(pctFull, 1) + "%)" },
        { label: "Total full capacity", value: isUS ? fmt(vFullGal, 0) + " gal" : fmt(vTotalFull, 2) + " m3", sub: "Ullage: " + fmt(vTotalFull - vLiquid, 2) + " m3" },
        { label: "Liquid mass weight", value: isUS ? fmt(massKg * 2.20462, 0) + " lb" : fmt(massKg, 0) + " kg", sub: fmt(massKg / 1000, 2) + " metric tons" },
        { label: "Depth vs Volume ratio", value: fmt(pctDepth, 1) + "% -> " + fmt(pctFull, 1) + "%", sub: "Head: " + inputs.headType },
      ],
      svg,
      caption: "Cross-sectional fill geometry showing nonlinear depth-to-volume relationship in a horizontal cylinder.",
    };
  }

  /* 10. Saturated Steam Pipe Sizing */
  function steamSpecVolFromBarAbs(pBar) {
    const pts = [
      [0.5, 3.240], [1.01325, 1.673], [2.0, 0.8857], [4.0, 0.4624], [6.0, 0.3156],
      [10.0, 0.1944], [15.0, 0.1318], [20.0, 0.0996], [30.0, 0.0667], [40.0, 0.0498], [60.0, 0.0324], [100.0, 0.0180],
    ];
    const p = clamp(pBar, 0.5, 100.0);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (p >= a[0] && p <= b[0]) {
        const t = (Math.log(p) - Math.log(a[0])) / (Math.log(b[0]) - Math.log(a[0]));
        return Math.exp(Math.log(a[1]) + t * (Math.log(b[1]) - Math.log(a[1])));
      }
    }
    return pts[pts.length - 1][1];
  }

  function calcSteamPipeSizing(inputs) {
    const isUS = inputs.unit === "us";
    const massKgh = isUS ? inputs.massFlow * 0.453592 : inputs.massFlow;
    const pBarAbs = (isUS ? inputs.pressure / 14.50377 : inputs.pressure) + 1.01325;
    const diaM = isUS ? inputs.diameter * 0.0254 : inputs.diameter / 1000;
    const targetMs = isUS ? inputs.targetVel * 0.3048 : inputs.targetVel;

    const vg = steamSpecVolFromBarAbs(pBarAbs);
    const qVol = (massKgh / 3600) * vg;
    const area = (Math.PI * diaM * diaM) / 4;
    const velMs = qVol / area;
    const velFps = velMs * 3.28084;
    const minDiaM = Math.sqrt((4 * qVol) / (Math.PI * Math.max(targetMs, 1)));
    const minDiaMm = minDiaM * 1000;
    const minDiaIn = minDiaMm / 25.4;

    let statusText = "Steam velocity (" + fmt(velMs, 1) + " m/s) is inside the recommended 15 to 35 m/s saturated header range.";
    let statusClass = "";
    if (velMs > 38) {
      statusText = "Excessive saturated steam velocity (" + fmt(velMs, 1) + " m/s > 38 m/s): risk of wet droplet erosion and acoustic noise. Upsize pipe.";
      statusClass = "is-danger";
    } else if (velMs > 30) {
      statusText = "Upper velocity band (" + fmt(velMs, 1) + " m/s): acceptable for dry saturated mains; verify drip traps and noise limits.";
      statusClass = "is-warn";
    }

    const barW = Math.round(clamp(velMs / 50, 0.06, 1.0) * 320);
    const limX = Math.round(60 + (35 / 50) * 320);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Saturated steam velocity versus 35 m/s limit">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Steam Velocity vs Saturated Header Limit (35 m/s)</text>
        <rect x="60" y="42" width="320" height="30" rx="4" fill="#edf2f7" stroke="#b6c6d8"/>
        <rect x="60" y="42" width="${barW}" height="30" rx="4" fill="${velMs > 38 ? "#a62626" : velMs > 30 ? "#945200" : "#164e9f"}"/>
        <line x1="${limX}" y1="34" x2="${limX}" y2="82" stroke="#a62626" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="${limX - 36}" y="98" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">35 m/s (115 ft/s) max</text>
        <text x="60" y="124" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">v_g = ${fmt(vg, 4)} m3/kg | Density = ${fmt(1 / vg, 2)} kg/m3</text>
        <text x="60" y="144" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Min bore at target: ${isUS ? fmt(minDiaIn, 2) + " in" : fmt(minDiaMm, 1) + " mm"}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Actual steam velocity", value: isUS ? fmt(velFps, 1) + " ft/s" : fmt(velMs, 1) + " m/s", sub: isUS ? fmt(velMs, 1) + " m/s" : fmt(velFps, 1) + " ft/s" },
        { label: "Min ID for target vel", value: isUS ? fmt(minDiaIn, 2) + " in" : fmt(minDiaMm, 1) + " mm", sub: "Target " + (isUS ? fmt(inputs.targetVel, 0) + " ft/s" : fmt(inputs.targetVel, 0) + " m/s") },
        { label: "Specific volume (vg)", value: fmt(vg, 4) + " m3/kg", sub: "Density " + fmt(1 / vg, 2) + " kg/m3" },
        { label: "Volumetric flow rate", value: fmt(qVol * 3600, 1) + " m3/h", sub: fmt(qVol, 3) + " m3/s at " + fmt(pBarAbs, 2) + " bara" },
      ],
      svg,
      caption: "Actual steam pipe velocity benchmarked against industrial saturated steam erosion and noise limits.",
    };
  }

  /* 11. Boiler Thermal Efficiency (Indirect Heat-Loss Method) */
  function calcBoilerEfficiency(inputs) {
    const isUS = inputs.unit === "us";
    const tStackC = isUS ? (inputs.stackTemp - 32) * (5 / 9) : inputs.stackTemp;
    const tAmbC = isUS ? (inputs.ambientTemp - 32) * (5 / 9) : inputs.ambientTemp;
    const o2 = clamp(inputs.flueO2, 0.5, 16.0);
    const fuelMap = {
      ng: { co2Max: 11.8, k: 0.37, moist: 9.8, lhvFactor: 1.109 },
      fueloil: { co2Max: 15.4, k: 0.49, moist: 6.5, lhvFactor: 1.064 },
      hfo: { co2Max: 15.8, k: 0.52, moist: 5.8, lhvFactor: 1.058 },
      coal: { co2Max: 18.5, k: 0.62, moist: 4.2, lhvFactor: 1.044 },
    };
    const f = fuelMap[inputs.fuelType] || fuelMap.ng;
    const excessAir = (o2 / (20.9 - o2)) * 100;
    const co2Est = f.co2Max * (1 - o2 / 20.9);
    const dryFlueLoss = Math.max(0, (f.k * (tStackC - tAmbC)) / Math.max(co2Est, 1));
    const totalLoss = dryFlueLoss + f.moist + inputs.radLoss + inputs.blowdownLoss;
    const effHhv = clamp(100 - totalLoss, 20, 99);
    const effLhv = clamp(effHhv * f.lhvFactor, 20, 99.5);

    let statusText = "Estimated HHV efficiency is " + fmt(effHhv, 1) + "% (LHV ~" + fmt(effLhv, 1) + "%). Excess air is " + fmt(excessAir, 1) + "%.";
    let statusClass = "";
    if (o2 > 6.0 || tStackC > 230) {
      statusText = "Elevated flue loss detected (" + fmt(dryFlueLoss, 1) + "% dry flue). Trim excess O2 or inspect economizer/tube fouling.";
      statusClass = "is-warn";
    } else if (o2 < 1.5) {
      statusText = "Very low flue O2 (" + fmt(o2, 1) + "%): verify CO emissions (< 100 ppm) to avoid incomplete combustion.";
      statusClass = "is-danger";
    }

    const wEff = Math.round((effHhv / 100) * 340);
    const wDry = Math.round((dryFlueLoss / 100) * 340);
    const wMoist = Math.round((f.moist / 100) * 340);
    const wOther = Math.max(4, 340 - wEff - wDry - wMoist);

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Boiler fuel energy heat-loss balance">
        <text x="20" y="26" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Fuel Input Energy Balance (100% HHV Basis)</text>
        <rect x="20" y="40" width="${wEff}" height="32" fill="#126b46"/>
        <rect x="${20 + wEff}" y="40" width="${wDry}" height="32" fill="#a62626"/>
        <rect x="${20 + wEff + wDry}" y="40" width="${wMoist}" height="32" fill="#164e9f"/>
        <rect x="${20 + wEff + wDry + wMoist}" y="40" width="${wOther}" height="32" fill="#945200"/>
        <text x="20" y="96" font-size="11" fill="#126b46" font-family="IBM Plex Mono, monospace">Useful Steam: ${fmt(effHhv, 1)}%</text>
        <text x="195" y="96" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">Dry Flue: ${fmt(dryFlueLoss, 1)}%</text>
        <text x="20" y="118" font-size="11" fill="#164e9f" font-family="IBM Plex Mono, monospace">H2 Moisture: ${fmt(f.moist, 1)}%</text>
        <text x="195" y="118" font-size="11" fill="#945200" font-family="IBM Plex Mono, monospace">Rad + Blowdown: ${fmt(inputs.radLoss + inputs.blowdownLoss, 1)}%</text>
        <text x="20" y="142" font-size="11" fill="#425466" font-family="IBM Plex Mono, monospace">Excess Air: ${fmt(excessAir, 1)}% | Est. CO2: ${fmt(co2Est, 1)}% | dT_stack = ${fmt(tStackC - tAmbC, 0)} C</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Thermal efficiency (HHV)", value: fmt(effHhv, 1) + "%", sub: "Approx. LHV basis: " + fmt(effLhv, 1) + "%" },
        { label: "Dry flue gas loss", value: fmt(dryFlueLoss, 2) + "%", sub: "Est. dry CO2: " + fmt(co2Est, 1) + "%" },
        { label: "Excess combustion air", value: fmt(excessAir, 1) + "%", sub: "At " + fmt(o2, 1) + "% dry O2" },
        { label: "Total heat losses", value: fmt(totalLoss, 1) + "%", sub: "Includes " + fmt(f.moist, 1) + "% H2 moisture" },
      ],
      svg,
      caption: "Indirect boiler efficiency breakdown showing useful steam absorption versus flue and auxiliary losses.",
    };
  }

  /* 12. Cooling Tower Performance & Water Balance */
  function calcCoolingTower(inputs) {
    const isUS = inputs.unit === "us";
    const flowM3h = isUS ? inputs.circFlow * 0.2271247 : inputs.circFlow;
    const tHotC = isUS ? (inputs.tHot - 32) * (5 / 9) : inputs.tHot;
    const tColdC = isUS ? (inputs.tCold - 32) * (5 / 9) : inputs.tCold;
    const tWbC = isUS ? (inputs.tWb - 32) * (5 / 9) : inputs.tWb;
    const coc = Math.max(inputs.coc, 1.1);

    const rangeC = tHotC - tColdC;
    const approachC = tColdC - tWbC;
    if (rangeC <= 0 || approachC <= 0) {
      return {
        statusText: "Invalid temperatures: Hot water must exceed cold basin water, and cold water must exceed ambient wet-bulb.",
        statusClass: "is-danger",
        metrics: [
          { label: "Range", value: fmt(rangeC, 1) + " C", sub: "Must be > 0" },
          { label: "Approach", value: fmt(approachC, 1) + " C", sub: "Must be > 0" },
          { label: "Effectiveness", value: "Invalid", sub: "Check inputs" },
          { label: "Makeup water", value: "Invalid", sub: "Check inputs" },
        ],
        svg: `<svg viewBox="0 0 460 110"><text x="20" y="55" font-size="13" fill="#a62626" font-family="IBM Plex Sans, sans-serif">Invalid cooling tower profile: verify T_hot &gt; T_cold &gt; T_wet_bulb.</text></svg>`,
        caption: "Evaporative cooling requires T_hot > T_cold > T_wet_bulb.",
      };
    }

    const effPct = (rangeC / (rangeC + approachC)) * 100;
    const dutyKw = ((flowM3h * 1000) / 3600) * 4.186 * rangeC;
    const evapM3h = 0.00153 * flowM3h * rangeC;
    const driftM3h = (inputs.driftPct / 100) * flowM3h;
    const blowdownM3h = Math.max(0, evapM3h / (coc - 1) - driftM3h);
    const makeupM3h = evapM3h + blowdownM3h + driftM3h;
    const toDispFlow = (m3h) => (isUS ? fmt(m3h * 4.4028675, 1) + " GPM" : fmt(m3h, 2) + " m3/h");

    let statusText = "Tower effectiveness is " + fmt(effPct, 1) + "% with " + (isUS ? fmt(approachC * 1.8, 1) + " F" : fmt(approachC, 1) + " C") + " approach to wet-bulb.";
    let statusClass = "";
    if (approachC > 8) {
      statusText = "Wide approach (" + fmt(approachC, 1) + " C > 8 C): inspect spray nozzles, fill fouling, airflow, or exhaust recirculation.";
      statusClass = "is-warn";
    }

    const totalSpan = Math.max(rangeC + approachC, 1);
    const wRange = Math.round((rangeC / totalSpan) * 320);
    const wApp = 320 - wRange;
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Cooling tower range and approach temperature breakdown">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Thermal Driving Potential (T_hot to T_wet_bulb)</text>
        <rect x="60" y="42" width="${wRange}" height="30" fill="#164e9f"/>
        <rect x="${60 + wRange}" y="42" width="${wApp}" height="30" fill="#b6c6d8"/>
        <text x="60" y="92" font-size="11" fill="#164e9f" font-family="IBM Plex Mono, monospace">Range: ${isUS ? fmt(rangeC * 1.8, 1) + " F" : fmt(rangeC, 1) + " C"} (${fmt(effPct, 1)}%)</text>
        <text x="260" y="92" font-size="11" fill="#425466" font-family="IBM Plex Mono, monospace">Approach: ${isUS ? fmt(approachC * 1.8, 1) + " F" : fmt(approachC, 1) + " C"}</text>
        <text x="60" y="120" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Evap: ${toDispFlow(evapM3h)} | Blowdown: ${toDispFlow(blowdownM3h)}</text>
        <text x="60" y="142" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Total Makeup: ${toDispFlow(makeupM3h)} at COC = ${fmt(coc, 1)}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Range / Approach", value: (isUS ? fmt(rangeC * 1.8, 1) + " / " + fmt(approachC * 1.8, 1) + " F" : fmt(rangeC, 1) + " / " + fmt(approachC, 1) + " C"), sub: "Effectiveness " + fmt(effPct, 1) + "%" },
        { label: "Heat rejection duty", value: fmt(dutyKw, 0) + " kW", sub: fmt(dutyKw / 3.51685, 0) + " refrigeration tons" },
        { label: "Evaporation loss", value: toDispFlow(evapM3h), sub: fmt((evapM3h / flowM3h) * 100, 2) + "% of circulation" },
        { label: "Total makeup water", value: toDispFlow(makeupM3h), sub: "Blowdown " + toDispFlow(blowdownM3h) },
      ],
      svg,
      caption: "Range vs Approach effectiveness bar and continuous evaporation/blowdown water balance.",
    };
  }

  /* 13. Pump NPSH Available (NPSHa) */
  function calcNpshAvailable(inputs) {
    const isUS = inputs.unit === "us";
    const pSurfPa = (isUS ? inputs.pSurface * 6894.757 : inputs.pSurface * 1e5);
    const pVapPa = (isUS ? inputs.pVapor * 6894.757 : inputs.pVapor * 1e5);
    const zM = isUS ? inputs.zStatic * 0.3048 : inputs.zStatic;
    const hfM = isUS ? inputs.hFriction * 0.3048 : inputs.hFriction;
    const npshrM = isUS ? inputs.npshr * 0.3048 : inputs.npshr;
    const rho = inputs.sg * 1000;

    const hSurfM = pSurfPa / (rho * G);
    const hVapM = pVapPa / (rho * G);
    const zSigned = inputs.suctionType === "lift" ? -zM : zM;
    const npshaM = hSurfM + zSigned - hfM - hVapM;
    const marginM = npshaM - npshrM;
    const ratio = npshaM / Math.max(npshrM, 0.05);

    let statusText = "Adequate cavitation safety margin (NPSHa - NPSHr = " + (isUS ? fmt(marginM * 3.28084, 1) + " ft" : fmt(marginM, 2) + " m") + ", ratio " + fmt(ratio, 2) + "x).";
    let statusClass = "";
    if (marginM <= 0) {
      statusText = "Severe cavitation risk: NPSHa is below NPSHr! Liquid will vaporize in the impeller eye.";
      statusClass = "is-danger";
    } else if (marginM < 1.0 || ratio < 1.15) {
      statusText = "Tight NPSH margin (< 1.0 m or ratio < 1.15): risk of incipient cavitation during flow swings.";
      statusClass = "is-warn";
    }

    const scaleMax = Math.max(npshaM, npshrM * 1.4, 2);
    const wA = Math.round(clamp(npshaM / scaleMax, 0.04, 1.0) * 280);
    const wR = Math.round(clamp(npshrM / scaleMax, 0.04, 1.0) * 280);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="NPSH available versus NPSH required comparison">
        <text x="16" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">NPSHa</text>
        <rect x="90" y="18" width="${wA}" height="24" rx="3" fill="${marginM <= 0 ? "#a62626" : marginM < 1.0 ? "#945200" : "#126b46"}"/>
        <text x="${98 + wA}" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${isUS ? fmt(npshaM * 3.28084, 1) + " ft" : fmt(npshaM, 2) + " m"}</text>

        <text x="16" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">NPSHr</text>
        <rect x="90" y="60" width="${wR}" height="24" rx="3" fill="#425466"/>
        <text x="${98 + wR}" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${isUS ? fmt(npshrM * 3.28084, 1) + " ft" : fmt(npshrM, 2) + " m"}</text>

        <text x="16" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">H_surf = ${fmt(hSurfM, 2)} m | z = ${zSigned >= 0 ? "+" : ""}${fmt(zSigned, 2)} m | hf = -${fmt(hfM, 2)} m</text>
        <text x="16" y="140" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">H_vapor = -${fmt(hVapM, 2)} m | Ratio NPSHa/NPSHr = ${fmt(ratio, 2)}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "NPSH available (NPSHa)", value: isUS ? fmt(npshaM * 3.28084, 1) + " ft" : fmt(npshaM, 2) + " m", sub: isUS ? fmt(npshaM, 2) + " m" : fmt(npshaM * 3.28084, 1) + " ft" },
        { label: "Safety margin (NPSHa - r)", value: isUS ? fmt(marginM * 3.28084, 1) + " ft" : fmt(marginM, 2) + " m", sub: "Ratio " + fmt(ratio, 2) + "x (target >= 1.15x)" },
        { label: "Surface pressure head", value: isUS ? fmt(hSurfM * 3.28084, 1) + " ft" : fmt(hSurfM, 2) + " m", sub: "Absolute tank surface head" },
        { label: "Vapor pressure head", value: isUS ? fmt(hVapM * 3.28084, 1) + " ft" : fmt(hVapM, 2) + " m", sub: "Subtracted from suction head" },
      ],
      svg,
      caption: "Visual comparison of system NPSHa against manufacturer NPSHr curve requirement.",
    };
  }

  /* 14. Fan & Blower Power + Affinity Laws */
  function calcFanBlowerPower(inputs) {
    const isUS = inputs.unit === "us";
    const q1M3s = isUS ? inputs.airflow * 0.0004719474 : inputs.airflow / 3600;
    const dp1Pa = isUS ? inputs.pressure * 249.089 : inputs.pressure;
    const fanEff = clamp(inputs.fanEff, 10, 95) / 100;
    const driveEff = clamp(inputs.driveEff, 50, 100) / 100;
    const motorEff = clamp(inputs.motorEff, 40, 99) / 100;
    const speedRatio = clamp(inputs.speedPct, 20, 120) / 100;

    const airKw1 = (q1M3s * dp1Pa) / 1000;
    const shaftKw1 = airKw1 / (fanEff * driveEff);
    const elecKw1 = shaftKw1 / motorEff;

    const q2Disp = inputs.airflow * speedRatio;
    const dp2Disp = inputs.pressure * speedRatio * speedRatio;
    const elecKw2 = elecKw1 * Math.pow(speedRatio, 3);
    const savedKw = elecKw1 - elecKw2;

    const statusText =
      speedRatio < 1
        ? "At " + fmt(inputs.speedPct, 0) + "% VFD speed, motor input drops from " + fmt(elecKw1, 2) + " kW to " + fmt(elecKw2, 2) + " kW (saving " + fmt(savedKw, 2) + " kW)."
        : "At " + fmt(inputs.speedPct, 0) + "% speed, required electrical input scales cubically to " + fmt(elecKw2, 2) + " kW.";

    const maxP = Math.max(elecKw1, elecKw2, 0.1);
    const w1 = Math.round((elecKw1 / maxP) * 250);
    const w2 = Math.round((elecKw2 / maxP) * 250);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Fan electrical power at 100 percent speed versus VFD speed">
        <text x="16" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">100% Speed</text>
        <rect x="115" y="18" width="${w1}" height="24" rx="3" fill="#425466"/>
        <text x="${123 + w1}" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(elecKw1, 2)} kW</text>

        <text x="16" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">${fmt(inputs.speedPct, 0)}% Speed</text>
        <rect x="115" y="60" width="${Math.max(w2, 6)}" height="24" rx="3" fill="${speedRatio > 1 ? "#a62626" : "#126b46"}"/>
        <text x="${123 + Math.max(w2, 6)}" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(elecKw2, 2)} kW</text>

        <text x="16" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">New Q2 = ${fmt(q2Disp, 0)} ${isUS ? "CFM" : "m3/h"} | New dP2 = ${fmt(dp2Disp, isUS ? 2 : 0)} ${isUS ? "inWG" : "Pa"}</text>
        <text x="16" y="140" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Power delta: ${savedKw >= 0 ? "-" : "+"}${fmt(Math.abs(savedKw), 2)} kW (${fmt(Math.abs((savedKw / elecKw1) * 100), 1)}%)</text>
      </svg>`;

    return {
      statusText,
      statusClass: speedRatio > 1.05 ? "is-warn" : "",
      metrics: [
        { label: "Rated shaft power (100%)", value: isUS ? fmt(shaftKw1 * 1.341022, 2) + " BHP" : fmt(shaftKw1, 2) + " kW", sub: "Air power " + fmt(airKw1, 2) + " kW" },
        { label: "Motor input (100%)", value: fmt(elecKw1, 2) + " kW", sub: "Overall eff " + fmt(fanEff * driveEff * motorEff * 100, 1) + "%" },
        { label: "VFD power at " + fmt(inputs.speedPct, 0) + "%", value: fmt(elecKw2, 2) + " kW", sub: "Delta: " + (savedKw >= 0 ? "-" : "+") + fmt(Math.abs(savedKw), 2) + " kW" },
        { label: "Scaled flow / pressure", value: fmt(q2Disp, 0) + (isUS ? " CFM" : " m3/h"), sub: fmt(dp2Disp, isUS ? 2 : 0) + (isUS ? " inWG" : " Pa") },
      ],
      svg,
      caption: "Cubic affinity-law power reduction comparing rated speed against VFD-modulated speed.",
    };
  }

  /* 15. Electrical Cable Voltage Drop */
  function calcCableVoltageDrop(inputs) {
    const area = Number(inputs.areaMm2);
    const rho = inputs.material === "al" ? 0.0355 : 0.0216; // ohm*mm2/m at 75 C
    const rPerKm = (rho / area) * 1000;
    const xPerKm = area <= 4 ? 0.105 : area <= 16 ? 0.095 : area <= 50 ? 0.085 : 0.079;
    const pf = clamp(inputs.pf, 0.5, 1.0);
    const sinPhi = Math.sqrt(Math.max(1 - pf * pf, 0));
    const mult = inputs.phase === "1ph" ? 2.0 : Math.sqrt(3);
    const dv = mult * inputs.current * (inputs.length / 1000) * (rPerKm * pf + xPerKm * sinPhi);
    const dvPct = (dv / Math.max(inputs.voltage, 1)) * 100;
    const vLoad = Math.max(inputs.voltage - dv, 0);
    const condCount = inputs.phase === "1ph" ? 2 : 3;
    const lossKw = (condCount * inputs.current * inputs.current * rPerKm * (inputs.length / 1000)) / 1000;

    let statusText = "Voltage drop is " + fmt(dvPct, 2) + "% (within standard 3.0% branch circuit code guideline).";
    let statusClass = "";
    if (dvPct > 5.0) {
      statusText = "Excessive voltage drop (" + fmt(dvPct, 2) + "% > 5.0%): exceeds combined feeder+branch code ceiling. Upsize cable.";
      statusClass = "is-danger";
    } else if (dvPct > 3.0) {
      statusText = "Moderate voltage drop (" + fmt(dvPct, 2) + "%): above 3.0% branch target but under 5.0% combined feeder ceiling.";
      statusClass = "is-warn";
    }

    const barW = Math.round(clamp(dvPct / 6.0, 0.05, 1.0) * 320);
    const lim3 = Math.round(60 + (3 / 6) * 320);
    const lim5 = Math.round(60 + (5 / 6) * 320);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Cable voltage drop percentage against 3 percent and 5 percent code limits">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Voltage Drop vs 3% Branch / 5% Total Code Guidelines</text>
        <rect x="60" y="42" width="320" height="30" rx="4" fill="#edf2f7" stroke="#b6c6d8"/>
        <rect x="60" y="42" width="${barW}" height="30" rx="4" fill="${dvPct > 5 ? "#a62626" : dvPct > 3 ? "#945200" : "#126b46"}"/>
        <line x1="${lim3}" y1="34" x2="${lim3}" y2="82" stroke="#945200" stroke-width="2" stroke-dasharray="4 3"/>
        <line x1="${lim5}" y1="34" x2="${lim5}" y2="82" stroke="#a62626" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="${lim3 - 12}" y="98" font-size="11" fill="#945200" font-family="IBM Plex Mono, monospace">3%</text>
        <text x="${lim5 - 12}" y="98" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">5%</text>
        <text x="60" y="124" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">R75 = ${fmt(rPerKm, 3)} ohm/km | X = ${fmt(xPerKm, 3)} ohm/km</text>
        <text x="60" y="144" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Load terminal V = ${fmt(vLoad, 1)} V | Cable loss = ${fmt(lossKw, 2)} kW</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Voltage drop (%)", value: fmt(dvPct, 2) + "%", sub: fmt(dv, 2) + " V lost over " + fmt(inputs.length, 0) + " m" },
        { label: "Load terminal voltage", value: fmt(vLoad, 1) + " V", sub: "From " + fmt(inputs.voltage, 0) + " V source" },
        { label: "Cable heat loss", value: fmt(lossKw, 2) + " kW", sub: fmt(lossKw * 8000, 0) + " kWh/yr (8,000 h)" },
        { label: "Conductor impedance", value: fmt(rPerKm, 3) + " ohm/km", sub: "X = " + fmt(xPerKm, 3) + " ohm/km (" + inputs.material.toUpperCase() + ")" },
      ],
      svg,
      caption: "Calculated AC impedance voltage drop benchmarked against NEC and IEC 60364 percentage ceilings.",
    };
  }

  /* 16. Flash Steam Percentage & Recovery */
  function calcFlashSteam(inputs) {
    const isUS = inputs.unit === "us";
    const pHighAbs = (isUS ? inputs.pHigh / 14.50377 : inputs.pHigh) + 1.01325;
    const pLowAbs = (isUS ? inputs.pLow / 14.50377 : inputs.pLow) + 1.01325;
    const mCondKgh = isUS ? inputs.condFlow * 0.453592 : inputs.condFlow;

    if (pHighAbs <= pLowAbs) {
      return {
        statusText: "Upstream condensate pressure must be higher than flash vessel pressure to generate flash steam.",
        statusClass: "is-danger",
        metrics: [
          { label: "Flash steam %", value: "0.0%", sub: "P_high must exceed P_low" },
          { label: "Flash steam flow", value: "0", sub: "No pressure drop" },
          { label: "Residual condensate", value: fmt(inputs.condFlow, 0), sub: "100% liquid" },
          { label: "Recoverable duty", value: "0 kW", sub: "Check pressures" },
        ],
        svg: `<svg viewBox="0 0 460 110"><text x="20" y="55" font-size="13" fill="#a62626" font-family="IBM Plex Sans, sans-serif">Invalid pressure drop: upstream pressure must exceed flash vessel pressure.</text></svg>`,
        caption: "Flash steam requires a positive pressure drop across the trap.",
      };
    }

    const hi = steamTempFromBarAbs(pHighAbs);
    const lo = steamTempFromBarAbs(pLowAbs);
    const flashFrac = clamp((hi.hf - lo.hf) / Math.max(lo.hfg, 1), 0, 0.5);
    const flashKgh = mCondKgh * flashFrac;
    const residKgh = mCondKgh - flashKgh;
    const dutyKw = (flashKgh / 3600) * lo.hfg;
    const annualMwh = (dutyKw * inputs.hours) / 1000;

    const statusText = "Flashing " + fmt(flashFrac * 100, 2) + "% by mass yields " + (isUS ? fmt(flashKgh * 2.20462, 0) + " lb/h" : fmt(flashKgh, 0) + " kg/h") + " of recoverable low-pressure steam (" + fmt(dutyKw, 0) + " kW).";
    const wFlash = Math.round(clamp(flashFrac / 0.35, 0.08, 1.0) * 320);

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Flash steam recovery mass split">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Condensate Split: Flash Steam vs Residual Liquid</text>
        <rect x="60" y="42" width="${wFlash}" height="30" fill="#164e9f"/>
        <rect x="${60 + wFlash}" y="42" width="${320 - wFlash}" height="30" fill="#b6c6d8"/>
        <text x="60" y="92" font-size="11" fill="#164e9f" font-family="IBM Plex Mono, monospace">Flash Steam: ${fmt(flashFrac * 100, 1)}% (${isUS ? fmt(flashKgh * 2.20462, 0) + " lb/h" : fmt(flashKgh, 0) + " kg/h"})</text>
        <text x="60" y="116" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">hf_high = ${fmt(hi.hf, 1)} | hf_low = ${fmt(lo.hf, 1)} | hfg_low = ${fmt(lo.hfg, 1)} kJ/kg</text>
        <text x="60" y="138" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Recoverable energy: ${fmt(dutyKw, 1)} kW (${fmt(annualMwh, 0)} MWh/yr)</text>
      </svg>`;

    return {
      statusText,
      statusClass: flashFrac >= 0.1 ? "" : "is-warn",
      metrics: [
        { label: "Flash steam percentage", value: fmt(flashFrac * 100, 2) + "%", sub: "T_drop " + fmt(hi.tempC, 1) + " C -> " + fmt(lo.tempC, 1) + " C" },
        { label: "Flash steam flow", value: isUS ? fmt(flashKgh * 2.20462, 0) + " lb/h" : fmt(flashKgh, 0) + " kg/h", sub: "At " + fmt(pLowAbs - 1.01325, 1) + " barg" },
        { label: "Residual condensate", value: isUS ? fmt(residKgh * 2.20462, 0) + " lb/h" : fmt(residKgh, 0) + " kg/h", sub: fmt((1 - flashFrac) * 100, 1) + "% liquid return" },
        { label: "Recoverable latent duty", value: fmt(dutyKw, 1) + " kW", sub: fmt(annualMwh, 0) + " MWh/yr (" + fmt(inputs.hours, 0) + " h)" },
      ],
      svg,
      caption: "Adiabatic flash split across IAPWS-97 saturated enthalpy anchor values.",
    };
  }

  /* 17. Boiler Blowdown Rate & Heat Loss */
  function calcBoilerBlowdown(inputs) {
    const isUS = inputs.unit === "us";
    const steamKgh = isUS ? inputs.steamRate * 0.453592 : inputs.steamRate;
    const pAbs = (isUS ? inputs.pressure / 14.50377 : inputs.pressure) + 1.01325;
    const fwTempC = isUS ? (inputs.fwTemp - 32) * (5 / 9) : inputs.fwTemp;

    if (inputs.maxTds <= inputs.fwTds) {
      return {
        statusText: "Max boiler TDS must be strictly greater than feedwater TDS.",
        statusClass: "is-danger",
        metrics: [
          { label: "Blowdown %", value: "Invalid", sub: "Check TDS inputs" },
          { label: "Blowdown flow", value: "Invalid", sub: "Check TDS inputs" },
          { label: "Feedwater flow", value: "Invalid", sub: "Check TDS inputs" },
          { label: "Heat loss", value: "Invalid", sub: "Check TDS inputs" },
        ],
        svg: `<svg viewBox="0 0 460 110"><text x="20" y="55" font-size="13" fill="#a62626" font-family="IBM Plex Sans, sans-serif">Boiler TDS ceiling must exceed incoming feedwater TDS.</text></svg>`,
        caption: "Invalid TDS limits.",
      };
    }

    const bdRatio = inputs.fwTds / (inputs.maxTds - inputs.fwTds);
    const bdPct = bdRatio * 100;
    const bdKgh = steamKgh * bdRatio;
    const fwKgh = steamKgh + bdKgh;
    const coc = inputs.maxTds / inputs.fwTds;
    const props = steamTempFromBarAbs(pAbs);
    const hfFw = 4.186 * fwTempC;
    const lossKw = (bdKgh / 3600) * Math.max(props.hf - hfFw, 0);
    const steamDutyKw = (steamKgh / 3600) * Math.max(props.hg - hfFw, 1);
    const effPenaltyPct = (lossKw / (steamDutyKw + lossKw)) * 100;

    let statusText = "Required continuous blowdown is " + fmt(bdPct, 2) + "% of steam (" + fmt(coc, 1) + " cycles), losing " + fmt(lossKw, 1) + " kW.";
    let statusClass = "";
    if (bdPct > 6.0) {
      statusText = "High blowdown rate (" + fmt(bdPct, 1) + "% > 6%): evaluate condensate return upgrade or blowdown heat recovery.";
      statusClass = "is-warn";
    }

    const barW = Math.round(clamp(bdPct / 12, 0.05, 1.0) * 320);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Boiler blowdown percentage and thermal heat loss">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Continuous Blowdown % of Steam Export</text>
        <rect x="60" y="42" width="320" height="30" rx="4" fill="#edf2f7" stroke="#b6c6d8"/>
        <rect x="60" y="42" width="${barW}" height="30" rx="4" fill="${bdPct > 6 ? "#945200" : "#164e9f"}"/>
        <text x="60" y="96" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Cycles of Conc: ${fmt(coc, 1)}x | Drum hf = ${fmt(props.hf, 0)} kJ/kg</text>
        <text x="60" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Blowdown loss: ${fmt(lossKw, 1)} kW (${fmt(effPenaltyPct, 2)}% fuel penalty)</text>
        <text x="60" y="140" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">75% heat recovery potential: ${fmt(lossKw * 0.75, 1)} kW</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Blowdown % of steam", value: fmt(bdPct, 2) + "%", sub: fmt(coc, 1) + " cycles of concentration" },
        { label: "Blowdown mass flow", value: isUS ? fmt(bdKgh * 2.20462, 0) + " lb/h" : fmt(bdKgh, 0) + " kg/h", sub: "Continuous surface skim" },
        { label: "Total feedwater flow", value: isUS ? fmt(fwKgh * 2.20462, 0) + " lb/h" : fmt(fwKgh, 0) + " kg/h", sub: "Steam + blowdown" },
        { label: "Blowdown heat loss", value: fmt(lossKw, 1) + " kW", sub: fmt(effPenaltyPct, 2) + "% efficiency penalty" },
      ],
      svg,
      caption: "Steady-state TDS balance and continuous sensible blowdown energy loss.",
    };
  }

  /* 18. Steam Trap Condensate Load & Sizing */
  function calcSteamTrapLoad(inputs) {
    const isUS = inputs.unit === "us";
    const dutyKw = isUS ? inputs.dutyKw * 293.071 : inputs.dutyKw;
    const pSteamG = isUS ? inputs.pSteam / 14.50377 : inputs.pSteam;
    const pBackG = isUS ? inputs.pBack / 14.50377 : inputs.pBack;
    const sf = Number(inputs.trapType);
    const props = steamTempFromBarAbs(pSteamG + 1.01325);

    const opKgh = (dutyKw * 3600) / Math.max(props.hfg, 1);
    const sizeKgh = opKgh * sf;
    const dpBar = pSteamG - pBackG;
    const dpPsi = dpBar * 14.50377;

    let statusText = "Select a trap rated for >= " + (isUS ? fmt(sizeKgh * 2.20462, 0) + " lb/h" : fmt(sizeKgh, 0) + " kg/h") + " at " + (isUS ? fmt(dpPsi, 1) + " psi" : fmt(dpBar, 1) + " bar") + " differential.";
    let statusClass = "";
    if (dpBar <= 0) {
      statusText = "Condensate stall warning (dP <= 0)! Standard traps cannot discharge; install a mechanical pump-trap (APT).";
      statusClass = "is-danger";
    } else if (dpBar < 0.5) {
      statusText = "Very low differential pressure (< 0.5 bar): verify modulating coil part-load stall risk.";
      statusClass = "is-warn";
    }

    const wOp = Math.round((1 / sf) * 300);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Steam trap operating load versus safety-factored sizing capacity">
        <text x="20" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Operating Load vs Factored Trap Capacity (${fmt(sf, 1)}x SF)</text>
        <rect x="20" y="42" width="${wOp}" height="24" rx="3" fill="#164e9f"/>
        <text x="${28 + wOp}" y="58" font-size="11" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">Running: ${isUS ? fmt(opKgh * 2.20462, 0) + " lb/h" : fmt(opKgh, 0) + " kg/h"}</text>
        <rect x="20" y="76" width="300" height="24" rx="3" fill="${dpBar <= 0 ? "#a62626" : "#126b46"}"/>
        <text x="328" y="92" font-size="11" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${isUS ? fmt(sizeKgh * 2.20462, 0) + " lb/h" : fmt(sizeKgh, 0) + " kg/h"}</text>
        <text x="20" y="130" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Available dP = ${isUS ? fmt(dpPsi, 1) + " psi" : fmt(dpBar, 2) + " bar"} | hfg = ${fmt(props.hfg, 0)} kJ/kg | Tsat = ${fmt(props.tempC, 1)} C</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Running condensate load", value: isUS ? fmt(opKgh * 2.20462, 0) + " lb/h" : fmt(opKgh, 0) + " kg/h", sub: "Steady full-load rate" },
        { label: "Factored sizing capacity", value: isUS ? fmt(sizeKgh * 2.20462, 0) + " lb/h" : fmt(sizeKgh, 0) + " kg/h", sub: "Safety factor " + fmt(sf, 1) + "x" },
        { label: "Available trap dP", value: isUS ? fmt(dpPsi, 1) + " psi" : fmt(dpBar, 2) + " bar", sub: dpBar <= 0 ? "STALL CONDITION" : "Positive drainage" },
        { label: "Minimum trap PMO", value: isUS ? fmt((pSteamG + 1) * 14.50377, 0) + " psig" : fmt(pSteamG + 1, 1) + " barg", sub: "Exceeds max inlet pressure" },
      ],
      svg,
      caption: "Condensate sizing capacity including warm-up safety factor and available trap differential pressure.",
    };
  }

  /* 19. Heat Exchanger Fouling Factor & Overdesign Area */
  function calcFoulingFactor(inputs) {
    const isUS = inputs.unit === "us";
    const uClean = isUS ? inputs.uClean * 5.678263 : inputs.uClean;
    const rfHot = isUS ? inputs.rfHot * 0.17611 : inputs.rfHot;
    const rfCold = isUS ? inputs.rfCold * 0.17611 : inputs.rfCold;
    const cleanA = isUS ? inputs.cleanArea * 0.092903 : inputs.cleanArea;

    const rClean = 1 / Math.max(uClean, 1);
    const rfTotal = rfHot + rfCold;
    const rTotal = rClean + rfTotal;
    const uFouled = 1 / rTotal;
    const foulShare = (rfTotal / rTotal) * 100;
    const overdesignPct = (uClean / uFouled - 1) * 100;
    const fouledA = cleanA * (uClean / uFouled);

    let statusText = "Fouling consumes " + fmt(foulShare, 1) + "% of total thermal resistance, requiring " + fmt(overdesignPct, 1) + "% extra surface area.";
    let statusClass = "";
    if (overdesignPct > 65) {
      statusText = "High fouling area penalty (+" + fmt(overdesignPct, 1) + "%): check if TEMA fouling factors are overly conservative for this U-value.";
      statusClass = "is-warn";
    }

    const wClean = Math.round((rClean / rTotal) * 340);
    const wHot = Math.round((rfHot / rTotal) * 340);
    const wCold = Math.max(4, 340 - wClean - wHot);

    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Thermal resistance breakdown clean versus fouling layers">
        <text x="20" y="26" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Series Thermal Resistance Breakdown (1 / U_fouled)</text>
        <rect x="20" y="40" width="${wClean}" height="32" fill="#126b46"/>
        <rect x="${20 + wClean}" y="40" width="${wHot}" height="32" fill="#945200"/>
        <rect x="${20 + wClean + wHot}" y="40" width="${wCold}" height="32" fill="#a62626"/>
        <text x="20" y="96" font-size="11" fill="#126b46" font-family="IBM Plex Mono, monospace">Clean Film+Wall: ${fmt((rClean / rTotal) * 100, 1)}%</text>
        <text x="210" y="96" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">Total Fouling: ${fmt(foulShare, 1)}%</text>
        <text x="20" y="122" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">U_clean = ${fmt(isUS ? inputs.uClean : uClean, 0)} -> U_fouled = ${fmt(isUS ? uFouled / 5.678263 : uFouled, 0)} ${isUS ? "BTU/h-ft2-F" : "W/m2-K"}</text>
        <text x="20" y="144" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Surface Area: ${fmt(isUS ? inputs.cleanArea : cleanA, 1)} -> ${fmt(isUS ? fouledA / 0.092903 : fouledA, 1)} ${isUS ? "ft2" : "m2"} (+${fmt(overdesignPct, 1)}%)</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Fouled U-value", value: isUS ? fmt(uFouled / 5.678263, 1) + " BTU/h·ft2·F" : fmt(uFouled, 0) + " W/(m2·K)", sub: fmt((1 - uFouled / uClean) * 100, 1) + "% drop vs clean" },
        { label: "Area overdesign penalty", value: "+" + fmt(overdesignPct, 1) + "%", sub: "Target typically 15 to 35%" },
        { label: "Required fouled area", value: isUS ? fmt(fouledA / 0.092903, 1) + " ft2" : fmt(fouledA, 1) + " m2", sub: "From " + fmt(inputs.cleanArea, 1) + (isUS ? " ft2" : " m2") + " clean" },
        { label: "Fouling resistance share", value: fmt(foulShare, 1) + "%", sub: "Rf_tot = " + fmt(rfTotal * 1000, 3) + "e-3 m2·K/W" },
      ],
      svg,
      caption: "Series thermal resistance share showing how much heat transfer is impeded by inside and outside fouling layers.",
    };
  }

  /* 20. Pipe Thermal Expansion */
  function calcPipeExpansion(inputs) {
    const isUS = inputs.unit === "us";
    const alphas = { cs: 12.3e-6, ss304: 17.0e-6, ss316: 16.5e-6, cu: 17.0e-6, pvc: 54.0e-6, cpvc: 68.0e-6, hdpe: 160.0e-6 };
    const alpha = alphas[inputs.material] || 12.3e-6;
    const lenM = isUS ? inputs.length * 0.3048 : inputs.length;
    const t1C = isUS ? (inputs.tInstall - 32) * (5 / 9) : inputs.tInstall;
    const t2C = isUS ? (inputs.tOper - 32) * (5 / 9) : inputs.tOper;
    const odMm = isUS ? inputs.pipeOd * 25.4 : inputs.pipeOd;
    const dtC = t2C - t1C;

    const dlMm = alpha * (lenM * 1000) * dtC;
    const dlIn = dlMm / 25.4;
    const per100mMm = alpha * 100000 * dtC;
    const isPlastic = inputs.material === "pvc" || inputs.material === "cpvc" || inputs.material === "hdpe";
    const legM = (isPlastic ? 0.08 : 0.145) * Math.sqrt(odMm * Math.abs(dlMm));
    const legFt = legM * 3.28084;

    let statusText = (dtC >= 0 ? "Linear expansion: +" : "Thermal contraction: ") + (isUS ? fmt(dlIn, 2) + " in" : fmt(dlMm, 1) + " mm") + " over " + fmt(inputs.length, 0) + (isUS ? " ft." : " m.");
    let statusClass = "";
    if (Math.abs(dlMm) > 50) {
      statusText += " Significant movement (> 50 mm): verify L-bend/U-loop flexibility and pipe shoe length.";
      statusClass = "is-warn";
    }
    if (isPlastic && t2C > (inputs.material === "cpvc" ? 85 : 55)) {
      statusText = "Temperature warning: " + fmt(t2C, 0) + " C approaches or exceeds standard " + inputs.material.toUpperCase() + " pressure-derating ceiling!";
      statusClass = "is-danger";
    }

    const growPx = Math.round(clamp(Math.abs(dlMm) / 180, 0.08, 1.0) * 110);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Pipe linear thermal growth between anchor and moving guide">
        <rect x="28" y="34" width="12" height="58" fill="#0f1d2e"/>
        <rect x="40" y="50" width="260" height="26" fill="#edf2f7" stroke="#0f1d2e" stroke-width="2"/>
        <rect x="300" y="50" width="${growPx}" height="26" fill="${dtC >= 0 ? "#dce8f8" : "#fdecec"}" stroke="${dtC >= 0 ? "#164e9f" : "#a62626"}" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="24" y="24" font-size="11" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Fixed Anchor</text>
        <text x="300" y="24" font-size="11" fill="#164e9f" font-family="IBM Plex Mono, monospace">dL = ${dtC >= 0 ? "+" : ""}${isUS ? fmt(dlIn, 2) + " in" : fmt(dlMm, 1) + " mm"}</text>
        <text x="28" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">dT = ${fmt(isUS ? dtC * 1.8 : dtC, 1)} ${isUS ? "F" : "C"} | alpha = ${fmt(alpha * 1e6, 1)}e-6 /C</text>
        <text x="28" y="140" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Rate: ${fmt(per100mMm, 1)} mm per 100 m | Est. L-bend leg: ${isUS ? fmt(legFt, 1) + " ft" : fmt(legM, 1) + " m"}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Total linear growth (dL)", value: (dlMm >= 0 ? "+" : "") + (isUS ? fmt(dlIn, 2) + " in" : fmt(dlMm, 1) + " mm"), sub: isUS ? fmt(dlMm, 1) + " mm" : fmt(dlIn, 2) + " in" },
        { label: "Expansion rate", value: fmt(per100mMm, 1) + " mm/100m", sub: "alpha = " + fmt(alpha * 1e6, 1) + " x 10^-6 /C" },
        { label: "Temperature swing (dT)", value: fmt(isUS ? dtC * 1.8 : dtC, 1) + (isUS ? " F" : " C"), sub: fmt(t1C, 0) + " C -> " + fmt(t2C, 0) + " C" },
        { label: "Preliminary L-bend leg", value: isUS ? fmt(legFt, 1) + " ft" : fmt(legM, 1) + " m", sub: "Guided cantilever screening" },
      ],
      svg,
      caption: "Linear thermal growth between a fixed anchor and free moving end with ASME B31.3 leg screening.",
    };
  }

  /* 21. Pump Affinity Laws */
  function calcPumpAffinity(inputs) {
    const isUS = inputs.unit === "us";
    const r = inputs.val2 / Math.max(inputs.val1, 0.01);
    const q2 = inputs.q1 * r;
    const h2 = inputs.h1 * r * r;
    const p2 = inputs.p1 * r * r * r;
    const p1Kw = isUS ? inputs.p1 * 0.7457 : inputs.p1;
    const p2Kw = isUS ? p2 * 0.7457 : p2;
    const savedKw = p1Kw - p2Kw;
    const savedKwh = savedKw * inputs.hours;

    let statusText = "At ratio " + fmt(r * 100, 1) + "%, flow scales to " + fmt(q2, 1) + ", head to " + fmt(h2, 1) + ", and shaft power changes by " + (savedKw >= 0 ? "-" : "+") + fmt(Math.abs((1 - r * r * r) * 100), 1) + "%.";
    let statusClass = "";
    if (inputs.mode === "impeller" && r < 0.8) {
      statusText = "Large impeller trim (" + fmt(r * 100, 1) + "% < 80%): check manufacturer minimum cut diameter for efficiency loss.";
      statusClass = "is-warn";
    } else if (r > 1.05) {
      statusText = "Speed/diameter increase (" + fmt(r * 100, 1) + "%): shaft power surges +" + fmt((r * r * r - 1) * 100, 1) + "%! Verify motor overload rating.";
      statusClass = "is-danger";
    }

    const maxP = Math.max(p1Kw, p2Kw, 0.1);
    const w1 = Math.round((p1Kw / maxP) * 250);
    const w2 = Math.round((p2Kw / maxP) * 250);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Pump shaft power before and after affinity law adjustment">
        <text x="16" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Original P1</text>
        <rect x="115" y="18" width="${w1}" height="24" rx="3" fill="#425466"/>
        <text x="${123 + w1}" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(inputs.p1, 2)} ${isUS ? "BHP" : "kW"}</text>
        <text x="16" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">New P2</text>
        <rect x="115" y="60" width="${Math.max(w2, 6)}" height="24" rx="3" fill="${r > 1 ? "#a62626" : "#126b46"}"/>
        <text x="${123 + Math.max(w2, 6)}" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(p2, 2)} ${isUS ? "BHP" : "kW"}</text>
        <text x="16" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Ratio r = ${fmt(r, 3)} | Q2 = ${fmt(q2, 1)} ${isUS ? "GPM" : "m3/h"} | H2 = ${fmt(h2, 1)} ${isUS ? "ft" : "m"}</text>
        <text x="16" y="140" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Annual energy delta: ${savedKwh >= 0 ? "-" : "+"}${fmt(Math.abs(savedKwh), 0)} kWh/yr</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "New flow rate (Q2)", value: fmt(q2, 1) + (isUS ? " GPM" : " m3/h"), sub: fmt(r * 100, 1) + "% of original" },
        { label: "New total head (H2)", value: fmt(h2, 1) + (isUS ? " ft" : " m"), sub: fmt(r * r * 100, 1) + "% of original" },
        { label: "New shaft power (P2)", value: fmt(p2, 2) + (isUS ? " BHP" : " kW"), sub: fmt(r * r * r * 100, 1) + "% of original" },
        { label: "Annual energy change", value: (savedKwh >= 0 ? "-" : "+") + fmt(Math.abs(savedKwh), 0) + " kWh", sub: "Delta " + fmt(Math.abs(savedKw), 2) + " kW x " + fmt(inputs.hours, 0) + " h" },
      ],
      svg,
      caption: "Ideal affinity-law scaling (friction-dominated loop without static elevation offset).",
    };
  }

  /* 22. HVAC Air Duct Friction & Huebscher Equivalent Diameter */
  function calcHvacDuct(inputs) {
    const isUS = inputs.unit === "us";
    const qM3s = isUS ? inputs.airflow * 0.0004719474 : inputs.airflow / 3600;
    const wMm = isUS ? inputs.width * 25.4 : inputs.width;
    const hMm = isUS ? inputs.height * 25.4 : inputs.height;
    const lenM = isUS ? inputs.length * 0.3048 : inputs.length;

    let dEqMm, areaM2, aspect;
    if (inputs.shape === "round") {
      dEqMm = wMm;
      areaM2 = (Math.PI * (wMm / 1000) * (wMm / 1000)) / 4;
      aspect = 1.0;
    } else {
      dEqMm = (1.3 * Math.pow(wMm * hMm, 0.625)) / Math.pow(wMm + hMm, 0.25);
      areaM2 = (wMm / 1000) * (hMm / 1000);
      aspect = Math.max(wMm, hMm) / Math.max(Math.min(wMm, hMm), 1);
    }

    const dEqM = dEqMm / 1000;
    const velActual = qM3s / areaM2;
    const velEq = qM3s / ((Math.PI * dEqM * dEqM) / 4);
    const rho = 1.204;
    const nu = 1.51e-5;
    const re = (velEq * dEqM) / nu;
    const epsM = 0.00009; // galvanized steel
    const f = re < 2300 ? 64 / Math.max(re, 1) : 0.25 / Math.pow(Math.log10(epsM / (3.7 * dEqM) + 5.74 / Math.pow(re, 0.9)), 2);
    const paPerM = f * (1 / dEqM) * 0.5 * rho * velEq * velEq;
    const inWgPer100ft = paPerM * 0.12237;
    const totalPa = paPerM * lenM;
    const totalInWg = totalPa / 249.089;
    const fpm = velActual * 196.85;

    let statusText = "Friction rate " + (isUS ? fmt(inWgPer100ft, 3) + " inWG/100ft" : fmt(paPerM, 2) + " Pa/m") + " and velocity " + (isUS ? fmt(fpm, 0) + " fpm" : fmt(velActual, 2) + " m/s") + " align with ASHRAE duct design.";
    let statusClass = "";
    if (aspect > 4.0) {
      statusText = "High rectangular aspect ratio (" + fmt(aspect, 1) + ":1 > 4:1): excess sheet metal and friction penalty.";
      statusClass = "is-warn";
    } else if (paPerM > 1.5 || velActual > 10.0) {
      statusText = "Elevated friction (> 1.5 Pa/m) or velocity (> 10 m/s): watch acoustic noise in occupied spaces.";
      statusClass = "is-warn";
    }

    const barW = Math.round(clamp(paPerM / 2.5, 0.06, 1.0) * 320);
    const limX = Math.round(60 + (1.0 / 2.5) * 320);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="HVAC duct friction gradient versus 1.0 Pa per meter ASHRAE guideline">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Duct Friction Rate vs 1.0 Pa/m (0.12 inWG/100ft) Target</text>
        <rect x="60" y="42" width="320" height="30" rx="4" fill="#edf2f7" stroke="#b6c6d8"/>
        <rect x="60" y="42" width="${barW}" height="30" rx="4" fill="${paPerM > 1.5 ? "#945200" : "#164e9f"}"/>
        <line x1="${limX}" y1="34" x2="${limX}" y2="82" stroke="#126b46" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="${limX - 24}" y="98" font-size="11" fill="#126b46" font-family="IBM Plex Mono, monospace">1.0 Pa/m</text>
        <text x="60" y="124" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">D_eq = ${isUS ? fmt(dEqMm / 25.4, 1) + " in" : fmt(dEqMm, 1) + " mm"} | Aspect = ${fmt(aspect, 2)}:1</text>
        <text x="60" y="144" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Actual vel = ${isUS ? fmt(fpm, 0) + " fpm" : fmt(velActual, 2) + " m/s"} | Total dP = ${isUS ? fmt(totalInWg, 3) + " inWG" : fmt(totalPa, 1) + " Pa"}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Friction pressure rate", value: isUS ? fmt(inWgPer100ft, 3) + " inWG/100ft" : fmt(paPerM, 2) + " Pa/m", sub: isUS ? fmt(paPerM, 2) + " Pa/m" : fmt(inWgPer100ft, 3) + " inWG/100ft" },
        { label: "Mean air velocity", value: isUS ? fmt(fpm, 0) + " fpm" : fmt(velActual, 2) + " m/s", sub: isUS ? fmt(velActual, 2) + " m/s" : fmt(fpm, 0) + " fpm" },
        { label: "Equivalent round dia", value: isUS ? fmt(dEqMm / 25.4, 1) + " in" : fmt(dEqMm, 1) + " mm", sub: "Aspect ratio " + fmt(aspect, 2) + ":1" },
        { label: "Total run friction drop", value: isUS ? fmt(totalInWg, 3) + " inWG" : fmt(totalPa, 1) + " Pa", sub: "Over " + fmt(inputs.length, 0) + (isUS ? " ft" : " m") + " straight duct" },
      ],
      svg,
      caption: "Galvanized sheet-metal duct friction using Huebscher equivalent diameter and Darcy-Weisbach.",
    };
  }

  /* 23. Motor Starting Voltage Dip */
  function calcMotorStartDip(inputs) {
    const sSc = inputs.txKva / (inputs.txZ / 100);
    const sMotorRated = inputs.motorKw / (0.93 * 0.86); // ~1.25 kVA per kW
    const sDol = sMotorRated * inputs.lrcMult;
    const factors = { dol: 1.0, yd: 0.333, soft: 3.5 / Math.max(inputs.lrcMult, 1), auto80: 0.64, vfd: 1.2 / Math.max(inputs.lrcMult, 1) };
    const mult = factors[inputs.starter] || 1.0;
    const sEff = sDol * mult;
    const dipPct = (sEff / (sSc + sEff)) * 100;
    const busVpct = 100 - dipPct;
    const torquePct = Math.pow(busVpct / 100, 2) * (inputs.starter === "yd" ? 33.3 : inputs.starter === "auto80" ? 64 : inputs.starter === "vfd" ? 120 : inputs.starter === "soft" ? Math.min(100, mult * mult * 100) : 100);

    let statusText = "Bus voltage dip is " + fmt(dipPct, 2) + "% (within 10% IEEE/IEC standard industrial guideline).";
    let statusClass = "";
    if (dipPct > 15) {
      statusText = "Severe bus voltage dip (" + fmt(dipPct, 1) + "% > 15%): risk of contactor dropout and motor stall. Use Soft Starter or VFD.";
      statusClass = "is-danger";
    } else if (dipPct > 10) {
      statusText = "Elevated voltage dip (" + fmt(dipPct, 1) + "%): exceeds 10% frequent-start limit; check sensitive MCC loads.";
      statusClass = "is-warn";
    }

    const barW = Math.round(clamp(dipPct / 20, 0.05, 1.0) * 320);
    const lim10 = Math.round(60 + (10 / 20) * 320);
    const lim15 = Math.round(60 + (15 / 20) * 320);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Transformer bus voltage dip during motor startup">
        <text x="60" y="28" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">MCC Bus Voltage Dip vs 10% / 15% IEEE Guidelines</text>
        <rect x="60" y="42" width="320" height="30" rx="4" fill="#edf2f7" stroke="#b6c6d8"/>
        <rect x="60" y="42" width="${barW}" height="30" rx="4" fill="${dipPct > 15 ? "#a62626" : dipPct > 10 ? "#945200" : "#126b46"}"/>
        <line x1="${lim10}" y1="34" x2="${lim10}" y2="82" stroke="#945200" stroke-width="2" stroke-dasharray="4 3"/>
        <line x1="${lim15}" y1="34" x2="${lim15}" y2="82" stroke="#a62626" stroke-width="2" stroke-dasharray="4 3"/>
        <text x="${lim10 - 14}" y="98" font-size="11" fill="#945200" font-family="IBM Plex Mono, monospace">10%</text>
        <text x="${lim15 - 14}" y="98" font-size="11" fill="#a62626" font-family="IBM Plex Mono, monospace">15%</text>
        <text x="60" y="124" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Tx S_sc = ${fmt(sSc, 0)} kVA | Starting kVA = ${fmt(sEff, 0)} kVA</text>
        <text x="60" y="144" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Retained bus V = ${fmt(busVpct, 1)}% | Est. start torque ~${fmt(torquePct, 0)}% DOL</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Bus voltage dip", value: fmt(dipPct, 2) + "%", sub: "Retained bus V = " + fmt(busVpct, 1) + "%" },
        { label: "Effective starting kVA", value: fmt(sEff, 0) + " kVA", sub: "DOL baseline " + fmt(sDol, 0) + " kVA" },
        { label: "Transformer fault kVA", value: fmt(sSc, 0) + " kVA", sub: fmt(inputs.txKva, 0) + " kVA @ " + fmt(inputs.txZ, 1) + "% Z" },
        { label: "Relative starting torque", value: "~" + fmt(torquePct, 0) + "%", sub: "Of rated DOL torque" },
      ],
      svg,
      caption: "Substation transformer voltage divider dip benchmarked against IEEE 399 starting thresholds.",
    };
  }

  /* 24. Power Factor Correction Capacitor Bank */
  function calcCapacitorPf(inputs) {
    const p = inputs.realKw;
    const pf1 = clamp(inputs.pf1, 0.4, 0.99);
    const pf2 = clamp(inputs.pf2, 0.5, 0.995);

    if (pf2 <= pf1) {
      return {
        statusText: "Target power factor PF2 must be higher than existing power factor PF1.",
        statusClass: "is-warn",
        metrics: [
          { label: "Required capacitor", value: "0 kVAR", sub: "Already at target" },
          { label: "Demand kVA saved", value: "0 kVA", sub: "PF2 <= PF1" },
          { label: "Line current drop", value: "0%", sub: "No change" },
          { label: "Copper loss drop", value: "0%", sub: "No change" },
        ],
        svg: `<svg viewBox="0 0 460 110"><text x="20" y="55" font-size="13" fill="#945200" font-family="IBM Plex Sans, sans-serif">Target power factor must exceed existing power factor.</text></svg>`,
        caption: "No reactive compensation required.",
      };
    }

    const q1 = p * Math.tan(Math.acos(pf1));
    const q2 = p * Math.tan(Math.acos(pf2));
    const qc = q1 - q2;
    const s1 = p / pf1;
    const s2 = p / pf2;
    const i1 = (s1 * 1000) / (Math.sqrt(3) * inputs.voltage);
    const i2 = (s2 * 1000) / (Math.sqrt(3) * inputs.voltage);
    const iDropPct = (1 - pf1 / pf2) * 100;
    const lossDropPct = (1 - Math.pow(pf1 / pf2, 2)) * 100;

    const statusText = "Install " + fmt(qc, 1) + " kVAR to free " + fmt(s1 - s2, 1) + " kVA of transformer capacity and cut upstream cable losses by " + fmt(lossDropPct, 1) + "%.";
    const wS1 = 260;
    const wS2 = Math.round((s2 / s1) * 260);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Apparent power kVA before and after capacitor bank installation">
        <text x="16" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Before (${fmt(pf1, 2)})</text>
        <rect x="125" y="18" width="${wS1}" height="24" rx="3" fill="#945200"/>
        <text x="${133 + wS1}" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(s1, 0)} kVA</text>
        <text x="16" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">After (${fmt(pf2, 2)})</text>
        <rect x="125" y="60" width="${wS2}" height="24" rx="3" fill="#126b46"/>
        <text x="${133 + wS2}" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt(s2, 0)} kVA</text>
        <text x="16" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Required Qc = ${fmt(qc, 1)} kVAR (Q1 ${fmt(q1, 0)} -> Q2 ${fmt(q2, 0)} kVAR)</text>
        <text x="16" y="140" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Line Current: ${fmt(i1, 0)} A -> ${fmt(i2, 0)} A (-${fmt(iDropPct, 1)}%)</text>
      </svg>`;

    return {
      statusText,
      statusClass: pf2 > 0.98 ? "is-warn" : "",
      metrics: [
        { label: "Required capacitor bank", value: fmt(qc, 1) + " kVAR", sub: fmt(qc / p, 3) + " kVAR per kW" },
        { label: "Transformer kVA freed", value: fmt(s1 - s2, 1) + " kVA", sub: fmt(s1, 0) + " -> " + fmt(s2, 0) + " kVA" },
        { label: "Line current reduction", value: "-" + fmt(iDropPct, 1) + "%", sub: fmt(i1, 0) + " A -> " + fmt(i2, 0) + " A" },
        { label: "Feeder I2R loss drop", value: "-" + fmt(lossDropPct, 1) + "%", sub: "Upstream copper heat savings" },
      ],
      svg,
      caption: "Apparent kVA demand relief and line current reduction via local reactive power compensation.",
    };
  }

  /* 25. Glycol-Water Thermal Derating */
  function calcGlycolWater(inputs) {
    const isUS = inputs.unit === "us";
    const c = clamp(inputs.conc, 0, 60);
    // ASHRAE 10 C reference anchor tables: [vol%, freezeC, rho kg/m3, cp kJ/kgK]
    const egTable = [
      [0, 0.0, 999.7, 4.192], [10, -3.5, 1014, 4.06], [20, -8.5, 1028, 3.91], [30, -15.0, 1044, 3.71],
      [40, -24.0, 1059, 3.49], [50, -36.5, 1073, 3.26], [60, -51.0, 1085, 3.02],
    ];
    const pgTable = [
      [0, 0.0, 999.7, 4.192], [10, -3.0, 1011, 4.10], [20, -7.5, 1022, 3.99], [30, -13.0, 1032, 3.85],
      [40, -21.5, 1041, 3.68], [50, -33.5, 1048, 3.47], [60, -48.0, 1054, 3.22],
    ];
    const tbl = inputs.glycolType === "eg" ? egTable : pgTable;
    let freezeC = 0, rho = 999.7, cp = 4.192;
    for (let i = 0; i < tbl.length - 1; i++) {
      const a = tbl[i], b = tbl[i + 1];
      if (c >= a[0] && c <= b[0]) {
        const t = (c - a[0]) / (b[0] - a[0]);
        freezeC = a[1] + t * (b[1] - a[1]);
        rho = a[2] + t * (b[2] - a[2]);
        cp = a[3] + t * (b[3] - a[3]);
        break;
      }
    }

    const fFlow = (999.7 * 4.192) / (rho * cp);
    const reqFlow = inputs.waterFlow * fFlow;
    const qWaterM3h = isUS ? inputs.waterFlow * 0.2271247 : inputs.waterFlow;
    const dtC = isUS ? inputs.deltaT / 1.8 : inputs.deltaT;
    const dutyKw = (qWaterM3h / 3600) * 999.7 * 4.192 * dtC;
    const freezeF = freezeC * 1.8 + 32;

    let statusText = fmt(c, 0) + "% " + (inputs.glycolType === "eg" ? "Ethylene" : "Propylene") + " Glycol protects down to " + (isUS ? fmt(freezeF, 1) + " F" : fmt(freezeC, 1) + " C") + " and requires +" + fmt((fFlow - 1) * 100, 1) + "% extra flow.";
    let statusClass = "";
    if (c > 0 && c < 20) {
      statusText = "Low concentration (" + fmt(c, 0) + "% < 20%): risk of bacterial growth and depleted corrosion inhibitors. Raise to >= 25% or use pure water.";
      statusClass = "is-warn";
    } else if (c > 50) {
      statusText = "High concentration (" + fmt(c, 0) + "% > 50%): steep viscosity & pumping penalty; verify if lower % meets local burst limit.";
      statusClass = "is-warn";
    }

    const wWater = 250;
    const wMix = Math.round((1 / fFlow) * 250);
    const svg = `
      <svg viewBox="0 0 460 155" role="img" aria-label="Volumetric heat capacity comparison pure water versus glycol mixture">
        <text x="16" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">Pure Water</text>
        <rect x="125" y="18" width="${wWater}" height="24" rx="3" fill="#164e9f"/>
        <text x="${133 + wWater}" y="34" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">100%</text>
        <text x="16" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Sans, sans-serif" font-weight="600">${fmt(c, 0)}% ${inputs.glycolType.toUpperCase()} Mix</text>
        <rect x="125" y="60" width="${wMix}" height="24" rx="3" fill="#126b46"/>
        <text x="${133 + wMix}" y="76" font-size="12" fill="#0f1d2e" font-family="IBM Plex Mono, monospace">${fmt((1 / fFlow) * 100, 1)}%</text>
        <text x="16" y="118" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Freeze Pt: ${isUS ? fmt(freezeF, 1) + " F" : fmt(freezeC, 1) + " C"} | rho = ${fmt(rho, 0)} kg/m3 | Cp = ${fmt(cp, 2)} kJ/kg-K</text>
        <text x="16" y="140" font-size="12" fill="#425466" font-family="IBM Plex Mono, monospace">Loop Duty: ${fmt(dutyKw, 1)} kW -> Required Flow: ${fmt(reqFlow, 1)} ${isUS ? "GPM" : "m3/h"}</text>
      </svg>`;

    return {
      statusText,
      statusClass,
      metrics: [
        { label: "Freeze point", value: isUS ? fmt(freezeF, 1) + " F" : fmt(freezeC, 1) + " C", sub: isUS ? fmt(freezeC, 1) + " C" : fmt(freezeF, 1) + " F" },
        { label: "Required glycol flow", value: fmt(reqFlow, 1) + (isUS ? " GPM" : " m3/h"), sub: "+" + fmt((fFlow - 1) * 100, 1) + "% vs pure water" },
        { label: "Specific heat (Cp)", value: fmt(cp, 2) + " kJ/(kg·K)", sub: "Density " + fmt(rho, 0) + " kg/m3" },
        { label: "Preserved thermal duty", value: fmt(dutyKw, 1) + " kW", sub: "At dT = " + fmt(inputs.deltaT, 1) + (isUS ? " F" : " C") },
      ],
      svg,
      caption: "Volumetric heat carrying capacity (rho x Cp) of glycol mixture compared with pure water at 10 C.",
    };
  }

  const ENGINE_MAP = {
    "pipe-pressure-drop": calcPipePressureDrop,
    "pump-power-efficiency": calcPumpPower,
    "heat-exchanger-lmtd": calcHeatExchangerLmtd,
    "three-phase-motor-power": calcThreePhaseMotor,
    "saturated-steam-properties": calcSaturatedSteam,
    "control-valve-cv": calcControlValveCv,
    "orifice-plate-flow": calcOrificePlate,
    "compressed-air-pipe": calcCompressedAirPipe,
    "horizontal-tank-volume": calcHorizontalTank,
    "steam-pipe-sizing": calcSteamPipeSizing,
    "boiler-efficiency-indirect": calcBoilerEfficiency,
    "cooling-tower-performance": calcCoolingTower,
    "npsh-available": calcNpshAvailable,
    "fan-blower-power": calcFanBlowerPower,
    "cable-voltage-drop": calcCableVoltageDrop,
    "flash-steam-recovery": calcFlashSteam,
    "boiler-blowdown-rate": calcBoilerBlowdown,
    "steam-trap-load": calcSteamTrapLoad,
    "plate-heat-exchanger": calcFoulingFactor,
    "pipe-thermal-expansion": calcPipeExpansion,
    "pump-affinity-laws": calcPumpAffinity,
    "hvac-air-duct-friction": calcHvacDuct,
    "motor-starting-voltage-dip": calcMotorStartDip,
    "capacitor-pf-correction": calcCapacitorPf,
    "glycol-water-heat-transfer": calcGlycolWater,
  };

  function initCalculator() {
    const root = document.querySelector("[data-calc-id]");
    if (!root) return;
    const calcId = root.getAttribute("data-calc-id");
    const fn = ENGINE_MAP[calcId];
    if (!fn) return;

    const form = root.querySelector("form");
    const statusEl = root.querySelector("[data-result-status]");
    const gridEl = root.querySelector("[data-results-grid]");
    const svgEl = root.querySelector("[data-svg-container]");
    const capEl = root.querySelector("[data-svg-caption]");
    const resetBtn = root.querySelector("[data-calc-reset]");

    const UNIT_CONVERTERS = {
      "m3/h->GPM": (v) => v * 4.4028675,
      "GPM->m3/h": (v) => v / 4.4028675,
      "mm->in": (v) => v / 25.4,
      "in->mm": (v) => v * 25.4,
      "m->ft": (v) => v * 3.28084,
      "ft->m": (v) => v / 3.28084,
      "kg/m3->lb/ft3": (v) => v / 16.01846,
      "lb/ft3->kg/m3": (v) => v * 16.01846,
      "C->F": (v) => v * 1.8 + 32,
      "F->C": (v) => (v - 32) / 1.8,
      "W/(m2*K)->BTU/(h*ft2*F)": (v) => v / 5.678263,
      "BTU/(h*ft2*F)->W/(m2*K)": (v) => v * 5.678263,
      "m2->ft2": (v) => v / 0.092903,
      "ft2->m2": (v) => v * 0.092903,
      "bar->psi": (v) => v * 14.50377,
      "psi->bar": (v) => v / 14.50377,
      "bar(a)->psia": (v) => v * 14.50377,
      "psia->bar(a)": (v) => v / 14.50377,
      "kg/h->lb/h": (v) => v / 0.453592,
      "lb/h->kg/h": (v) => v * 0.453592,
      "kPa->inH2O": (v) => v / 0.249089,
      "inH2O->kPa": (v) => v * 0.249089,
      "Nm3/h->SCFM": (v) => v / 1.6085,
      "SCFM->Nm3/h": (v) => v * 1.6085,
      "barg->psig": (v) => v * 14.50377,
      "psig->barg": (v) => v / 14.50377,
      "m/s->ft/s": (v) => v * 3.28084,
      "ft/s->m/s": (v) => v / 3.28084,
      "m3/h->CFM": (v) => v * 0.588578,
      "CFM->m3/h": (v) => v / 0.588578,
      "Pa->inWG": (v) => v / 249.089,
      "inWG->Pa": (v) => v * 249.089,
      "kW->MMBtu/h": (v) => v / 293.071,
      "MMBtu/h->kW": (v) => v * 293.071,
      "m2*K/W->h*ft2*F/BTU": (v) => v / 0.17611,
      "h*ft2*F/BTU->m2*K/W": (v) => v * 0.17611,
      "kW->BHP": (v) => v / 0.7457,
      "BHP->kW": (v) => v * 0.7457,
    };

    let activeUnitMode = "si";

    function convertInputsForUnitSwitch(nextUnitMode) {
      if (nextUnitMode === activeUnitMode) return;
      form.querySelectorAll(".field-group").forEach((grp) => {
        const unitEl = grp.querySelector("[data-unit-si]");
        const inp = grp.querySelector('input[type="number"]');
        if (!unitEl || !inp || inp.value === "") return;
        const fromU = activeUnitMode === "us" ? unitEl.getAttribute("data-unit-us") : unitEl.getAttribute("data-unit-si");
        const toU = nextUnitMode === "us" ? unitEl.getAttribute("data-unit-us") : unitEl.getAttribute("data-unit-si");
        const conv = UNIT_CONVERTERS[fromU + "->" + toU];
        if (conv) {
          const val = Number(inp.value);
          if (Number.isFinite(val)) {
            const nextVal = conv(val);
            const decimals = Math.abs(nextVal) >= 100 ? 1 : Math.abs(nextVal) >= 10 ? 2 : 3;
            inp.value = Number(nextVal.toFixed(decimals));
          }
        }
      });
      activeUnitMode = nextUnitMode;
    }

    function updateUnitLabels() {
      const checkedUnit = form.querySelector('input[name="unit"]:checked');
      const unitMode = checkedUnit ? checkedUnit.value : "si";
      convertInputsForUnitSwitch(unitMode);
      form.querySelectorAll(".unit-segmented label").forEach((lbl) => {
        const inp = lbl.querySelector("input");
        lbl.classList.toggle("is-active", inp && inp.checked);
      });
      form.querySelectorAll("[data-unit-si]").forEach((el) => {
        el.textContent = unitMode === "us" ? el.getAttribute("data-unit-us") : el.getAttribute("data-unit-si");
      });
      // Optional mode toggle visibility for 3-phase motor
      const modeSel = form.querySelector('select[name="calcMode"]');
      if (modeSel) {
        const fromAmps = modeSel.value === "from_amps";
        form.querySelectorAll("[data-show-when]").forEach((wrap) => {
          const target = wrap.getAttribute("data-show-when");
          wrap.style.display = (fromAmps && target === "from_amps") || (!fromAmps && target === "from_power") ? "" : "none";
        });
      }
      // Optional shape toggle visibility for HVAC duct height
      const ductSel = form.querySelector('select[name="shape"]');
      if (ductSel) {
        const isRect = ductSel.value === "rect";
        form.querySelectorAll("[data-show-when-duct]").forEach((wrap) => {
          wrap.style.display = isRect ? "" : "none";
        });
      }
    }

    function applyUrlParams() {
      const params = new URLSearchParams(window.location.search);
      if (!Array.from(params.keys()).length) return;
      const unitParam = params.get("unit");
      if (unitParam === "us" || unitParam === "si") {
        const radio = form.querySelector(`input[name="unit"][value="${unitParam}"]`);
        if (radio) {
          radio.checked = true;
          activeUnitMode = unitParam;
        }
      }
      for (const [k, v] of params.entries()) {
        if (k === "unit") continue;
        const field = form.querySelector(`[name="${k}"]`);
        if (field && (field.tagName === "INPUT" || field.tagName === "SELECT")) {
          field.value = v;
        }
      }
    }

    function buildShareUrl() {
      const fd = new FormData(form);
      const params = new URLSearchParams();
      for (const [k, v] of fd.entries()) {
        params.set(k, String(v));
      }
      return window.location.origin + window.location.pathname + "?" + params.toString();
    }

    function readInputs() {
      const data = {};
      const fd = new FormData(form);
      for (const [k, v] of fd.entries()) {
        const num = Number(v);
        data[k] = v !== "" && !Number.isNaN(num) && form.querySelector(`[name="${k}"]`)?.type === "number" ? num : v;
      }
      return data;
    }

    function render() {
      updateUnitLabels();
      const inputs = readInputs();
      const out = fn(inputs);
      statusEl.textContent = out.statusText;
      statusEl.className = "result-status" + (out.statusClass ? " " + out.statusClass : "");
      gridEl.innerHTML = out.metrics
        .map(
          (m) =>
            `<div class="result-metric"><div class="result-metric-label">${m.label}</div><div class="result-metric-value">${m.value}</div><div class="result-metric-sub">${m.sub}</div></div>`
        )
        .join("");
      svgEl.innerHTML = out.svg;
      capEl.textContent = out.caption;
    }

    form.addEventListener("input", render);
    form.addEventListener("change", render);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      render();
    });
    const shareBtn = root.querySelector("[data-calc-share]");
    const printBtn = root.querySelector("[data-calc-print]");
    const shareFeedback = root.querySelector("[data-share-feedback]");

    if (shareBtn) {
      shareBtn.addEventListener("click", function () {
        const url = buildShareUrl();
        try {
          window.history.replaceState(null, "", url);
        } catch (_) {}
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(url).then(
            () => {
              if (shareFeedback) shareFeedback.textContent = "Shareable calculation link copied to clipboard.";
            },
            () => {
              if (shareFeedback) shareFeedback.textContent = "Shareable URL updated in browser address bar.";
            }
          );
        } else if (shareFeedback) {
          shareFeedback.textContent = "Shareable URL updated in browser address bar.";
        }
      });
    }
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        form.reset();
        activeUnitMode = "si";
        try {
          window.history.replaceState(null, "", window.location.pathname);
        } catch (_) {}
        if (shareFeedback) shareFeedback.textContent = "";
        render();
      });
    }
    applyUrlParams();
    render();
  }

  function initDirectoryFilter() {
    const search = document.getElementById("tool-search");
    const cat = document.getElementById("tool-category");
    const items = Array.from(document.querySelectorAll("[data-tool-card]"));
    const countEl = document.getElementById("tool-count");
    if (!search || !cat || items.length === 0) return;

    function applyFilter() {
      const q = search.value.trim().toLowerCase();
      const c = cat.value;
      let visible = 0;
      items.forEach((item) => {
        const text = item.getAttribute("data-search-text") || "";
        const itemCat = item.getAttribute("data-category") || "";
        const ok = (c === "all" || itemCat === c) && (!q || text.includes(q));
        item.style.display = ok ? "" : "none";
        if (ok) visible += 1;
      });
      if (countEl) {
        countEl.textContent = visible + " of " + items.length + " references shown";
      }
    }

    search.addEventListener("input", applyFilter);
    cat.addEventListener("change", applyFilter);
    applyFilter();
  }

  document.addEventListener("DOMContentLoaded", function () {
    initCalculator();
    initDirectoryFilter();
  });

  if (typeof window !== "undefined") {
    window.EngRefCalc = ENGINE_MAP;
  }
})();
