import { strToU8, zipSync } from 'fflate';
import type { Parts } from './generate.ts';
import type { MeshData } from './geometry.ts';

export interface ExportPart {
  name: string;
  /** Parts of the same object stay together when a slicer arranges the plate. */
  object: string;
  mesh: MeshData;
  /** Display colour as #RRGGBB. */
  color: string;
}

/** The parts of a run, ready for `to3mf`. */
export function exportParts(word: string, parts: Parts, colors: [string, string]): ExportPart[] {
  const object = `Marble run "${word}"`;
  const out = [{ name: 'Run', object, mesh: parts.run, color: colors[0] }];
  if (parts.letters) out.push({ name: 'Letters', object, mesh: parts.letters, color: colors[1] });
  if (parts.flipper) {
    const { mesh, at } = parts.flipper;
    const name = 'Flipper, goes onto the pin';
    out.push({ name, object: name, mesh: layDown(mesh, at), color: colors[1] });
  }
  return out;
}

/** Turns a part over, so that its flat top lies on the bed, with its middle at the given spot. */
function layDown(mesh: MeshData, [x, y]: [number, number]): MeshData {
  const positions = mesh.positions.slice();
  const min = [Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY];
  const max = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
  positions.forEach((v, i) => {
    if (i % 3 < 2) min[i % 3] = Math.min(min[i % 3], v);
    max[i % 3] = Math.max(max[i % 3], v);
  });
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] += x - (min[0] + max[0]) / 2;
    positions[i + 1] = y - (positions[i + 1] - (min[1] + max[1]) / 2);
    positions[i + 2] = max[2] - positions[i + 2];
  }
  return { positions, indices: mesh.indices };
}

export interface ExportInfo {
  title: string;
  description: string;
}

const ENTITIES: Record<string, string> = {
  '<': '&lt;',
  '>': '&gt;',
  '&': '&amp;',
  '"': '&quot;',
  "'": '&apos;',
};

/** Named entities only: some 3MF readers refuse numeric ones. Control characters are dropped. */
const escapeXml = (s: string) => s.replace(/\p{Cc}/gu, '').replace(/[<>&"']/g, (c) => ENTITIES[c]);

const number = (x: number) => {
  const s = x.toFixed(4);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
};

/**
 * Writes a 3MF in which every object is an assembly of its parts, all in their places. Slicers move
 * whole objects only, so letters stay on their desk whatever happens to the plate.
 */
export function to3mf(parts: ExportPart[], info: ExportInfo, thumbnail?: Uint8Array): Uint8Array {
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let z0 = Number.POSITIVE_INFINITY;
  for (const { mesh } of parts) {
    for (let i = 0; i < mesh.positions.length; i += 3) {
      x0 = Math.min(x0, mesh.positions[i]);
      y0 = Math.min(y0, mesh.positions[i + 1]);
      z0 = Math.min(z0, mesh.positions[i + 2]);
    }
  }
  const xml: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>\n',
    '<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n',
    `<metadata name="Title">${escapeXml(info.title)}</metadata>\n`,
    `<metadata name="Description">${escapeXml(info.description)}</metadata>\n`,
    '<metadata name="Application">Marbleduct</metadata>\n',
    '<resources>\n<basematerials id="1">',
    ...parts.map(
      (p) => `<base name="${escapeXml(p.name)}" displaycolor="${p.color.toUpperCase()}FF"/>`,
    ),
    '</basematerials>\n',
  ];
  parts.forEach(({ name, mesh }, i) => {
    xml.push(
      `<object id="${i + 2}" type="model" name="${escapeXml(name)}" pid="1" pindex="${i}"><mesh><vertices>\n`,
    );
    const { positions: v, indices } = mesh;
    for (let j = 0; j < v.length; j += 3) {
      xml.push(
        `<vertex x="${number(v[j] - x0)}" y="${number(v[j + 1] - y0)}" z="${number(v[j + 2] - z0)}"/>\n`,
      );
    }
    xml.push('</vertices><triangles>\n');
    for (let j = 0; j < indices.length; j += 3) {
      xml.push(`<triangle v1="${indices[j]}" v2="${indices[j + 1]}" v3="${indices[j + 2]}"/>\n`);
    }
    xml.push('</triangles></mesh></object>\n');
  });
  const objects = [...new Set(parts.map((p) => p.object))];
  objects.forEach((object, i) => {
    xml.push(
      `<object id="${parts.length + 2 + i}" type="model" name="${escapeXml(object)}"><components>`,
      ...parts.flatMap((p, j) => (p.object === object ? [`<component objectid="${j + 2}"/>`] : [])),
      '</components></object>\n',
    );
  });
  xml.push('</resources>\n<build>');
  objects.forEach((_, i) => {
    xml.push(`<item objectid="${parts.length + 2 + i}"/>`);
  });
  xml.push('</build>\n</model>\n');

  const files: Record<string, Uint8Array> = {
    '[Content_Types].xml': strToU8(
      '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="config" ContentType="text/xml"/></Types>',
    ),
    '_rels/.rels': strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>${
        thumbnail
          ? '<Relationship Target="/Metadata/thumbnail.png" Id="rel1" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail"/>'
          : ''
      }</Relationships>`,
    ),
    '3D/3dmodel.model': strToU8(xml.join('')),
  };
  files['Metadata/model_settings.config'] = strToU8(slicerSettings(parts, objects));
  if (thumbnail) files['Metadata/thumbnail.png'] = thumbnail;
  return zipSync(files, { level: 6 });
}

/**
 * Bambu Studio and Orca Slicer take the filament of a part from this file of theirs instead of its
 * colour; other readers skip it. Filament 1 is the first colour, filament 2 the second, and so on.
 */
function slicerSettings(parts: ExportPart[], objects: string[]): string {
  const colors = [...new Set(parts.map((p) => p.color))];
  const meta = (key: string, value: string | number) =>
    `<metadata key="${key}" value="${escapeXml(String(value))}"/>`;
  const list = objects.map((object, i) => {
    const mine = parts.filter((p) => p.object === object);
    const inside = mine.map(
      (p) =>
        `<part id="${parts.indexOf(p) + 2}" subtype="normal_part">${meta('name', p.name)}${meta('extruder', colors.indexOf(p.color) + 1)}</part>`,
    );
    return `<object id="${parts.length + 2 + i}">${meta('name', object)}${meta('extruder', colors.indexOf(mine[0].color) + 1)}${inside.join('')}</object>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<config>${list.join('')}</config>\n`;
}

/** Binary STL with all parts in their places. */
export function toStl(parts: ExportPart[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.mesh.indices.length / 3, 0);
  const out = new DataView(new ArrayBuffer(84 + total * 50));
  out.setUint32(80, total, true);
  let o = 84;
  for (const { mesh } of parts) {
    writeFacets(out, o, mesh);
    o += (mesh.indices.length / 3) * 50;
  }
  return new Uint8Array(out.buffer);
}

function writeFacets(out: DataView, start: number, { positions: v, indices }: MeshData): void {
  for (let i = 0; i < indices.length / 3; i++) {
    const o = start + i * 50;
    const [a, b, c] = [indices[i * 3] * 3, indices[i * 3 + 1] * 3, indices[i * 3 + 2] * 3];
    const ux = v[b] - v[a];
    const uy = v[b + 1] - v[a + 1];
    const uz = v[b + 2] - v[a + 2];
    const wx = v[c] - v[a];
    const wy = v[c + 1] - v[a + 1];
    const wz = v[c + 2] - v[a + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    out.setFloat32(o, nx / len, true);
    out.setFloat32(o + 4, ny / len, true);
    out.setFloat32(o + 8, nz / len, true);
    [a, b, c].forEach((p, j) => {
      for (let q = 0; q < 3; q++) out.setFloat32(o + 12 + j * 12 + q * 4, v[p + q], true);
    });
  }
}

/** Name of the file for a word, without the ending. Different runs get different names. */
export function fileName(word: string, size: string, marble = 16): string {
  const slug = word
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '-')
    .replace(/^-|-$/g, '');
  // Pictures and signs are no good in file names, their numbers are.
  const code = () => [...word.trim()].map((c) => c.codePointAt(0)?.toString(16)).join('-');
  const name = [...(slug || code())].slice(0, 40).join('').replace(/-$/, '');
  return `marbleduct-${name || 'run'}-${size}${marble === 16 ? '' : `-${marble}mm`}`;
}
