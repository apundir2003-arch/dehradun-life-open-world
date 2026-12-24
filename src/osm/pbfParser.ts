import zlib from 'node:zlib';
import type { RawOsmElement, RawOsmNode, RawOsmWay } from './parser.ts';
import type { OsmBBox } from './types.ts';

class PbfReader {
  private readonly buf: Uint8Array;
  public pos = 0;

  constructor(buf: Uint8Array) {
    this.buf = buf;
  }

  hasMore(end = this.buf.length): boolean {
    return this.pos < end;
  }

  readVarintBig(): bigint {
    let result = 0n;
    let shift = 0n;
    while (this.pos < this.buf.length) {
      const byte = BigInt(this.buf[this.pos++]);
      result |= (byte & 0x7fn) << shift;
      if ((byte & 0x80n) === 0n) return result;
      shift += 7n;
    }
    return result;
  }

  readVarint(): number {
    return Number(this.readVarintBig());
  }

  readSVarint(): number {
    const n = this.readVarintBig();
    const signed = (n >> 1n) ^ -(n & 1n);
    return Number(signed);
  }

  readBytes(): Uint8Array {
    const len = this.readVarint();
    const slice = this.buf.subarray(this.pos, this.pos + len);
    this.pos += len;
    return slice;
  }

  readString(): string {
    return Buffer.from(this.readBytes()).toString('utf8');
  }

  skipField(wireType: number) {
    if (wireType === 0) {
      this.readVarintBig();
    } else if (wireType === 1) {
      this.pos += 8;
    } else if (wireType === 2) {
      const len = this.readVarint();
      this.pos += len;
    } else if (wireType === 5) {
      this.pos += 4;
    } else {
      throw new Error(`Unsupported PBF wire type: ${wireType}`);
    }
  }
}

function readBlobHeader(buf: Uint8Array): { type: string; datasize: number } {
  const r = new PbfReader(buf);
  let type = '';
  let datasize = 0;
  while (r.hasMore()) {
    const tag = r.readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) type = r.readString();
    else if (field === 3 && wire === 0) datasize = r.readVarint();
    else r.skipField(wire);
  }
  return { type, datasize };
}

function readBlobData(buf: Uint8Array): Uint8Array {
  const r = new PbfReader(buf);
  let raw: Uint8Array | null = null;
  let zlibData: Uint8Array | null = null;
  while (r.hasMore()) {
    const tag = r.readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) raw = r.readBytes();
    else if (field === 3 && wire === 2) zlibData = r.readBytes();
    else r.skipField(wire);
  }
  if (raw) return raw;
  if (zlibData) return new Uint8Array(zlib.inflateSync(zlibData));
  throw new Error('Unsupported or empty OSM PBF Blob compression');
}

function readStringTable(buf: Uint8Array): string[] {
  const r = new PbfReader(buf);
  const strings: string[] = [];
  while (r.hasMore()) {
    const tag = r.readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) strings.push(r.readString());
    else r.skipField(wire);
  }
  return strings;
}

function readPackedVarints(buf: Uint8Array, signed = false): number[] {
  const r = new PbfReader(buf);
  const out: number[] = [];
  while (r.hasMore()) {
    out.push(signed ? r.readSVarint() : r.readVarint());
  }
  return out;
}

function decodeNode(
  buf: Uint8Array,
  strings: string[],
  granularity: number,
  latOffset: number,
  lonOffset: number
): RawOsmNode {
  const r = new PbfReader(buf);
  let id = 0;
  let rawLat = 0;
  let rawLon = 0;
  let keys: number[] = [];
  let vals: number[] = [];

  while (r.hasMore()) {
    const tag = r.readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 0) id = r.readVarint();
    else if (field === 2 && wire === 2) keys = readPackedVarints(r.readBytes());
    else if (field === 3 && wire === 2) vals = readPackedVarints(r.readBytes());
    else if (field === 8 && wire === 0) rawLat = r.readSVarint();
    else if (field === 9 && wire === 0) rawLon = r.readSVarint();
    else r.skipField(wire);
  }

  const tags: Record<string, string> = {};
  for (let i = 0; i < Math.min(keys.length, vals.length); i++) {
    tags[strings[keys[i]] ?? ''] = strings[vals[i]] ?? '';
  }

  return {
    type: 'node',
    id,
    lat: 1e-9 * (latOffset + granularity * rawLat),
    lon: 1e-9 * (lonOffset + granularity * rawLon),
    tags: Object.keys(tags).length > 0 ? tags : undefined,
  };
}

function decodeDenseNodes(
  buf: Uint8Array,
  strings: string[],
  granularity: number,
  latOffset: number,
  lonOffset: number
): RawOsmNode[] {
  const r = new PbfReader(buf);
  let ids: number[] = [];
  let lats: number[] = [];
  let lons: number[] = [];
  let keysVals: number[] = [];

  while (r.hasMore()) {
    const tag = r.readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) ids = readPackedVarints(r.readBytes(), true);
    else if (field === 8 && wire === 2) lats = readPackedVarints(r.readBytes(), true);
    else if (field === 9 && wire === 2) lons = readPackedVarints(r.readBytes(), true);
    else if (field === 10 && wire === 2) keysVals = readPackedVarints(r.readBytes(), false);
    else r.skipField(wire);
  }

  const nodes: RawOsmNode[] = [];
  let curId = 0;
  let curLat = 0;
  let curLon = 0;
  let kvIdx = 0;

  for (let i = 0; i < ids.length; i++) {
    curId += ids[i];
    curLat += lats[i] ?? 0;
    curLon += lons[i] ?? 0;

    let tags: Record<string, string> | undefined;
    while (kvIdx < keysVals.length && keysVals[kvIdx] !== 0) {
      const k = strings[keysVals[kvIdx]] ?? '';
      const v = strings[keysVals[kvIdx + 1]] ?? '';
      kvIdx += 2;
      if (!tags) tags = {};
      tags[k] = v;
    }
    if (kvIdx < keysVals.length && keysVals[kvIdx] === 0) {
      kvIdx++;
    }

    nodes.push({
      type: 'node',
      id: curId,
      lat: 1e-9 * (latOffset + granularity * curLat),
      lon: 1e-9 * (lonOffset + granularity * curLon),
      tags,
    });
  }

  return nodes;
}

function decodeWay(buf: Uint8Array, strings: string[]): RawOsmWay {
  const r = new PbfReader(buf);
  let id = 0;
  let keys: number[] = [];
  let vals: number[] = [];
  let refsDelta: number[] = [];

  while (r.hasMore()) {
    const tag = r.readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 0) id = r.readVarint();
    else if (field === 2 && wire === 2) keys = readPackedVarints(r.readBytes());
    else if (field === 3 && wire === 2) vals = readPackedVarints(r.readBytes());
    else if (field === 8 && wire === 2) refsDelta = readPackedVarints(r.readBytes(), true);
    else r.skipField(wire);
  }

  const tags: Record<string, string> = {};
  for (let i = 0; i < Math.min(keys.length, vals.length); i++) {
    tags[strings[keys[i]] ?? ''] = strings[vals[i]] ?? '';
  }

  const nodes: number[] = [];
  let ref = 0;
  for (const d of refsDelta) {
    ref += d;
    nodes.push(ref);
  }

  return {
    type: 'way',
    id,
    nodes,
    tags: Object.keys(tags).length > 0 ? tags : undefined,
  };
}

function decodePrimitiveBlock(buf: Uint8Array): {
  nodes: RawOsmNode[];
  ways: RawOsmWay[];
} {
  const r = new PbfReader(buf);
  let strings: string[] = [];
  const groupBufs: Uint8Array[] = [];
  let granularity = 100;
  let latOffset = 0;
  let lonOffset = 0;

  while (r.hasMore()) {
    const tag = r.readVarint();
    const field = tag >> 3;
    const wire = tag & 7;
    if (field === 1 && wire === 2) strings = readStringTable(r.readBytes());
    else if (field === 2 && wire === 2) groupBufs.push(r.readBytes());
    else if (field === 17 && wire === 0) granularity = r.readVarint();
    else if (field === 19 && wire === 0) latOffset = r.readVarint();
    else if (field === 20 && wire === 0) lonOffset = r.readVarint();
    else r.skipField(wire);
  }

  const nodes: RawOsmNode[] = [];
  const ways: RawOsmWay[] = [];

  for (const gbuf of groupBufs) {
    const gr = new PbfReader(gbuf);
    while (gr.hasMore()) {
      const tag = gr.readVarint();
      const field = tag >> 3;
      const wire = tag & 7;
      if (field === 1 && wire === 2) {
        nodes.push(decodeNode(gr.readBytes(), strings, granularity, latOffset, lonOffset));
      } else if (field === 2 && wire === 2) {
        const dense = decodeDenseNodes(
          gr.readBytes(),
          strings,
          granularity,
          latOffset,
          lonOffset
        );
        for (const n of dense) nodes.push(n);
      } else if (field === 3 && wire === 2) {
        ways.push(decodeWay(gr.readBytes(), strings));
      } else {
        gr.skipField(wire);
      }
    }
  }

  return { nodes, ways };
}

export function parseOsmPbfBuffer(
  buffer: Uint8Array,
  clipBBox?: OsmBBox
): RawOsmElement[] {
  const elements: RawOsmElement[] = [];
  const nodeInsideSet = new Set<number>();
  const allNodes: RawOsmNode[] = [];
  const allWays: RawOsmWay[] = [];

  let offset = 0;
  while (offset + 4 <= buffer.length) {
    const headerLen =
      ((buffer[offset] << 24) |
        (buffer[offset + 1] << 16) |
        (buffer[offset + 2] << 8) |
        buffer[offset + 3]) >>>
      0;
    offset += 4;
    if (headerLen <= 0 || offset + headerLen > buffer.length) {
      throw new Error('Malformed OSM PBF BlobHeader length');
    }

    const headerSlice = buffer.subarray(offset, offset + headerLen);
    offset += headerLen;
    const { type, datasize } = readBlobHeader(headerSlice);
    if (offset + datasize > buffer.length) {
      throw new Error('Truncated OSM PBF Blob payload');
    }

    const blobSlice = buffer.subarray(offset, offset + datasize);
    offset += datasize;

    if (type === 'OSMData') {
      const raw = readBlobData(blobSlice);
      const { nodes, ways } = decodePrimitiveBlock(raw);
      for (const n of nodes) {
        if (
          !clipBBox ||
          (n.lat >= clipBBox.minLat &&
            n.lat <= clipBBox.maxLat &&
            n.lon >= clipBBox.minLon &&
            n.lon <= clipBBox.maxLon)
        ) {
          nodeInsideSet.add(n.id);
          allNodes.push(n);
        }
      }
      for (const w of ways) {
        allWays.push(w);
      }
    }
  }

  for (const n of allNodes) {
    elements.push(n);
  }
  for (const w of allWays) {
    if (!clipBBox) {
      elements.push(w);
    } else if (w.nodes && w.nodes.some((nid) => nodeInsideSet.has(nid))) {
      elements.push(w);
    }
  }

  return elements;
}
