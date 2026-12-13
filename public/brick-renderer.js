const PALETTE = {
  red:         { main: '#E3000B', top: '#FF3B44', left: '#D1000A', right: '#A80007', stroke: '#7A0005', studIn: '#B80008' },
  blue:        { main: '#0055BF', top: '#2E7FF2', left: '#004FB3', right: '#003B87', stroke: '#00285C', studIn: '#003E8F' },
  yellow:      { main: '#FFD500', top: '#FFE552', left: '#F2C800', right: '#C9A200', stroke: '#8F7200', studIn: '#D4AC00' },
  green:       { main: '#008E3C', top: '#1DB95C', left: '#008237', right: '#006329', stroke: '#00451C', studIn: '#006B2D' },
  lime:        { main: '#9ACA3C', top: '#B9E65C', left: '#8EBD34', right: '#6F9623', stroke: '#4D6916', studIn: '#78A322' },
  orange:      { main: '#FF7E14', top: '#FFA04D', left: '#F0720C', right: '#C45900', stroke: '#8A3E00', studIn: '#D16000' },
  white:       { main: '#F4F6F9', top: '#FFFFFF', left: '#E6ECF2', right: '#CBD4DF', stroke: '#97A3B3', studIn: '#D5DCE6' },
  black:       { main: '#252A32', top: '#434B59', left: '#22272E', right: '#14171C', stroke: '#0A0B0E', studIn: '#181C22' },
  cyan:        { main: '#36AEBF', top: '#63D3E3', left: '#2FA1B2', right: '#217B8A', stroke: '#15545E', studIn: '#238896' },
  navy:        { main: '#19355E', top: '#2D5794', left: '#173157', right: '#0F213B', stroke: '#081324', studIn: '#112542' },
  pink:        { main: '#F472B6', top: '#FF9BD0', left: '#E665A8', right: '#BF4987', stroke: '#8C2E60', studIn: '#CC4E90' },
  purple:      { main: '#8438A4', top: '#A85AC9', left: '#7B3299', right: '#5D2275', stroke: '#3F1552', studIn: '#63257D' },
  brown:       { main: '#6B3F26', top: '#8C5638', left: '#633922', right: '#4A2918', stroke: '#301A0E', studIn: '#4D2B19' },
  tan:         { main: '#DEC69C', top: '#F0DEC0', left: '#D4BA8E', right: '#B3996D', stroke: '#826D4B', studIn: '#BA9F72' },
  gray:        { main: '#9BA1A8', top: '#BCC2CA', left: '#91979E', right: '#747980', stroke: '#52565C', studIn: '#7A8087' },
  dark_gray:   { main: '#595F66', top: '#777E87', left: '#52585E', right: '#3D4247', stroke: '#26292E', studIn: '#40454A' },
  transparent: { main: '#BCE8FA', top: '#E6F8FF', left: '#AEE1F5', right: '#85C4DE', stroke: '#5A9BB5', studIn: '#96D2EB' }
};

export function getColorStyle(colorKey) {
  return PALETTE[colorKey] || PALETTE.red;
}

function isoProject(gx, gy, gz, originX, originY, unit) {
  const cos30 = 0.866;
  const sin30 = 0.5;
  const sx = originX + (gx - gy) * unit * cos30;
  const sy = originY + (gx + gy) * unit * sin30 - gz * unit;
  return [Number(sx.toFixed(1)), Number(sy.toFixed(1))];
}

function pts(points) {
  return points.map(([x, y]) => `${x},${y}`).join(' ');
}

function renderStudSvg(cx, cy, radius, height, c, isDuplo, opacity = 1) {
  const ry = radius * 0.56;
  const topY = cy - height;
  let svg = `<g opacity="${opacity}">`;
  // Cylinder body
  svg += `<path d="M ${(cx - radius).toFixed(1)} ${topY.toFixed(1)}
                   L ${(cx - radius).toFixed(1)} ${cy.toFixed(1)}
                   A ${radius.toFixed(1)} ${ry.toFixed(1)} 0 0 0 ${(cx + radius).toFixed(1)} ${cy.toFixed(1)}
                   L ${(cx + radius).toFixed(1)} ${topY.toFixed(1)} Z"
                fill="${c.right}" stroke="${c.stroke}" stroke-width="1.1"/>`;
  // Top cap
  svg += `<ellipse cx="${cx.toFixed(1)}" cy="${topY.toFixed(1)}" rx="${radius.toFixed(1)}" ry="${ry.toFixed(1)}"
                   fill="${c.top}" stroke="${c.stroke}" stroke-width="1.1"/>`;
  // Duplo hollow stud ring!
  if (isDuplo) {
    svg += `<ellipse cx="${cx.toFixed(1)}" cy="${topY.toFixed(1)}" rx="${(radius * 0.54).toFixed(1)}" ry="${(ry * 0.54).toFixed(1)}"
                     fill="${c.studIn}" stroke="${c.stroke}" stroke-width="0.9"/>`;
  }
  svg += `</g>`;
  return svg;
}

/**
 * Generates an isometric 3D SVG illustration of a Duplo or Lego piece.
 */
export function renderPieceSvg(piece, brickSystem = 'duplo') {
  const isDuplo = brickSystem !== 'lego';
  const c = getColorStyle(piece.color_key);
  const shape = piece.shape || 'brick';
  const w = Math.max(1, Math.min(4, Number(piece.studs_width) || 2));
  const l = Math.max(1, Math.min(6, Number(piece.studs_length) || (shape === 'round' || shape === 'flower' ? 2 : 4)));
  const opacity = piece.color_key === 'transparent' ? 0.82 : 1;

  const vw = 220;
  const vh = 165;

  // Special stylized shapes (flower, figure)
  if (shape === 'flower') {
    return `<svg viewBox="0 0 ${vw} ${vh}" class="piece-svg" aria-hidden="true">
      <defs>
        <filter id="sh-fl" x="-15%" y="-15%" width="130%" height="135%">
          <feDropShadow dx="0" dy="5" stdDeviation="4" flood-opacity="0.18"/>
        </filter>
      </defs>
      <g filter="url(#sh-fl)" transform="translate(110, 90)">
        ${[0, 60, 120, 180, 240, 300].map((deg) => {
          const rad = (deg * Math.PI) / 180;
          const px = Math.cos(rad) * 34;
          const py = Math.sin(rad) * 24;
          return `<ellipse cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" rx="22" ry="15" fill="${c.top}" stroke="${c.stroke}" stroke-width="2"/>`;
        }).join('')}
        <ellipse cx="0" cy="4" rx="20" ry="13" fill="${c.right}" stroke="${c.stroke}" stroke-width="1.8"/>
        <ellipse cx="0" cy="-3" rx="20" ry="13" fill="${c.top}" stroke="${c.stroke}" stroke-width="1.8"/>
        <ellipse cx="0" cy="-3" rx="10" ry="6.5" fill="${c.studIn}" stroke="${c.stroke}" stroke-width="1.3"/>
      </g>
    </svg>`;
  }

  if (shape === 'figure') {
    return `<svg viewBox="0 0 ${vw} ${vh}" class="piece-svg" aria-hidden="true">
      <g transform="translate(110, 24)">
        <rect x="-10" y="0" width="20" height="9" rx="3" fill="#FFD500" stroke="#8F7200" stroke-width="1.8"/>
        <circle cx="0" cy="24" r="19" fill="#FFE0BD" stroke="#A67B51" stroke-width="2"/>
        <circle cx="-6.5" cy="21" r="2.6" fill="#1E2430"/>
        <circle cx="6.5" cy="21" r="2.6" fill="#1E2430"/>
        <path d="M -7 29 Q 0 36 7 29" fill="none" stroke="#1E2430" stroke-width="2.4" stroke-linecap="round"/>
        <rect x="-24" y="44" width="48" height="42" rx="10" fill="${c.top}" stroke="${c.stroke}" stroke-width="2.2"/>
        <rect x="-20" y="84" width="17" height="30" rx="5" fill="#0055BF" stroke="#00285C" stroke-width="2"/>
        <rect x="3" y="84" width="17" height="30" rx="5" fill="#0055BF" stroke="#00285C" stroke-width="2"/>
      </g>
    </svg>`;
  }

  if (shape === 'round') {
    const rx = 44;
    const ry = 24;
    const h = isDuplo ? 54 : 42;
    const topY = 62;
    const botY = topY + h;
    return `<svg viewBox="0 0 ${vw} ${vh}" class="piece-svg" aria-hidden="true">
      <g opacity="${opacity}">
        <path d="M ${110 - rx} ${topY} L ${110 - rx} ${botY} A ${rx} ${ry} 0 0 0 ${110 + rx} ${botY} L ${110 + rx} ${topY} Z"
              fill="${c.left}" stroke="${c.stroke}" stroke-width="2"/>
        <ellipse cx="110" cy="${topY}" rx="${rx}" ry="${ry}" fill="${c.top}" stroke="${c.stroke}" stroke-width="2"/>
        ${renderStudSvg(110, topY - 2, isDuplo ? 22 : 17, isDuplo ? 13 : 9, c, isDuplo, opacity)}
      </g>
    </svg>`;
  }

  // Isometric box projection for brick, plate, slope, curved, arch, wheel, eye, window
  const span = w + l;
  const unit = Math.min(24, Math.max(13.5, 108 / span));
  const hUnits = shape === 'plate' ? 0.52 : shape === 'wheel' ? 0.75 : isDuplo ? 1.42 : 1.15;

  const originX = 110 + ((w - l) * unit * 0.866) * 0.48;
  const originY = 92 - ((w + l) * unit * 0.5) * 0.35 + hUnits * unit * 0.42;

  const p000 = isoProject(0, 0, 0, originX, originY, unit);
  const pL00 = isoProject(l, 0, 0, originX, originY, unit);
  const pLW0 = isoProject(l, w, 0, originX, originY, unit);
  const p0W0 = isoProject(0, w, 0, originX, originY, unit);

  const p00H = isoProject(0, 0, hUnits, originX, originY, unit);
  const pL0H = isoProject(l, 0, hUnits, originX, originY, unit);
  const pLWH = isoProject(l, w, hUnits, originX, originY, unit);
  const p0WH = isoProject(0, w, hUnits, originX, originY, unit);

  let bodySvg = '';

  if (shape === 'slope') {
    const ridgeX = Math.min(1, l * 0.42);
    const pR0H = isoProject(ridgeX, 0, hUnits, originX, originY, unit);
    const pRWH = isoProject(ridgeX, w, hUnits, originX, originY, unit);
    const lipH = 0.28;
    const pL0Lip = isoProject(l, 0, lipH, originX, originY, unit);
    const pLWLip = isoProject(l, w, lipH, originX, originY, unit);

    // Top flat ridge
    bodySvg += `<polygon points="${pts([p00H, pR0H, pRWH, p0WH])}" fill="${c.top}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
    // Sloped ramp face
    bodySvg += `<polygon points="${pts([pR0H, pL0Lip, pLWLip, pRWH])}" fill="${c.left}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
    // Front-left face (y=w)
    bodySvg += `<polygon points="${pts([p0WH, pRWH, pLWLip, pLW0, p0W0])}" fill="${c.left}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
    // Front-right lip face (x=l)
    bodySvg += `<polygon points="${pts([pL0Lip, pL00, pLW0, pLWLip])}" fill="${c.right}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;

    // Studs along the back ridge
    for (let iy = 0; iy < w; iy++) {
      const [sx, sy] = isoProject(0.5, iy + 0.5, hUnits, originX, originY, unit);
      bodySvg += renderStudSvg(sx, sy, unit * (isDuplo ? 0.36 : 0.3), unit * (isDuplo ? 0.34 : 0.22), c, isDuplo, opacity);
    }
  } else if (shape === 'curved') {
    // Curved Duplo roof / arch top
    const midTop1 = isoProject(l * 0.5, 0, hUnits * 1.32, originX, originY, unit);
    const midTop2 = isoProject(l * 0.5, w, hUnits * 1.32, originX, originY, unit);
    const lowH = hUnits * 0.45;
    const p00Low = isoProject(0, 0, lowH, originX, originY, unit);
    const pL0Low = isoProject(l, 0, lowH, originX, originY, unit);
    const pLWLow = isoProject(l, w, lowH, originX, originY, unit);
    const p0WLow = isoProject(0, w, lowH, originX, originY, unit);

    // Curved top shell
    bodySvg += `<path d="M ${p00Low[0]} ${p00Low[1]} Q ${midTop1[0]} ${midTop1[1]} ${pL0Low[0]} ${pL0Low[1]}
                         L ${pLWLow[0]} ${pLWLow[1]} Q ${midTop2[0]} ${midTop2[1]} ${p0WLow[0]} ${p0WLow[1]} Z"
                      fill="${c.top}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
    // Front-left face with curved upper edge
    bodySvg += `<path d="M ${p0W0[0]} ${p0W0[1]} L ${p0WLow[0]} ${p0WLow[1]}
                         Q ${midTop2[0]} ${midTop2[1]} ${pLWLow[0]} ${pLWLow[1]}
                         L ${pLW0[0]} ${pLW0[1]} Z"
                      fill="${c.left}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
    // Front-right face
    bodySvg += `<polygon points="${pts([pL0Low, pL00, pLW0, pLWLow])}" fill="${c.right}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
  } else {
    // Standard box faces: top, front-left (length l), front-right (width w)
    bodySvg += `<polygon points="${pts([p00H, pL0H, pLWH, p0WH])}" fill="${c.top}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
    bodySvg += `<polygon points="${pts([p0WH, pLWH, pLW0, p0W0])}" fill="${c.left}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;
    bodySvg += `<polygon points="${pts([pL0H, pL00, pLW0, pLWH])}" fill="${c.right}" stroke="${c.stroke}" stroke-width="1.8" stroke-linejoin="round"/>`;

    // Arch cutout decoration on front-left face
    if (shape === 'arch' && l >= 2) {
      const a1 = isoProject(l * 0.22, w, 0, originX, originY, unit);
      const a2 = isoProject(l * 0.78, w, 0, originX, originY, unit);
      const aPeak = isoProject(l * 0.5, w, hUnits * 0.78, originX, originY, unit);
      bodySvg += `<path d="M ${a1[0]} ${a1[1]} Q ${aPeak[0]} ${aPeak[1]} ${a2[0]} ${a2[1]} Z"
                        fill="#1E2430" fill-opacity="0.72" stroke="${c.stroke}" stroke-width="1.4"/>`;
    }

    // Window cutout decoration on front-left face
    if (shape === 'window') {
      const wTL = isoProject(l * 0.22, w, hUnits * 0.82, originX, originY, unit);
      const wTR = isoProject(l * 0.78, w, hUnits * 0.82, originX, originY, unit);
      const wBR = isoProject(l * 0.78, w, hUnits * 0.2, originX, originY, unit);
      const wBL = isoProject(l * 0.22, w, hUnits * 0.2, originX, originY, unit);
      bodySvg += `<polygon points="${pts([wTL, wTR, wBR, wBL])}" fill="#DDF4FF" stroke="${c.stroke}" stroke-width="1.5"/>`;
    }

    // Printed Duplo Eye on front-left face!
    if (shape === 'eye') {
      const [ex, ey] = isoProject(l * 0.5, w, hUnits * 0.5, originX, originY, unit);
      const er = Math.max(9, unit * 0.44);
      bodySvg += `<ellipse cx="${ex}" cy="${ey}" rx="${(er * 0.92).toFixed(1)}" ry="${(er * 1.05).toFixed(1)}" fill="#FFFFFF" stroke="#1E2430" stroke-width="1.8"/>`;
      bodySvg += `<circle cx="${(ex + 1.5).toFixed(1)}" cy="${(ey + 1).toFixed(1)}" r="${(er * 0.52).toFixed(1)}" fill="#1E2430"/>`;
      bodySvg += `<circle cx="${(ex - 1).toFixed(1)}" cy="${(ey - 2.5).toFixed(1)}" r="${(er * 0.2).toFixed(1)}" fill="#FFFFFF"/>`;
    }

    // Wheels underneath chassis
    if (shape === 'wheel') {
      const w1 = isoProject(Math.max(0.6, l * 0.24), w, -0.05, originX, originY, unit);
      const w2 = isoProject(Math.min(l - 0.4, l * 0.78), w, -0.05, originX, originY, unit);
      for (const [wx, wy] of [w1, w2]) {
        const wr = Math.max(11, unit * 0.52);
        bodySvg += `<circle cx="${wx}" cy="${wy}" r="${wr.toFixed(1)}" fill="#22272E" stroke="#0D0F12" stroke-width="2"/>`;
        bodySvg += `<circle cx="${wx}" cy="${wy}" r="${(wr * 0.48).toFixed(1)}" fill="#DCE2EA" stroke="#595F66" stroke-width="1.3"/>`;
      }
    }

    // Render studs in back-to-front painter's order (ix + iy ascending)
    const studs = [];
    for (let ix = 0; ix < l; ix++) {
      for (let iy = 0; iy < w; iy++) {
        studs.push({ ix, iy, depth: ix + iy });
      }
    }
    studs.sort((a, b) => a.depth - b.depth);

    const studR = unit * (isDuplo ? 0.36 : 0.29);
    const studH = unit * (isDuplo ? 0.33 : 0.21);
    for (const s of studs) {
      const [sx, sy] = isoProject(s.ix + 0.5, s.iy + 0.5, hUnits, originX, originY, unit);
      bodySvg += renderStudSvg(sx, sy, studR, studH, c, isDuplo, opacity);
    }
  }

  return `<svg viewBox="0 0 ${vw} ${vh}" class="piece-svg" aria-hidden="true">
    <defs>
      <filter id="brick-shadow" x="-15%" y="-15%" width="130%" height="140%">
        <feDropShadow dx="0" dy="6" stdDeviation="4" flood-opacity="0.18"/>
      </filter>
    </defs>
    <g filter="url(#brick-shadow)" opacity="${opacity}">
      ${bodySvg}
    </g>
  </svg>`;
}

/**
 * Renders a top-down visual stud counter badge (e.g. 2x4 dots) so non-readers can count bumps!
 */
export function renderStudGridDotsHtml(piece) {
  if (['figure', 'flower'].includes(piece.shape)) return '';
  const w = Math.max(1, Math.min(4, Number(piece.studs_width) || 2));
  const l = Math.max(1, Math.min(8, Number(piece.studs_length) || 2));
  const c = getColorStyle(piece.color_key);

  let rowsHtml = '';
  for (let r = 0; r < w; r++) {
    let colsHtml = '';
    for (let col = 0; col < l; col++) {
      colsHtml += `<span class="stud-dot" style="background:${c.top};border-color:${c.stroke}"></span>`;
    }
    rowsHtml += `<div class="stud-dot-row">${colsHtml}</div>`;
  }
  return `<div class="stud-counter-box" title="${w} × ${l} plots">
    <div class="stud-dots">${rowsHtml}</div>
    <span class="stud-dim-label">${w}×${l}</span>
  </div>`;
}

/**
 * Renders the 2D front-view brick schematic of the finished model (`silhouette_blocks`),
 * highlighting already-built parts (`done: true`) vs parts remaining (`done: false`).
 */
export function renderModelSilhouetteSvg(blocks = [], brickSystem = 'duplo') {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return '';
  }

  // Compute bounding box in grid coordinates (X: 0..12, Y: 0..10 from bottom)
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const b of blocks) {
    minX = Math.min(minX, b.x);
    maxX = Math.max(maxX, b.x + b.w);
    minY = Math.min(minY, b.y);
    maxY = Math.max(maxY, b.y + b.h);
  }
  const gridW = Math.max(4, maxX - minX);
  const gridH = Math.max(3, maxY - minY);
  const cell = 28;
  const pad = 22;
  const svgW = gridW * cell + pad * 2;
  const svgH = gridH * cell + pad * 2 + 10;
  const studH = brickSystem === 'lego' ? 4 : 6;

  let itemsSvg = '';
  // Sort bottom-to-top so upper studs overlap cleanly
  const sorted = [...blocks].sort((a, b) => a.y - b.y);

  for (const b of sorted) {
    const c = getColorStyle(b.color_key);
    const px = pad + (b.x - minX) * cell;
    const py = pad + 10 + (maxY - (b.y + b.h)) * cell;
    const pw = b.w * cell;
    const ph = b.h * cell;
    const isDone = b.done !== false;
    const cls = isDone ? 'sil-block done' : 'sil-block todo';
    const dash = isDone ? '' : 'stroke-dasharray="5,3"';
    const fillOpacity = isDone ? '1' : '0.42';

    itemsSvg += `<g class="${cls}">`;

    // Studs along top of block (except wheels/curved/flower)
    if (!['wheel', 'curved', 'slope', 'flower'].includes(b.shape)) {
      const studCount = Math.max(1, Math.round(b.w));
      const studW = Math.min(16, (pw / studCount) * 0.62);
      for (let i = 0; i < studCount; i++) {
        const sx = px + (i + 0.5) * (pw / studCount) - studW / 2;
        itemsSvg += `<rect x="${sx.toFixed(1)}" y="${(py - studH + 1).toFixed(1)}" width="${studW.toFixed(1)}" height="${studH}" rx="2"
                           fill="${c.top}" fill-opacity="${fillOpacity}" stroke="${c.stroke}" stroke-width="1.4" ${dash}/>`;
      }
    }

    if (b.shape === 'wheel') {
      const r = Math.min(pw * 0.22, ph * 0.48, 16);
      itemsSvg += `<rect x="${px}" y="${py}" width="${pw}" height="${(ph * 0.48).toFixed(1)}" rx="3"
                         fill="${c.main}" fill-opacity="${fillOpacity}" stroke="${c.stroke}" stroke-width="1.8" ${dash}/>`;
      itemsSvg += `<circle cx="${(px + pw * 0.26).toFixed(1)}" cy="${(py + ph - r * 0.7).toFixed(1)}" r="${r.toFixed(1)}"
                           fill="#22272E" fill-opacity="${fillOpacity}" stroke="#0E1014" stroke-width="2"/>`;
      itemsSvg += `<circle cx="${(px + pw * 0.74).toFixed(1)}" cy="${(py + ph - r * 0.7).toFixed(1)}" r="${r.toFixed(1)}"
                           fill="#22272E" fill-opacity="${fillOpacity}" stroke="#0E1014" stroke-width="2"/>`;
    } else if (b.shape === 'curved') {
      itemsSvg += `<path d="M ${px} ${py + ph} L ${px} ${(py + ph * 0.55).toFixed(1)}
                            Q ${(px + pw / 2).toFixed(1)} ${(py - ph * 0.35).toFixed(1)} ${px + pw} ${(py + ph * 0.55).toFixed(1)}
                            L ${px + pw} ${py + ph} Z"
                         fill="${c.main}" fill-opacity="${fillOpacity}" stroke="${c.stroke}" stroke-width="1.8" ${dash}/>`;
    } else if (b.shape === 'slope') {
      itemsSvg += `<polygon points="${px},${py + ph} ${px + pw * 0.28},${py} ${px + pw * 0.72},${py} ${px + pw},${py + ph}"
                            fill="${c.main}" fill-opacity="${fillOpacity}" stroke="${c.stroke}" stroke-width="1.8" ${dash}/>`;
    } else if (b.shape === 'flower') {
      const cx = px + pw / 2;
      const cy = py + ph / 2;
      const r = Math.min(pw, ph) * 0.44;
      itemsSvg += `<circle cx="${cx}" cy="${cy}" r="${r.toFixed(1)}" fill="${c.top}" fill-opacity="${fillOpacity}" stroke="${c.stroke}" stroke-width="1.8" ${dash}/>`;
    } else {
      itemsSvg += `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" rx="4"
                         fill="${c.main}" fill-opacity="${fillOpacity}" stroke="${c.stroke}" stroke-width="1.8" ${dash}/>`;
      if (b.shape === 'eye') {
        const cx = px + pw * 0.5;
        const cy = py + ph * 0.5;
        itemsSvg += `<circle cx="${cx}" cy="${cy}" r="7" fill="#FFFFFF" stroke="#1E2430" stroke-width="1.5"/>`;
        itemsSvg += `<circle cx="${cx + 1.5}" cy="${cy + 0.5}" r="3.5" fill="#1E2430"/>`;
      } else if (b.shape === 'window') {
        itemsSvg += `<rect x="${(px + pw * 0.24).toFixed(1)}" y="${(py + ph * 0.2).toFixed(1)}"
                           width="${(pw * 0.52).toFixed(1)}" height="${(ph * 0.6).toFixed(1)}" rx="2"
                           fill="#DDF4FF" fill-opacity="${fillOpacity}" stroke="${c.stroke}" stroke-width="1.3"/>`;
      }
    }

    itemsSvg += `</g>`;
  }

  return `<svg viewBox="0 0 ${svgW} ${svgH}" class="silhouette-svg" role="img" aria-label="Plan en briques du modèle final">
    ${itemsSvg}
  </svg>`;
}
