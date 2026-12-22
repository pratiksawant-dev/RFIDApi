// Helper to convert string to hex - no padding, use real hex value
const toHex = (str) => {
  if (!str) return '';
  let hex = '';
  for (let i = 0; i < str.length; i++) {
    hex += str.charCodeAt(i).toString(16).toUpperCase();
  }
  return hex;
};


const stringToHex = (str) => {
  return str
    .split("")
    .map((char) => char.charCodeAt(0).toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();
};

/** Split item code into prefix/suffix for Code128 composite barcodes (FNC1 + apostrophe). */
const splitItemCodeForBarcode = (code) => {
  const trimmed = String(code || '').trim();
  if (!trimmed) return { prefix: '', suffix: '' };

  // Letter prefix + numeric suffix — SJ126, SJ001234, NSPY1064, S34, SJ25
  const alphaNumeric = trimmed.match(/^([A-Za-z]+)(\d+)$/);
  if (alphaNumeric) {
    return { prefix: alphaNumeric[1].toUpperCase(), suffix: alphaNumeric[2] };
  }

  // Letter prefix + mixed remainder
  const alphaRest = trimmed.match(/^([A-Za-z]+)(.+)$/);
  if (alphaRest?.[2]) {
    return { prefix: alphaRest[1].toUpperCase(), suffix: alphaRest[2] };
  }

  // Fallback: split after first 3 characters when long enough
  if (trimmed.length > 3) {
    return { prefix: trimmed.substring(0, 3), suffix: trimmed.substring(3) };
  }

  return { prefix: trimmed, suffix: '' };
};

/** Code128B composite payload: FNC1 + & + prefix + FNC1 + ' + suffix (or plain &code when no suffix). */
const formatCode128CompositePayload = (itemCode) => {
  const code = String(itemCode || '').trim();
  if (!code) return '';
  const fnc1 = String.fromCharCode(14);
  const { prefix, suffix } = splitItemCodeForBarcode(code);

  if (suffix) {
    return `${fnc1}&${prefix}${fnc1}'${suffix}`;
  }
  return `${fnc1}&${code}`;
};


// Calculate EPC bit length and PC value from actual hex length (no zero padding)
// 4 hex digits = 1 EPC word (16 bits). PC = wordCount << 11 (Incoded RFWTAG format)
// Matches *1800* (48b), *2000* (64b), *2800* (80b), *3000* (96b)
const calculateEpcMemory = (hexCode) => {
  if (!hexCode) {
    return { epcBits: 96, pcValue: '*3000*', epcHex: '000000000000000000000000' };
  }

  let epcHex = String(hexCode).toUpperCase().replace(/[^0-9A-F]/g, '');
  if (!epcHex) {
    return { epcBits: 96, pcValue: '*3000*', epcHex: '000000000000000000000000' };
  }

  const len = epcHex.length;
  // Minimum 3 words (48 bits) for printer compatibility
  const words = Math.max(3, Math.ceil(len / 4));
  const epcBits = words * 16;
  const maxHexLen = words * 4;
  const pcWord = words << 11;
  const pcValue = `*${pcWord.toString(16).toUpperCase().padStart(4, '0')}*`;

  if (len > maxHexLen) {
    epcHex = epcHex.substring(0, maxHexLen);
  } else if (len < maxHexLen) {
    // Pad to full EPC word count (multiple of 4 hex digits) for Incoded printer memory
    epcHex = epcHex.padStart(maxHexLen, '0');
  }

  return { epcBits, pcValue, epcHex };
};

// Generate PRN for LS000224
const generateLS000224Prn = (item) => {
  const code = item.ItemCode || item.RFIDCode || '';
  const epcHex = toHex(code);
  const epcPadded = epcHex.padStart(12, '0').substring(0, 12);
  const design = item.DesignName || item.ProductName || item.CategoryName || '';
  const grossWt = item.GrossWt != null && item.GrossWt !== '' ? String(item.GrossWt) : '0.000';
  const netWt = item.NetWt != null && item.NetWt !== '' ? String(item.NetWt) : '0.000';
  const mrp = item.MRP != null && item.MRP !== '' ? String(item.MRP) : '0';

  return `!PTX_SETUP
ENGINE-WIDTH;1478:LENGTH;710:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~CONFIG
CHECK DYNAMIC BCD;0
END
~CREATE;FORM-0;51
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;*1C00*
STOP
RFWTAG;48;EPC
48;H;*${epcPadded}*
STOP
VERT
3;180;8;135
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;39;284;9;11;"${code}"
STOP
BARCODE
QRCODE;INV;XD3;T2;E0;M0;I0;72;207
"${code}"
STOP
ALPHA
INV;POINT;115;148;9;9;"${design}"
INV;POINT;83;148;9;10;"G : ${grossWt}"
INV;POINT;51;148;9;10;"N : ${netWt}"
INV;POINT;21;150;9;9;"${mrp}"
STOP
END
~EXECUTE;FORM-0;1

~NORMAL
~DELETE FORM;FORM-0
`;
};

// Generate PRN for LS000428 (Original template)
const generateLS000428Prn = (item) => {
  // Use MRP if available, otherwise fallback to FixedAmt, then '0'
  const price = item.MRP || item.FixedAmt || '0';
  const purity = item.Purity || item.PurityName || '';
  const epcHex = toHex(item.ItemCode || '');

  return `!PTX_SETUP
ENGINE-WIDTH;2483:LENGTH;1065:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 1;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 0;SPEED IPS 6;SLEW IPS 6;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
~CREATE;FORM-0;76
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;*1C00*
STOP
RFWTAG;48;EPC
48;H;*${epcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;160;194;6;8;"OPJ"
INV;POINT;160;104;6;11;"DIV"
INV;POINT;132;194;6;9;"${item.ItemCode || ''}"
INV;POINT;132;104;6;9;"1PC"
INV;POINT;188;195;6;8;"${item.ProductName || ''}"
STOP
BARCODE
C128B;INV;XRD1:1:2:2:3:3:4:4;H3.17;31;33
"&${item.ItemCode || ''}"
STOP
ALPHA
INV;POINT;77;197;6;9;"MSRP:"
INV;POINT;79;117;6;10;"Rs"
INV;POINT;79;80;6;8;"${price}/-"
INV;POINT;41;194;6;8;"${purity}"
STOP
END
~EXECUTE;FORM-0;1

~NORMAL
~DELETE FORM;FORM-0
`;
};

// Gold/Silver barcode: & prefix + apostrophe after 3rd char (Code128)
/*const formatBarcodeForLs000443 = (barcodeValue) => {
  if (!barcodeValue || barcodeValue.length <= 3) return `&${barcodeValue}`;
  return `&${barcodeValue.substring(0, 3)}'${barcodeValue.substring(3)}`;
};*/

const resolveLS000606Category = (item) =>
  String(item.Category || item.CategoryName || item.ProductId || item.ProductType || '')
    .trim()
    .toUpperCase();

const resolveLS000606DesignLabel = (item) =>
  String(item.DesignName || item.Design || item.design || item.design_name || '').trim();

const resolveLS000606ProductName = (item) =>
  String(item.ProductName || item.CategoryName || item.Description || item.description || '').trim();

const resolveLS000606GrossWt = (item) =>
  formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt ?? item.TWt);

const resolveLS000606NetWt = (item) =>
  formatWeight3(item.NetWt ?? item.NetWeight ?? item.netwt ?? item.GrossWt ?? item.TWt ?? 0);

const resolveLS000606StoneWt = (item) => {
  const raw = item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? 0;
  const n = parseFloat(raw);
  if (Number.isNaN(n) || n <= 0) return '0.00';
  return formatWeight3(n);
};

const resolveLS000606DiamondPcs = (item) => {
  const raw =
    item.TotalDiamondPieces ??
    item.DiamondPcs ??
    item.DiamondPieces ??
    item.TotalStonePieces ??
    item.StonePcs ??
    item.Pieces ??
    item.pieces ??
    item.Pcs ??
    0;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? '0' : String(n);
};

const resolveLS000606StonePcs = (item) => {
  const raw = item.TotalStonePieces ?? item.StonePcs ?? item.StonePieces ?? 1;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? '1' : String(n);
};

const resolveLS000606MakingCharge = (item) => {
  const raw = item.MakingCharge ?? item.Making ?? item.MakingChg ?? item.MRP ?? item.FixedAmt ?? 0;
  const text = String(raw ?? '').trim();
  return text ? `${text}/-` : '0/-';
};

const resolveLS000606BarcodePayload = (itemCode) => formatCode128CompositePayload(itemCode);

const resolveLS000606EpcMemory = (item) => {
  const source = String(item.ItemCode || item.RFIDCode || '').trim();
  return calculateEpcMemory(stringToHex(source));
};

const generateLS000606Prn = (item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const category = resolveLS000606Category(item);
  const isSilver = category === 'SILVER' || category.includes('SILVER');
  const designLabel = prnQuote(resolveLS000606DesignLabel(item));
  const productName = prnQuote(resolveLS000606ProductName(item));
  const grossWt = prnQuote(resolveLS000606GrossWt(item));
  const netWt = prnQuote(resolveLS000606NetWt(item));
  const stoneWt = prnQuote(resolveLS000606StoneWt(item));
  const diamondPcs = prnQuote(resolveLS000606DiamondPcs(item));
  const stonePcs = prnQuote(resolveLS000606StonePcs(item));
  const makingCharge = prnQuote(resolveLS000606MakingCharge(item));
  const purity = prnQuote(String(item.PurityName || item.Purity || item.purity || '').trim());
  const barcodePayload = prnQuote(resolveLS000606BarcodePayload(itemCode));
  const { epcBits, pcValue, epcHex } = resolveLS000606EpcMemory(item);
  const pcsLabel = isSilver ? 'S.PCS :' : 'D.PCS :';
  const pcsValue = isSilver ? stonePcs : diamondPcs;
  const purityLine = isSilver ? `\nINV;POINT;56;360;7;7;"${purity}"` : '';

  return `<xpml><page quantity='0' pitch='18.0 mm'></xpml>!PTX_SETUP
ENGINE-WIDTH;3941:LENGTH;710:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
<xpml></page></xpml><xpml><page quantity='1' pitch='18.0 mm'></xpml>~CREATE;FORM-0;51
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;${pcValue}
STOP
RFWTAG;${epcBits};EPC
${epcBits};H;*${epcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;109;775;7;7;"${designLabel}"
INV;POINT;79;775;7;7;"G.WT :"
INV;POINT;53;775;7;7;"S.WT :"
INV;POINT;23;775;7;7;"N.WT :"
INV;POINT;79;720;7;7;"${grossWt}"
INV;POINT;53;720;7;7;"${stoneWt}"
INV;POINT;23;720;7;7;"${netWt}"
INV;POINT;79;640;7;7;"${pcsLabel}"
INV;POINT;53;640;7;7;"PCS :"
INV;POINT;23;640;7;7;"MAK @"
INV;POINT;79;570;7;7;"${pcsValue}"
INV;POINT;53;580;7;7;"${stonePcs}"
INV;POINT;23;581;7;7;"${makingCharge}"
INV;POINT;102;499;7;7;"${productName}"
STOP
BARCODE
C128B;INV;XRD1:1:2:2:3:3:4:4;H3.7;55;370
"${barcodePayload}"
STOP
ALPHA
INV;POINT;19;477;7;7;"${itemCode}"
${purityLine}
STOP
END
~EXECUTE;FORM-0;1
<xpml></page></xpml>
~NORMAL
~DELETE FORM;FORM-0
`;
};
// Generate PRN for LS000443 - Gold Category (matches client sample layout)
const generateLS000443GoldPrn = (item) => {
  const itemCode = item.ItemCode || '';
  const barcodeValue = item.BarcodeValue || item.Barcode || itemCode;
  const grossWt = item.GrossWt || item.GrossWeight || '0.610';
  const purityName = item.PurityName || item.Purity || '18K GOLD PENDANT';
  let rawEpcHex = stringToHex(barcodeValue);

  // Pad to 20 characters (80 bits) for EPC
  if (rawEpcHex.length < 20) {
    rawEpcHex = rawEpcHex.padStart(20, "0");
  } else if (rawEpcHex.length > 20) {
    rawEpcHex = rawEpcHex.substring(0, 20);
  }

  // Format barcode: & prefix + alpha prefix + apostrophe + numeric suffix
  const formattedBarcode = (() => {
    const { prefix, suffix } = splitItemCodeForBarcode(barcodeValue);
    if (suffix) return `&${prefix}'${suffix}`;
    return `&${barcodeValue}`;
  })();

  return `!PTX_SETUP
ENGINE-WIDTH;2838:LENGTH;1380:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
~CREATE;FORM-0;99
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;*2C00*
STOP
RFWTAG;80;EPC
80;H;*${rawEpcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;187;543;7;8;"G.Wt :"
INV;POINT;187;473;7;7;"${grossWt}"
INV;POINT;216;543;7;7;"${purityName}"
STOP
BARCODE
C128B;INV;XRD1:1:2:2:3:3:4:4;H3.18;70;381
"${barcodeValue}"
STOP
ALPHA
INV;POINT;39;501;7;7;"${itemCode}"
INV;POINT;190;316;7;7;"LASHEEN JEWELLERY"
STOP
END
~EXECUTE;FORM-0;1

~NORMAL
~DELETE FORM;FORM-0
`;
};

// Generate PRN for LS000443 - Diamond Category (New template)
const generateLS000443DiamondPrn = (item) => {
  const itemCode = item.ItemCode || '';
  const barcodeValue = item.BarcodeValue || item.Barcode || itemCode;
  const vendorName = item.VendorName || '';
  const purityName = item.PurityName || item.Purity || '';
  const description = item.Description || '';
  const mrp = item.MRP || item.FixedAmt || item.CounterCode || '';
  const grossWt = item.GrossWt || item.GrossWeight || '0.000';
  const dWt = item.TotalDiamondWeight || item.DiamondWt || '0.000';
  const oWt = item.TotalStoneWeight || item.StoneWt || '0.000';
  const { epcHex: rawEpcHex } = calculateEpcMemory(stringToHex(barcodeValue));

  const isGrossWtVisible = parseFloat(grossWt) > 0;
  const isDWtVisible = parseFloat(dWt) > 0;
  const isOWtVisible = parseFloat(oWt) > 0;

  return `!PTX_SETUP
ENGINE-WIDTH;2838:LENGTH;1380:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
~CREATE;FORM-0;99
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;*3400*
STOP
RFWTAG;96;EPC
96;H;*${rawEpcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
${isGrossWtVisible ? `INV;POINT;237;515;8;7;"G.Wt :"\nINV;POINT;240;458;7;7;"${grossWt}"` : ''}
${isDWtVisible ? `INV;POINT;219;515;7;7;"D.Wt :"\nINV;POINT;220;456;7;7;"${dWt}"` : ''}
${isOWtVisible ? `INV;POINT;199;515;7;7;"O.Wt :"\nINV;POINT;199;455;7;7;"${oWt}"` : ''}
INV;POINT;177;515;7;7;"${vendorName}"
INV;POINT;157;536;6;6;"${description}"
INV;POINT;117;531;7;7;"LJ"
INV;POINT;117;489;7;7;"${mrp}"
INV;POINT;94;531;7;7;"${purityName}"
INV;POINT;71;531;7;7;"${itemCode}"
STOP
BARCODE
C128B;INV;XRD1:1:2:2:3:3:4:4;H3.9;36;380
"${barcodeValue}"
STOP
ALPHA
INV;POINT;192;306;7;7;"LASHEEN JEWELLERY"
STOP
END
~EXECUTE;FORM-0;1

~NORMAL
~DELETE FORM;FORM-0
`;
};

// Exact LS000431 baseline PRN from DELHILOGOOPNew (1).prn (byte-preserved via base64)
const LS000431_BASE_PRN_B64 = "PHhwbWw+PHBhZ2UgcXVhbnRpdHk9JzAnIHBpdGNoPScyNy4wIG1tJz48L3hwbWw+IVBUWF9TRVRVUA0KRU5HSU5FLVdJRFRIOzI0ODM6TEVOR1RIOzEwNjU6TUlSUk9SOzAuDQpQVFhfRU5EDQp+UEFQRVI7Uk9UQVRFIDANCn5DT05GSUcNClVQQyBERVNDRU5ERVJTOzANCkVORA0KflBBUEVSO0xBQkVMUyAyO01FRElBIDENCn5QQVBFUjtGRUVEIFNISUZUIDA7SU5URU5TSVRZIDA7U1BFRUQgSVBTIDY7U0xFVyBJUFMgNjtUWVBFIDANCn5QQVBFUjtDVVQgMDtQQVVTRSAwO1RFQVIgMA0KfkNPTkZJRw0KQ0hFQ0sgRFlOQU1JQyBCQ0Q7MA0KU0xBU0ggWkVSTzswDQpVUFBFUkNBU0U7MA0KQVVUTyBXUkFQOzANCkhPU1QgRk9STSBMRU5HVEg7MQ0KRU5EDQo8eHBtbD48L3BhZ2U+PC94cG1sPjx4cG1sPjxwYWdlIHF1YW50aXR5PScxJyBwaXRjaD0nMjcuMCBtbSc+PC94cG1sPn5MT0dPO0xPR08tMDtQQ1gNCgoFAQEAAAAAKQAdACwBLAEAAAD///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQYAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwcDEAMH/gMQAf7/B/bd/wf9/f8H3t1/B/7/G/8HwAMH/wcADwf/BwAB/gADB/4AAP8IAf4AAHsIAf4AADMIAf4DEAH/BwB/B4cH+AMH/weAfweHB/gHB/8HwH8HAwf4Dwf/B+A/BwMH8B8H/wfwHwcDB+A/B/8H+A8HhwfAfwf/B/wHB88HgP8H/wf+Awf/BwH/B/8H/wcB/gML/wf/B4D8Bwv/B/8HwHgPC/8H/wfgMB8L/wf/B/AAPwv/B/8H+AB/C/8L/AD/C/8L/gH/C/8L/wcDD/8L/weHD/8L/wfPD/35SQVNURVJFTkQNCkVORA0KfkNSRUFURTtGT1JNLTA7NzYNClNDQUxFO0RPVDsyMDM7MjAzDQpJU0VUOydVVEY4Jw0KUkZXVEFHOzE2O1BDDQoxNjtIOyoxQzAwKg0KU1RPUA0KUkZXVEFHOzQ4O0VQQw0KNDg7SDsqNTM0NjQ5MzMzOTM3Kg0KU1RPUA0KRk9OVDtGQUNFIDkyMjUwO0JPTEQgMDtTTEFOVCAwDQpBTFBIQQ0KSU5WO1BPSU5UOzE2MDsxOTQ7Njs4OyJPUEoiDQpJTlY7UE9JTlQ7MTYwOzEwMzs2OzExOyJESVYiDQpJTlY7UE9JTlQ7MTMyOzE5NDs2Ozk7IlNGSTM5NyINCklOVjtQT0lOVDsxMzI7MTAzOzY7OTsiMVBDIg0KSU5WO1BPSU5UOzE4ODsxOTU7Njs4OyJTSUxWRVIgRkFOQ1kgSVRFTSINClNUT1ANCkJBUkNPREUNCkMxMjhCO0lOVjtYUkQxOjE6MjoyOjM6Mzo0OjQ7SDMuMTc7MzE7MzMNCiIOJlNGSTM5NyINClNUT1ANCkFMUEhBDQpJTlY7UE9JTlQ7Nzc7MTk3OzY7OTsiTVNSUDoiDQpJTlY7UE9JTlQ7Nzk7MTE3OzY7MTA7IlJzIg0KSU5WO1BPSU5UOzc5OzgwOzY7ODsiMjAxMDAvLSINCklOVjtQT0lOVDs4Ozk5OzY7ODsiOTk5Ig0KU1RPUA0KTE9HTw0KMzA7MTUyO0xPR08tMA0KU1RPUA0KRU5EDQp+RVhFQ1VURTtGT1JNLTA7MQ0KPHhwbWw+PC9wYWdlPjwveHBtbD4NCn5OT1JNQUwNCn5ERUxFVEUgRk9STTtGT1JNLTANCn5ERUxFVEUgTE9HTztMT0dPLTANCg==";

const decodeBase64Latin1 = (base64) => {
  const binary = atob(base64);
  return Array.from(binary, (ch) => String.fromCharCode(ch.charCodeAt(0))).join('');
};

// Generate PRN for LS000431 by replacing only dynamic fields in exact base file
const generateLS000431Prn = (item) => {
  const price = item.MRP || item.FixedAmt || '0';
  const purity = item.Purity || item.PurityName || '';
  const itemCode = item.ItemCode || '';
  const productName = item.ProductName || '';
  const description = String(
    item.Description || item.description || productName || ''
  )
    .replace(/"/g, ' ')
    .trim();
  const vendorName = String(item.VendorName || item.Vendor || item.vendor_id || '').trim();
  const epcHex = toHex(itemCode).padStart(12, '0').substring(0, 12);
  const barcodePrefix = String.fromCharCode(14);

  let prn = decodeBase64Latin1(LS000431_BASE_PRN_B64);
  prn = prn.replace("*534649333937*", `*${epcHex}*`);
  prn = prn.replaceAll('"SFI397"', `"${itemCode}"`);
  prn = prn.replaceAll('"OP16P0426"', `"${description}"`);
  prn = prn.replaceAll('"OP10B0426"', `"${description}"`);
  prn = prn.replace('"SILVER FANCY ITEM"', `"${productName}"`);
  prn = prn.replace('"DIV"', `"${vendorName || 'DIV'}"`);
  prn = prn.replace('"20100/-"', `"${price}/-"`);
  prn = prn.replace('"999"', `"${purity}"`);
  prn = prn.replace(`${barcodePrefix}&SFI397`, `${barcodePrefix}&${itemCode}`);
  prn = prn.split(`${barcodePrefix}&OP16P0426`).join(`${barcodePrefix}&${description}`);
  prn = prn.split(`${barcodePrefix}&OP10B0426`).join(`${barcodePrefix}&${description}`);
  return prn;
};
/** Escape text embedded in PRN quoted strings */
const prnQuote = (value) => String(value ?? '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');

const formatWeight3 = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0.000';
  return n.toFixed(3);
};

const formatDiamondCt = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0.00 Ct';
  return `${n.toFixed(2)} Ct`;
};

const formatDiamondCtLower = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0.00 ct';
  return `${n.toFixed(2)} ct`;
};

/** Design label for LS000533 bottom field — matches grid "Design" column (e.g. 1pt, 1.5pt, 3pt) */
const resolveLS000533DesignLabel = (item) => {
  const designName = String(
    item.DesignName || item.Design || item.design || item.design_name || ''
  ).trim();
  if (designName) return designName;

  const designId = item.DesignId ?? item.design_id ?? item.DesignID ?? '';
  if (designId !== '' && designId != null && String(designId).trim() !== '0') {
    return String(designId).trim();
  }

  return '';
};

/** Purity line on LS000533 label (e.g. "14kt") */
const resolveLS000533Purity = (item) =>
  String(item.PurityName || item.Purity || item.purity || '').trim();

/** Description line on LS000533 label (e.g. "7.25in 155pc") */
const resolveLS000533Description = (item) => {
  const base = String(
    item.Description || item.description || item.Size || item.size || item.ProductName || ''
  ).trim();
  const pcsRaw =
    item.TotalStonePieces ??
    item.StonePcs ??
    item.StonePieces ??
    item.TotalDiamondPieces ??
    item.DiamondPcs ??
    item.Pieces ??
    item.pieces ??
    '';
  const pcsNum = parseInt(pcsRaw, 10);
  if (!Number.isNaN(pcsNum) && pcsNum > 0 && !/\bpc\b/i.test(base)) {
    return base ? `${base} ${pcsNum}pc` : `${pcsNum}pc`;
  }
  return base;
};

/** Stone weight line on LS000533 stone label (e.g. "1.25pt") */
const resolveLS000533StoneWeightLabel = (item) => {
  const raw = item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? '';
  const n = parseFloat(raw);
  if (Number.isNaN(n) || n <= 0) return '';
  const value = Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2)));
  return `${value}pt`;
};

/** Stone weight value for LS000533 stone QR (e.g. "1.25") */
const resolveLS000533StoneWeightQr = (item) => {
  const raw = item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? '';
  const n = parseFloat(raw);
  if (Number.isNaN(n) || n <= 0) return '0';
  return String(parseFloat(n.toFixed(2)));
};

/** Diamond weight value for LS000533 QR (e.g. "15.00") */
const resolveLS000533DiamondWeightQr = (item) => {
  const raw =
    item.TotalDiamondWeight ?? item.DiamondWt ?? item.DiamondWeight ?? item.diamondweight ?? '';
  const n = parseFloat(raw);
  if (Number.isNaN(n) || n <= 0) return '0';
  return String(parseFloat(n.toFixed(2)));
};

const resolveLS000533ProductCode = (item) =>
  String(
    item.ProductCode ||
    item.productCode ||
    item.PacketName ||
    item.packet_name ||
    item.ProductName ||
    item.CategoryName ||
    ''
  ).trim();

/** Product name printed on LS000533 and appended to the QR */
const resolveLS000533ProductName = (item) =>
  String(item.ProductName || item.productName || item.CategoryName || '').trim();

const resolveLS000533DesignCode = (item) =>
  String(item.DesignName || item.Design || item.design || item.design_name || '').trim();

/** PWY line on LS000533 stone label — uses Design Name */
const resolveLS000533Pwy = (item) =>
  String(
    item.DesignName || item.Design || item.design || item.design_name || item.DesignId || ''
  ).trim();

/** ASCII EPC memory for LS000533 — dynamic PC + EPC bank, no leading zeros */
const calculateAsciiEpcMemory = (text) => {
  const rawHex = stringToHex(String(text || '').trim());
  return calculateEpcMemory(rawHex);
};

/** Code128B payload: FNC1 (0x0E) + & + item code (matches client sample `&FLX-4P1.5FD`) */
const formatLS000533C128BPayload = (itemCode) => {
  const v = String(itemCode || '').trim();
  return `${String.fromCharCode(14)}&${v}`;
};

/** Hallmark amount for LS000533 label display and QR */
const resolveLS000533HallmarkAmount = (item) =>
  String(
    item?.HallmarkAmount ??
    item?.hallmarkAmount ??
    item?.HallmarkAmt ??
    item?.hallmarkAmt ??
    ''
  ).trim();

/** Code128C payload: FNC1 (0x0E) + apostrophe + numeric pairs from item code */
const formatLS000533C128CPayload = (item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  if (!itemCode) return `${String.fromCharCode(14)}'00`;

  // Pure numeric codes use C128C directly
  if (/^\d+$/.test(itemCode)) {
    const digits = itemCode.length % 2 === 0 ? itemCode : `0${itemCode}`;
    return `${String.fromCharCode(14)}'${digits}`;
  }

  // Alphanumeric codes: encode numeric suffix, or full code via C128B-style payload
  const { suffix } = splitItemCodeForBarcode(itemCode);
  if (suffix && /^\d+$/.test(suffix)) {
    const digits = suffix.length % 2 === 0 ? suffix : `0${suffix}`;
    return `${String.fromCharCode(14)}'${digits}`;
  }

  return formatLS000533C128BPayload(itemCode);
};

/** Hallmark amount printed on the LS000533 stone label */
const resolveLS000533HallmarkAmountQr = (item) => {
  const raw = resolveLS000533HallmarkAmount(item);
  if (!raw) return '0';
  const amount = parseFloat(raw);
  if (!Number.isNaN(amount)) {
    return Number.isInteger(amount) ? String(amount) : String(parseFloat(amount.toFixed(2)));
  }
  return raw;
};

const ls000533Pick = (item, keys) => {
  for (const key of keys) {
    const value = item?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return '';
};

/** Skip master ids (107, 216) when the stock row also has the display name. */
const ls000533PickLabel = (item, keys) => {
  let idFallback = '';
  for (const key of keys) {
    const value = item?.[key];
    if (value === undefined || value === null || String(value).trim() === '') continue;
    if (/^-?\d+$/.test(String(value).trim())) {
      if (!idFallback) idFallback = value;
      continue;
    }
    return value;
  }
  return idFallback;
};

/** QR values have no spaces. Fields are joined as value|value. */
const ls000533QrText = (value) => String(value ?? '').replace(/\s+/g, '');

/** Append pt / pc / ct. Keeps an existing suffix and does not add a space. */
const ls000533QrWithUnit = (value, unit) => {
  const text = ls000533QrText(value);
  if (!text) return '';
  if (text.toLowerCase().endsWith(unit)) return text;
  const numeric = text.replace(/,/g, '');
  if (/^-?\d+(\.\d+)?$/.test(numeric)) {
    const n = parseFloat(numeric);
    const shown = Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2)));
    return `${shown}${unit}`;
  }
  return `${text}${unit}`;
};

/**
 * LS000533 QR matches the client sheet order:
 * Bar Code | D. code | Item | Color | Pt | Pcs | Dia wt | Size | Nt Wt
 * Template keys: product_id, Itemcode, product_code, design_id,
 * HallmarkAmount+pt, MRP+pc, diamondweight+ct, description, netwt
 */
const formatLS000533StoneQrPayload = (item) => {
  const barCode = ls000533QrText(
    ls000533PickLabel(item, [
      'ProductName',
      'productName',
      'Product',
      'BarCode',
      'Barcode',
      'product_id',
      'ProductId',
      'ProductID',
    ])
  );
  const itemCode = ls000533QrText(
    ls000533Pick(item, ['Itemcode', 'ItemCode', 'itemCode', 'itemcode'])
  );
  const productCode = ls000533QrText(
    ls000533PickLabel(item, ['product_code', 'ProductCode', 'productCode'])
  );
  const color = ls000533QrText(
    ls000533PickLabel(item, [
      'DesignName',
      'designName',
      'Design',
      'design',
      'Color',
      'design_id',
      'DesignId',
      'designId',
    ])
  );
  const pt = ls000533QrWithUnit(
    ls000533Pick(item, ['HallmarkAmount', 'hallmarkAmount', 'HallmarkAmt', 'hallmarkAmt']),
    'pt'
  );
  const pcs = ls000533QrWithUnit(ls000533Pick(item, ['MRP', 'Mrp', 'mrp']), 'pc');
  const diaWt = ls000533QrWithUnit(
    ls000533Pick(item, [
      'diamondweight',
      'DiamondWeight',
      'DiamondWt',
      'diamondWt',
      'TotalDiamondWeight',
    ]),
    'ct'
  );
  const size = ls000533QrText(
    ls000533Pick(item, ['description', 'Description', 'Size', 'size'])
  );
  const netWt = ls000533QrText(
    ls000533Pick(item, ['netwt', 'NetWt', 'NetWeight', 'netWeight'])
  );

  return [barCode, itemCode, productCode, color, pt, pcs, diaWt, size, netWt].join('|');
};

const resolveLS000533PrnVariant = (item) => {
  const stoneWt = parseFloat(
    item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? 0
  );
  const stonePcs = parseInt(
    item.TotalStonePieces ?? item.StonePcs ?? item.StonePieces ?? 0,
    10
  );
  if ((!Number.isNaN(stoneWt) && stoneWt > 0) || (!Number.isNaN(stonePcs) && stonePcs > 0)) {
    return 'stone';
  }
  return 'standard';
};

/** QR payload for LS000533 standard label — same field order as stone QR */
const formatLS000533QrPayload = (item) => formatLS000533StoneQrPayload(item);

/** EPC text for LS000533 stone labels — matches C128C numeric suffix when present. */
const resolveLS000533StoneEpcSource = (item) => {
  const itemCode = String(item.RFIDCode || item.ItemCode || '').trim();
  if (!itemCode) return '';
  if (/^\d+$/.test(itemCode)) return itemCode;

  const { suffix } = splitItemCodeForBarcode(itemCode);
  if (suffix && /^\d+$/.test(suffix)) return suffix;

  return itemCode;
};

/** 48-bit ASCII EPC memory for LS000533 stone labels (same as standard label). */
const resolveLS000533StoneEpcMemory = (item) => {
  const epcSource = resolveLS000533StoneEpcSource(item);
  return calculateAsciiEpcMemory(epcSource);
};

// LS000533 — diamond / fancy label (ENGINE 3941×710, RFID 96-bit EPC, QR + C128B)
const generateLS000533Prn = (item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const barcodeValue = String(item.RFIDCode || item.Barcode || item.BarcodeValue || itemCode).trim();
  const grossWt = formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt ?? item.TWt);
  const diamondWt = formatDiamondCt(
    item.TotalDiamondWeight ?? item.DiamondWt ?? item.DiamondWeight ?? item.diamondweight
  );
  const purity = prnQuote(resolveLS000533Purity(item));
  const description = prnQuote(resolveLS000533Description(item));
  const designLabel = prnQuote(resolveLS000533DesignLabel(item));
  const productName = prnQuote(resolveLS000533ProductName(item));
  // Full HallmarkAmount text (keep units like PT) — shown to the right of design
  const hallmarkDisplay = prnQuote(resolveLS000533HallmarkAmount(item));
  const qrPayload = prnQuote(formatLS000533QrPayload(item));
  const { epcBits, pcValue, epcHex } = calculateAsciiEpcMemory(itemCode || barcodeValue);
  const c128Payload = formatLS000533C128BPayload(itemCode);

  return `!PTX_SETUP
ENGINE-WIDTH;3941:LENGTH;710:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
~CREATE;FORM-0;51
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;${pcValue}
STOP
RFWTAG;${epcBits};EPC
${epcBits};H;*${epcHex}*
STOP
FONT;FACE 92250;BOLD 1;SLANT 0
ALPHA
INV;POINT;116;778;8;9;"${productName}"
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;90;778;7;8;"Wt :"
INV;POINT;90;728;7;7;"${grossWt}"
INV;POINT;59;780;7;7;"Dw :"
INV;POINT;59;728;7;7;"${diamondWt}"
INV;POINT;24;693;7;7;"${purity}"
INV;POINT;24;780;7;7;"${description}"
STOP
BARCODE
QRCODE;INV;XD2;T2;E0;M0;I0;24;558
"${qrPayload}"
STOP
ALPHA
INV;POINT;119;615;7;7;"${designLabel}"
INV;POINT;119;585;7;7;"${hallmarkDisplay}"
STOP
BARCODE
C128B;INV;XRD1:1:2:2:3:3:4:4;H4.8;49;326
"${c128Payload}"
STOP
END
~EXECUTE;FORM-0;1

~NORMAL
~DELETE FORM;FORM-0
`;
};

// LS000533 — stone label (client sample: QR + C128C + PWY, RFID PC/EPC at bottom)
const generateLS000533StonePrn = (item) => {
  const grossWt = formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt ?? item.TWt);
  const diamondWt = formatDiamondCtLower(
    item.TotalDiamondWeight ?? item.DiamondWt ?? item.DiamondWeight ?? item.diamondweight
  );
  const purity = prnQuote(resolveLS000533Purity(item));
  const description = prnQuote(resolveLS000533Description(item));
  const stoneWeightLabel = prnQuote(resolveLS000533StoneWeightLabel(item));
  const pwy = prnQuote(resolveLS000533Pwy(item));
  const hallmarkDisplay = prnQuote(resolveLS000533HallmarkAmountQr(item));
  const qrPayload = prnQuote(formatLS000533StoneQrPayload(item));
  const { epcBits, pcValue, epcHex } = resolveLS000533StoneEpcMemory(item);
  const c128Payload = formatLS000533C128CPayload(item);

  return `<xpml><page quantity='0' pitch='18.0 mm'></xpml>!PTX_SETUP
ENGINE-WIDTH;3941:LENGTH;710:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
<xpml></page></xpml><xpml><page quantity='1' pitch='18.0 mm'></xpml>~CREATE;FORM-0;51
SCALE;DOT;203;203
ISET;'UTF8'
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;47;792;7;7;"Dwt :"
INV;POINT;47;741;7;7;"${diamondWt}"
INV;POINT;19;685;6;6;"${purity}"
INV;POINT;19;792;6;6;"${description}"
STOP
BARCODE
QRCODE;INV;XD2;T2;E0;M0;I0;20;555
"${qrPayload}"
STOP
BARCODE
C128C;INV;XRD2:2:4:4:6:6:8:8;H4.8;49;368
"${c128Payload}"
STOP
ALPHA
INV;POINT;80;788;8;9;"Wt :"
INV;POINT;80;748;8;8;"${grossWt}"
INV;POINT;115;788;8;8;"${hallmarkDisplay}"
INV;POINT;115;660;8;8;"${pwy}"
INV;POINT;117;608;8;8;"${stoneWeightLabel}"
STOP
RFWTAG;16;PC
16;H;${pcValue}
STOP
RFWTAG;${epcBits};EPC
${epcBits};H;*${epcHex}*
STOP
END
~EXECUTE;FORM-0;1
<xpml></page></xpml>

~NORMAL
~DELETE FORM;FORM-0
`;
};

const formatWeight2 = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0.00';
  return n.toFixed(2);
};

/** Melting / purity line on LS000544 label (e.g. "916") */
const resolveLS000544Melting = (item) =>
  String(item.Purity || item.PurityName || item.purity || '').trim();

/** HUID value line on LS000544 — maps from Description (e.g. "AA6754") */
const resolveLS000544HuidValue = (item) =>
  String(
    item.Description ||
    item.description ||
    item.HUIDCode ||
    item.HallmarkAmount ||
    ''
  ).trim();

// LS000544 — mangalsutra label (ENGINE 3941×710, RFID 48-bit EPC, QR)
const generateLS000544Prn = (item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const productName = prnQuote(item.ProductName || item.CategoryName || '');
  const grossWt = prnQuote(formatWeight2(item.GrossWt ?? item.GrossWeight ?? item.grosswt));
  const netWt = prnQuote(formatWeight2(item.NetWt ?? item.netwt));
  const size = prnQuote(String(item.MRP ?? item.Size ?? item.size ?? '').trim());
  const melting = prnQuote(resolveLS000544Melting(item));
  const huidValue = prnQuote(resolveLS000544HuidValue(item));
  const displayCode = prnQuote(itemCode);
  const { epcBits, pcValue, epcHex } = calculateAsciiEpcMemory(itemCode);

  return `!PTX_SETUP
ENGINE-WIDTH;3941:LENGTH;710:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
~CREATE;FORM-0;51
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;${pcValue}
STOP
RFWTAG;${epcBits};EPC
${epcBits};H;*${epcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;120;777;7;7;"${productName}"
INV;POINT;97;778;7;8;"Gross wt:"
INV;POINT;76;778;7;8;"Net wt:"
INV;POINT;53;778;7;7;"Size:"
INV;POINT;30;778;7;8;"Melting:"
INV;POINT;97;684;7;8;"${grossWt}"
INV;POINT;76;684;7;7;"${netWt}"
INV;POINT;53;685;7;7;"${size}"
INV;POINT;31;685;7;7;"${melting}"
INV;POINT;8;685;7;8;"${huidValue}"
INV;POINT;8;777;7;7;"HUID:"
STOP
BARCODE
QRCODE;INV;XD4;T2;E0;M0;I0;42;370
"${displayCode}"
STOP
ALPHA
INV;POINT;13;442;7;7;"${displayCode}"
STOP
END
~EXECUTE;FORM-0;1

~NORMAL
~DELETE FORM;FORM-0
`;
};

// Generate PRN for LS000443 - Silver Category (New template)
const generateLS000443SilverPrn = (item) => {
  const itemCode = item.ItemCode || '';
  const barcodeValue = item.BarcodeValue || item.Barcode || itemCode;
  const purityName = item.PurityName || item.Purity || 'SILVER NECKLASE';
  const grossWt = item.GrossWt || item.GrossWeight || '0.610';
  const { epcHex: rawEpcHex } = calculateEpcMemory(stringToHex(barcodeValue));

  // Format barcode: & prefix + alpha prefix + apostrophe + suffix
  const formattedBarcode = (() => {
    const { prefix, suffix } = splitItemCodeForBarcode(barcodeValue);
    if (suffix) return `&${prefix}'${suffix}`;
    return `&${barcodeValue}`;
  })();

  return `!PTX_SETUP
ENGINE-WIDTH;2838:LENGTH;1380:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
~CREATE;FORM-0;99
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;*3400*
STOP
RFWTAG;96;EPC
96;H;*${rawEpcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;192;538;7;8;"GWt :"
INV;POINT;192;472;7;7;"${grossWt}"
INV;POINT;218;538;7;7;"${purityName}"
STOP
BARCODE
C128B;INV;XRD1:1:2:2:3:3:4:4;H3.17;81;390
"${barcodeValue}"
STOP
ALPHA
INV;POINT;48;511;7;7;"${itemCode}"
INV;POINT;193;323;7;7;"LASHEEN JEWELLERY"
STOP
END
~EXECUTE;FORM-0;1

~NORMAL
~DELETE FORM;FORM-0
`;
};

// Exact LS000488 baseline PRN ("SanpreetTestDemo") with embedded PCX logo — byte-preserved via base64.
// Only the dynamic fields (RFID memory + item code) are swapped at print time; the logo bytes stay untouched.
const LS000488_BASE_PRN_B64 = "PHhwbWw+PHBhZ2UgcXVhbnRpdHk9JzAnIHBpdGNoPScxOC4wIG1tJz48L3hwbWw+IVBUWF9TRVRVUA0KRU5HSU5FLVdJRFRIOzE3NzQ6TEVOR1RIOzcxMDpNSVJST1I7MC4NClBUWF9FTkQNCn5QQVBFUjtST1RBVEUgMA0KfkNPTkZJRw0KVVBDIERFU0NFTkRFUlM7MA0KRU5EDQp+UEFQRVI7TEFCRUxTIDI7TUVESUEgMQ0KflBBUEVSO0ZFRUQgU0hJRlQgMDtJTlRFTlNJVFkgMTU7U1BFRUQgSVBTIDI7U0xFVyBJUFMgNjtUWVBFIDANCn5QQVBFUjtDVVQgMDtQQVVTRSAwO1RFQVIgMA0KfkNPTkZJRw0KQ0hFQ0sgRFlOQU1JQyBCQ0Q7MA0KU0xBU0ggWkVSTzswDQpVUFBFUkNBU0U7MA0KQVVUTyBXUkFQOzANCkhPU1QgRk9STSBMRU5HVEg7MQ0KRU5EDQo8eHBtbD48L3BhZ2U+PC94cG1sPjx4cG1sPjxwYWdlIHF1YW50aXR5PScxJyBwaXRjaD0nMTguMCBtbSc+PC94cG1sPn5MT0dPO0xPR08tMDtQQ1gNCgoFAQEAAAAAZAAqACwBLAEAAAD///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQ4AAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAfcH/wd+/we/C/8H9wfvC/33C/3HB/cH+P77C/33B48H7vH/C/3PB/cH+f5zC/7nB98Hbwf7D/8L/v8T/wfvC/3/D/87/zv+7wf7B7sHvwd7J/8H9t8Hvwf3B78n/fb+vtX3J/73B/6+9fn/G/8Hfwf/B3cHPr63Cf8b/n8H/XcHdbXV9f8b/D8H/y//B/g/B/8r/wfDB/A/B/8L/wfg/wv/B/gPC/wAYD8H/wcAAPB/B/D/B8AB/wfx/AAfB/4/B/D8Pwfw/wePB/B/B+cH/wcAHwf+/wf4/h8H8P8HHwf4PwfPB/4APwf8/wfw/wcPB/D/Bz8H/D8Hnwf8AH8H/f8H8P8HDwfw/n8H/h8HvwfwAf8H/wf/B/D/B4cH8P5/B/4fB/8HwAH/B/8H/wfw/wfDB/D+/wf/Bx8H/wcAEP8H/wf/B/D/B8MH8P7/B/8HHwf8AHD/B/8H/wfw/wfh8P7/B/8HHwf4AfD/B/8H/wfw/wfh8P7/B/8HHwfADwfwfwf/B/8H8P8H8PD+/wf/Bx8HAD8H+H8H/wf/B/D/B/Dw/v8H/wccAP8H+H8H/wf/B/D/B/hw/v8H/wcABwf/B/h/B/8HgAD/B+AA/v8H/wcAHwf/B/h/B/8HgAD/B4MH8P7/B/gA/wf/B/B/B/8H/wfw/wcPB/D+/wfADwv/B/B/B/8H/wfw/h8H8P78AB8L/wfw/wf/B/cH8P4fB/D+gAcHHwv/B/D/B/8H8DD8Hwfw4AB/Bx8L/wfw/wf/B/AAHD8HgAAPB/8HHwv/B/H/B/8H8xAABv8H/wcfC/8H4f8H/wf/BwMMAP7/B/8HHwffB/8H4wv/B/8H8P4fB/D+/wf/Bx8H3wf/B8ML/v8H8P8HHwfw/v8H/wcPB88H/weHC/5/B/D/Bw8H8P7/B/8HDwfHB/8HDwv+Pwfw/weHB/D+/wf/Bw8H8wf+Hwv+AAA/B+AAfv8H/weDB/wAfwv/B4AAHwf+EH8T/wcDD/35SQVNURVJFTkQNCkVORA0KfkNSRUFURTtGT1JNLTA7NTENClNDQUxFO0RPVDsyMDM7MjAzDQpJU0VUOydVVEY4Jw0KUkZXVEFHOzE2O1BDDQoxNjtIOyoyQzAwKg0KU1RPUA0KUkZXVEFHOzgwO0VQQw0KODA7SDsqMzYzNDM4MzEyRDMxMkQzNTMxMzAqDQpTVE9QDQpGT05UO0ZBQ0UgOTIyNTA7Qk9MRCAwO1NMQU5UIDANCkFMUEhBDQpJO0lOVjtQT0lOVDs2MzszMzc7ODs4OyswMDAwMDAwMDAxOyI2NDgxLTEtNTEzIg0KU1RPUA0KTE9HTw0KNTA7NjI7TE9HTy0wDQpTVE9QDQpFTkQNCn5FWEVDVVRFO0ZPUk0tMDsxDQo8eHBtbD48L3BhZ2U+PC94cG1sPg0Kfk5PUk1BTA0KfkRFTEVURSBGT1JNO0ZPUk0tMA0KfkRFTEVURSBMT0dPO0xPR08tMA0K";

// LS000488 — SanpreetAtwal label with client logo + single item-code field.
// Reuses the exact approved PRN (incl. embedded PCX logo) and swaps only dynamic fields.
const generateLS000488Prn = (item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const displayCode = prnQuote(itemCode);
  const { epcBits, pcValue, epcHex } = calculateAsciiEpcMemory(itemCode);

  let prn = decodeBase64Latin1(LS000488_BASE_PRN_B64);

  // Print a single label (sample file had LABELS 2, which duplicates the form across the web)
  prn = prn.replace('~PAPER;LABELS 2;MEDIA 1', '~PAPER;LABELS 1;MEDIA 1');

  // RFID memory (PC + EPC bank) — sized to the item code, so it adapts to any code length
  prn = prn.replace('16;H;*2C00*', `16;H;${pcValue}`);
  prn = prn.replace('RFWTAG;80;EPC', `RFWTAG;${epcBits};EPC`);
  prn = prn.replace('80;H;*363438312D312D353130*', `${epcBits};H;*${epcHex}*`);

  // Item code field — replace the sample's auto-increment field (`I;...;+0000000001;`)
  // with a plain ALPHA field so the text actually renders on the label
  prn = prn.replace(
    'I;INV;POINT;63;337;8;8;+0000000001;"6481-1-513"',
    `INV;POINT;63;337;8;8;"${displayCode}"`
  );

  return prn;
};

// LS000551 — diamond / fancy label (ENGINE 3941×710, RFID 96-bit EPC, QR + C128B)
const generateLS000551Prn = (item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const barcodeValue = String(item.RFIDCode || item.Barcode || item.BarcodeValue || itemCode).trim();
  const grossWt = formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt ?? item.TWt);
  const netWt = formatWeight3(item.NetWt ?? item.netwt ?? item.netweight);
  const stoneWt = formatWeight3(item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? 0);
  const totalStonePrice = formatWeight3(item.TotalStonePrice ?? item.TotalStoneAmount ?? item.totalstoneamount ?? 0);
  const purity = prnQuote(resolveLS000533Purity(item));
  const designLabel = prnQuote(resolveLS000533DesignLabel(item));
  const { epcBits, pcValue, epcHex } = calculateAsciiEpcMemory(itemCode || barcodeValue);
  return `
!PTX_SETUP
ENGINE-WIDTH;2641:LENGTH;1065:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1;CALIBRATE
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
<xpml></page></xpml><xpml><page quantity='1' pitch='27.0 mm'></xpml>~CREATE;FORM-0;76
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;${pcValue}
STOP
RFWTAG;${epcBits};EPC
${epcBits};H;*${epcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;183;192;7;7;"GWT :"
INV;POINT;183;118;7;8;"${grossWt}"
INV;POINT;163;192;7;7;"NWT :"
INV;POINT;163;118;7;7;"${netWt}"
INV;POINT;136;192;7;7;"STN :"
INV;POINT;136;118;7;8;"${stoneWt}"
INV;POINT;116;192;7;7;"TSTN :"
INV;POINT;116;118;7;9;"${totalStonePrice}"
STOP
BARCODE
QRCODE;INV;XD3;T2;E0;M0;I0;28;27
"${itemCode}"
STOP
ALPHA
INV;POINT;72;191;7;7;"${itemCode}"
INV;POINT;41;192;7;7;"${purity}"
INV;POINT;12;192;7;7;"${designLabel}"
STOP
END
~EXECUTE;FORM-0;1
<xpml></page></xpml>
~NORMAL
~DELETE FORM;FORM-0
`;
};

const formatPlainAmount = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0';
  return Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2)));
};

const formatDiamondCts2 = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0.00';
  return n.toFixed(2);
};

/** Making line on LS000680 — sample prints "%.20.00" */
const formatLS000680MakingPercent = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '%.0.00';
  return `%.${n.toFixed(2)}`;
};

const resolveLS000680DiamondWt = (item) =>
  item.TotalDiamondWeight ?? item.DiamondWt ?? item.DiamondWeight ?? item.diamondweight ?? '';

const resolveLS000680DiamondPcs = (item) => {
  const raw =
    item.TotalDiamondPieces ??
    item.DiamondPcs ??
    item.DiamondPieces ??
    0;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? '0' : String(n);
};

const firstDiamondEntry = (item) =>
  (Array.isArray(item?.Diamonds) && item.Diamonds[0]) ||
  (Array.isArray(item?.diamonds) && item.diamonds[0]) ||
  null;

const resolveLS000680DiamondColour = (item) => {
  const diamond = firstDiamondEntry(item);
  return String(
    item.DiamondColour ||
    item.DiamondColor ||
    item.diamondColour ||
    diamond?.DiamondColour ||
    diamond?.DiamondColor ||
    ''
  ).trim();
};

const resolveLS000680DiamondClarity = (item) => {
  const diamond = firstDiamondEntry(item);
  return String(
    item.DiamondClarity ||
    item.diamondClarity ||
    diamond?.DiamondClarity ||
    ''
  ).trim();
};

const resolveLS000680DesignCode = (item) =>
  String(
    item.DesignName ||
    item.Design ||
    item.design ||
    item.CollectionName ||
    item.VendorName ||
    ''
  ).trim();

/** Sample PC for a 64-bit EPC is *2400* = (wordCount << 11) | 0x0400. Hex is not zero-padded. */
const resolveLS000680EpcMemory = (itemCode) => {
  const epcHex = stringToHex(String(itemCode || '').trim());
  if (!epcHex) {
    return { epcBits: 48, pcValue: '*1C00*', epcHex: '' };
  }
  const words = Math.max(3, Math.ceil(epcHex.length / 4));
  const epcBits = words * 16;
  const pcWord = (words << 11) | 0x0400;
  const pcValue = `*${pcWord.toString(16).toUpperCase().padStart(4, '0')}*`;
  return { epcBits, pcValue, epcHex };
};

const formatLS000680BarcodePayload = (itemCode) => {
  const code = String(itemCode || '').trim();
  return `${String.fromCharCode(14)}&${code}`;
};

// LS000680 — diamond label (ENGINE 3941×710, client sample layout)
const generateLS000680Prn = (item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const productName = prnQuote(item.ProductName || item.CategoryName || '');
  const grossWt = prnQuote(formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt));
  const netWt = prnQuote(formatWeight3(item.NetWt ?? item.NetWeight ?? item.netwt));
  const diamondCts = `${prnQuote(formatDiamondCts2(resolveLS000680DiamondWt(item)))} cts\\`;
  const diamondPcs = `${prnQuote(resolveLS000680DiamondPcs(item))} \\`;
  const diamondColour = `${prnQuote(resolveLS000680DiamondColour(item))} \\`;
  const diamondClarity = prnQuote(resolveLS000680DiamondClarity(item));
  const price = prnQuote(formatPlainAmount(item.MRP ?? item.Price ?? item.TagPrice ?? 0));
  const purity = `${prnQuote(String(item.PurityName || item.Purity || item.purity || '').trim())} \\`;
  const designCode = prnQuote(resolveLS000680DesignCode(item));
  const makingPercent = prnQuote(
    formatLS000680MakingPercent(item.MakingPercentage ?? item.MakingPer ?? 0)
  );
  const makingCharge = prnQuote(
    formatPlainAmount(item.MakingFixedAmt ?? item.FixedAmt ?? item.MakingCharge ?? 0)
  );
  const { epcBits, pcValue, epcHex } = resolveLS000680EpcMemory(itemCode);
  const barcodePayload = formatLS000680BarcodePayload(itemCode);

  return `<xpml><page quantity='0' pitch='18.0 mm'></xpml>!PTX_SETUP
ENGINE-WIDTH;3941:LENGTH;710:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 0
~PAPER;INTENSITY 0;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
<xpml></page></xpml><xpml><page quantity='1' pitch='18.0 mm'></xpml>~CREATE;FORM-0;51
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;${pcValue}
STOP
RFWTAG;${epcBits};EPC
${epcBits};H;*${epcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;109;783;7;7;"${productName}"
INV;POINT;85;783;7;7;"G.W :"
INV;POINT;85;728;7;7;"${grossWt}"
INV;POINT;60;783;7;8;"Dia :"
INV;POINT;60;728;7;7;"${diamondCts}"
INV;POINT;35;783;7;7;"N.W :"
INV;POINT;35;728;7;7;"${netWt}"
INV;POINT;14;781;7;7;"PC - "
INV;POINT;14;728;7;7;"${diamondPcs}"
INV;POINT;14;699;7;7;"${diamondColour}"
INV;POINT;59;659;7;7;"${price}"
INV;POINT;14;652;7;7;"${diamondClarity}"
INV;POINT;42;505;7;7;"${purity}"
INV;POINT;42;444;7;7;"${designCode}"
INV;POINT;118;504;7;7;"${itemCode}"
INV;POINT;12;504;7;7;"${makingPercent}"
INV;POINT;12;427;7;7;"MC -"
INV;POINT;12;373;7;7;"${makingCharge}"
STOP
BARCODE
C128B;INV;XRD1:1:2:2:3:3:4:4;H3.11;72;396
"${barcodePayload}"
STOP
END
~EXECUTE;FORM-0;1
<xpml></page></xpml>
~NORMAL
~DELETE FORM;FORM-0
`;
};

const firstFilledText = (...values) => {
  for (const value of values) {
    const text = String(value ?? '').trim();
    if (text) return text;
  }
  return '';
};

// EPC follows the item-code hex. Pad only until the hex length is a multiple of 4.
// MSP11 -> 48 bits *1800* / *004D53503131*. GL31 -> 32 bits *1000* / *474C3331*.
const resolveLS000677EpcMemory = (itemCode) => {
  let epcHex = stringToHex(String(itemCode || '').trim()).replace(/[^0-9A-F]/g, '');
  if (!epcHex) {
    return { epcBits: 32, pcValue: '*1000*', epcHex: '00000000' };
  }

  if (epcHex.length % 4 !== 0) {
    const padLength = 4 - (epcHex.length % 4);
    epcHex = epcHex.padStart(epcHex.length + padLength, '0');
  }

  const epcBits = (epcHex.length / 2) * 8;
  const epcWords = epcBits / 16;
  const pcValue = `*${(epcWords << 11).toString(16).toUpperCase().padStart(4, '0')}*`;
  return { epcBits, pcValue, epcHex };
};

const resolveLS000677Purity = (item) => {
  const purity = firstFilledText(item.PurityName, item.Purity, item.purity);
  if (!purity) return '';
  return purity.endsWith(':') ? purity : `${purity}:`;
};

const resolveLS000677SizeMark = (item) => {
  const size = firstFilledText(item.Size, item.size);
  if (!size) return '';
  if (size.startsWith('(') && size.endsWith(')')) return size;
  return `(${size})`;
};

const resolveLS000677DiamondWt = (item) =>
  formatWeight3(
    item.DiamondWt ?? item.DiamondWeight ?? item.diamondweight ?? item.TotalDiamondWeight ?? 0
  );

const resolveLS000677Td = (item) => {
  const pcsRaw = item.TotalDiamondPieces ?? item.DiamondPcs ?? item.DiamondPieces ?? 0;
  const pcsNum = parseInt(pcsRaw, 10);
  const pcs = Number.isNaN(pcsNum) ? '0' : String(pcsNum);
  const weight = formatWeight3(
    item.TotalDiamondWeight ?? item.DiamondWt ?? item.DiamondWeight ?? item.diamondweight ?? 0
  );
  return `${pcs}/${weight}`;
};

const resolveLS000677Hallmark = (item) =>
  firstFilledText(item.HallmarkAmount, item.hallmarkAmount, item.HallmarkAmt, item.hallmarkAmt);

const resolveLS000677Description = (item) => {
  const raw = item.Description ?? item.description;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return '-';
  }
  return String(raw).trim();
};

const replaceLS000677Field = (prn, point, sampleValue, nextValue) =>
  prn.replace(
    `INV;POINT;${point};7;7;"${sampleValue}"`,
    `INV;POINT;${point};7;7;"${prnQuote(nextValue)}"`
  );

/* Legacy LS000677 baseline from public/Oswal_Jwellers.prn; retained for reference only.
const LS000677_BASE_PRN_B64 = "PHhwbWw+PHBhZ2UgcXVhbnRpdHk9JzAnIHBpdGNoPScxOC4wIG1tJz48L3hwbWw+IVBUWF9TRVRVUA0KRU5HSU5FLVdJRFRIOzM5NDE6TEVOR1RIOzcxMDpNSVJST1I7MC4NClBUWF9FTkQNCn5QQVBFUjtST1RBVEUgMA0KfkNPTkZJRw0KVVBDIERFU0NFTkRFUlM7MA0KRU5EDQp+UEFQRVI7TEFCRUxTIDI7TUVESUEgMTtDQUxJQlJBVEUNCn5QQVBFUjtGRUVEIFNISUZUIDA7SU5URU5TSVRZIDE1O1NQRUVEIElQUyAyO1NMRVcgSVBTIDI7VFlQRSAwDQp+UEFQRVI7Q1VUIDA7UEFVU0UgMDtURUFSIDANCn5DT05GSUcNCkNIRUNLIERZTkFNSUMgQkNEOzANClNMQVNIIFpFUk87MA0KVVBQRVJDQVNFOzANCkFVVE8gV1JBUDswDQpIT1NUIEZPUk0gTEVOR1RIOzENCkVORA0KPHhwbWw+PC9wYWdlPjwveHBtbD48eHBtbD48cGFnZSBxdWFudGl0eT0nMScgcGl0Y2g9JzE4LjAgbW0nPjwveHBtbD5+TE9HTztMT0dPLTA7UENYDQoKBQEBAAAAAE4ANgAsASwBAAAA////AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEKAAEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMHwyAA/weDIAB/B4MgAH8HAyAAPwcDIAA+fyP/B57/I/8H3f8j/wfvK/8HgwwDB/8H+wwAPgMMAf8H8wwAHxAA/wfjDAAPEAB/B8MMAA8QAD8HgwwABxAAHwcDDAAHEAAPEAAPJAAOAAB/E/8HgAAfBwAA/wf/B8D/B/8HwAAfB4AA/wf/BwA/B/8HwAA/B8AAfwf+AD8H/weAAH8H4AA/B/4AHwf/BwAA/wfwAB8H/AAfB/8HAAH/B/gAHwf8AA8H/gADB/8H/AAPB/wADwf8AAcH/wf8AAcH/AAfB/gADwf/B/4AAwf+AB8H8AAfB/8H/wcAAf4APwfgAD8H/wf/B4AB/wcAPwfAAH8H/wf/B8AA/wfA/weAAP8H/wf/B+AAfwv/B4AB/wf/B/8H8AA/C/8HAAML/wf/B/gAHwv+AAcL/wv8AA8L/AAPC/8L/gAHB/8H+AAPC/8L/wcAAwf/B/AAHwv/C/8HAAMH/wfgAD8L/wv/B4AB/wfAAH8L/wv/B8AA/wfAAP8L/wv/B+AAfweAAf8L/wv/B/AAPgADD/8L/wf7DAAHD/8P/wwADw//D/4DCAAfD/8P/wcDCAA/D/8P/weDCAB/D/8P/weDCAD/D/8P/wfDCAH/D/8P/wfjCAMT/w//B/AABxP/D/8H+AAHE/8T/AAPE/8T/gAfE/8T/wcAPxP/E/8HgP8T/flJBU1RFUkVORA0KRU5EDQp+Q1JFQVRFO0ZPUk0tMDs1MQ0KU0NBTEU7RE9UOzIwMzsyMDMNCklTRVQ7J1VURjgnDQpSRldUQUc7MTY7UEMNCjE2O0g7KjI0MDAqDQpTVE9QDQpSRldUQUc7NjQ7RVBDDQo2NDtIOyo0RDUwMkQzMDMwMzQzMTMzKg0KU1RPUA0KRk9OVDtGQUNFIDkyMjUwO0JPTEQgMDtTTEFOVCAwDQpBTFBIQQ0KSU5WO1BPSU5UOzkzOzczMTs3Ozc7IjEuMDEwIg0KSU5WO1BPSU5UOzkzOzc4NDs3Ozc7IkcuVyA6Ig0KSU5WO1BPSU5UOzY4Ozc4NDs3Ozc7Ik4uV3QgOiINCklOVjtQT0lOVDs5Mzs2NDc7Nzs3OyIxNEtUOiINCklOVjtQT0lOVDs2ODs3MzE7Nzs3OyIwLjk2MCINCklOVjtQT0lOVDsxMTs2NDQ7Nzs3OyJERVNJUkUiDQpJTlY7UE9JTlQ7MTE0OzQ3NTs3Ozc7IjQ2LzAuNjIwIg0KSU5WO1BPSU5UOzExNDs1MDU7Nzs3OyJURDoiDQpJTlY7UE9JTlQ7MzY7NjQ0Ozc7NzsiU1RLIg0KSU5WO1BPSU5UOzkzOzUwMjs3Ozc7IjIyODMyNCINCklOVjtQT0lOVDs5Mzs1OTQ7Nzs3OyJQIg0KSU5WO1BPSU5UOzExODs2NDQ7Nzs3OyIoQSkiDQpJTlY7UE9JTlQ7MTE0Ozc4NDs3Ozc7IjYxMzQ2NCINCklOVjtQT0lOVDs0MTs3ODQ7Nzs3OyJEaWEuV3QgOiINCklOVjtQT0lOVDsxODs3ODQ7Nzs3OyJTdC5XdCA6Ig0KSU5WO1BPSU5UOzQxOzcxNDs3Ozc7IjAuMDAxIg0KSU5WO1BPSU5UOzE3OzczMTs3Ozc7IjAuMDAxIg0KSU5WO1BPSU5UOzY4OzY0NDs3Ozc7Ik1QLTAwNDEzIg0KU1RPUA0KTE9HTw0KMTU7NDI2O0xPR08tMA0KU1RPUA0KRU5EDQp+RVhFQ1VURTtGT1JNLTA7MQ0KPHhwbWw+PC9wYWdlPjwveHBtbD4NCn5OT1JNQUwNCn5ERUxFVEUgRk9STTtGT1JNLTANCn5ERUxFVEUgTE9HTztMT0dPLTANCg==";

*/
// Legacy embedded baseline from public/Oswal_Image_new01.prn (superseded by Oswal_Image_New03.prn on disk).
const LS000677_CHANGED_BASE_PRN_B64 = "PHhwbWw+PHBhZ2UgcXVhbnRpdHk9JzAnIHBpdGNoPScxOC4wIG1tJz48L3hwbWw+IVBUWF9TRVRVUA0KRU5HSU5FLVdJRFRIOzM5NDE6TEVOR1RIOzcxMDpNSVJST1I7MC4NClBUWF9FTkQNCn5QQVBFUjtST1RBVEUgMA0KfkNPTkZJRw0KVVBDIERFU0NFTkRFUlM7MA0KRU5EDQp+UEFQRVI7TEFCRUxTIDI7TUVESUEgMQ0KflBBUEVSO0ZFRUQgU0hJRlQgMDtJTlRFTlNJVFkgMTU7U1BFRUQgSVBTIDI7U0xFVyBJUFMgMjtUWVBFIDANCn5QQVBFUjtDVVQgMDtQQVVTRSAwO1RFQVIgMA0KfkNPTkZJRw0KQ0hFQ0sgRFlOQU1JQyBCQ0Q7MA0KU0xBU0ggWkVSTzswDQpVUFBFUkNBU0U7MA0KQVVUTyBXUkFQOzANCkhPU1QgRk9STSBMRU5HVEg7MQ0KRU5EDQo8eHBtbD48L3BhZ2U+PC94cG1sPjx4cG1sPjxwYWdlIHF1YW50aXR5PScxJyBwaXRjaD0nMTguMCBtbSc+PC94cG1sPn5MT0dPO0xPR08tMDtQQ1gNCgoFAQEAAAAAwgByACwBLAEAAAD///8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAARoAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAz//IAAPC/87/wf7IAAHC/87/wf7IAAHC/87/wfzJAML/zv/B/MkAwv/O/8H5yP/B/n/B/8f/wdfG/8H7yf9/wf/G/8H+j8b/wffJ/7/B/8b/wfAf0v/G/4C/xv/B/sMAD8H/weDDAML/xf/B/QHH/8H4wwAHwf/BwMMAf8H/xf/B/iPH/8HwwwADwf+AwwA/wf/F/8HwB8f/wfDDAAHB/8QAP8H/xf/B4A/H/8HwxADB/sQAH8H/xf/BwB/H/8HwxAB8xAAfwf/F/4A/x//B8MQAMMQAP8H/xf8Af8f/wfDJAD/B/8T/wf4AyP/B+AABxP/B/sIAf8H/xP/B/ADI/8H8AAPC/wPC/8IAf8H/xP/B/ADI/8H+AAPB/8H8AML/wgDC/8T/wfgByf8AAcH/wfgAwf/B/gABwv/P/4AAwf/B+AB/wfwAA8L/xP/B1VXJ/8HAAH/B8AB/wfwAB8L/w//B/sIAL8j/weAAf8HwAD/B+AAPwv/D/0DDAH/H/8HwAD/B8AA/wfAAH8L/wv/B/gAPwfoAD8f/wfAAH8HwAH/B4AA/wv/C/8HwAFwXAAHH/8H4AA/B+AB/wcAAf8L/wv/B4APB4APB4ADH/8H8AAfB+ADB/4AAw//C/wAHwcABwfAAH8b/wf4AB8H8AMH/AAHD/8H/wf4AD8HgAMH+AA/H/wADwf8Dwf4AA8P/wf/B8AAfwcAAwf8AAcf/gAHC/8H+AAfD/8H/weAAwf/B4ADB/4AAx//BwADC/8H8AA/D/8H/wcAAwf/BwAB/wcAAf8b/weAAf8H/wfgAH8P/wf+AA8H/wcAAwf/B4AA/xv/B8AA/wf/B8AA/w//B/wADwf/BwADB/8HwAB/G/8H4AB/B/8HgAD/D/8H+IA/B/8HgIMH/wfgAD8b/wfwAD8H/wcAAf8P/wfwAD8H/wcAAwf/B/AAHxv/B/AAPwf+AAMT/wfgAH8H/wcAAwf/B/gADxv/B/gAHwf8AAcT/wfAAH8H/wcAAwv8AAcf/AAPB/wADxP/B8AA/wf/B4ADC/4ADx/+AAcH+AAfE/8HgAH/B/8HAAH/B/4ABx//BwADB+AAPxP/B4ADC/8HAAML/wcAAx//B4MMAH8T/wcAAf8H/wcAAwv/BwAB/xv/B8MMAP8T/wcAAwv/B4ADC/8HgAMf/wfjDAH/E/8HAAcL/wcAAwv/B4AB/xv/B/MMAxf+AAcL/wcAAwv/B4AA/xv/B/sIAAcX/AAHC/8HAAML/wfAAP8b/wf7CAAPF/4ADwv/B4ADC/8H4AD/H/8IAB8X/AAPC/8HAAH/B/8HwAD/H/4AAD8X/gAPC/8HAAML/wfgAP8f/wcAAH8X/AAPC/8HAAML/wfAAH8f/weAAH8X/gCPC/8HgIML/wfggP8f/wfAAP8X/AAfC/8HAAML/wfAAP8f/wfgAf8X/gAPC/8HAAML/wfgAP8f/wfwAxv8AA8L/wcAAwv/B+AA/x//B/gPG/4ADwv/B4ADC/8H4AD/P/wADwv/BwAB/wf/B8AB/z/+AA8L/wcAAwv/B+AB/z/+AAcL/wcAAwv/B8AB/z//BwAPC/8HgAML/wfgA0P/BwAHC/8HAAML/wfAA0P/B4AHC/8HAAML/wfAA0P/B4AHC/8HAAML/weAB0P/B8ADC/8HgAML/weAD0P/B8AB/wf/BwAB/wf/BwAfQ/8H4AML/wcAAwv/BwAfQ/8H8AH/B/8HAAML/gAfQ/8H+ID/B/8HgIML/gA/Q/8H/AB/B/8HAAML/AB/Q/8H/gA/B/8HAAMH/wf4AP9D/wf+AB8H/wcAAwf/B/AB/0P/B/8HgB8H/weAAwf/B+ADR/8H/wfABwf/BwAB/wfAB0f/B/8H4AMH/wcAAwf/B4A/R/8H/wfwAf8HAAMH/gB/R/8L/gD/B4ADB/4A/0f/C/8HAB8HAAMH8AH/R/8L/wfgDwcAAwfgD0v/C/8H8AcHAAMHgF9L/w/+jweAAweLT/8P/wfXBwAB30//E/4AA1P/E/8IAf9P/w//B/gAgP9P/w//BwMIAAdP/w//B4MIAAdP/w//B/cHdwf3B39P/w//B6sKqq9P/w//BwMIAAdP/w//B6sKqq9P/w//B/cLdwd/T/8P/wfjCICfT/8P/wfDCAAHT/8P/weDCAAHT/8P/wcDCAAHT/8P/weB4D4DT/8P/wcB8B8HA0//D/8HgwfwPgdP/w/9AfA+Bf9L/wv/B/gB8D4A/0v/C/8H8AHwHAAfS/8L/wfgAwfgHgAPS/8L/wfABwfABwcAB0v/C/8HgP8HgA8H+g9L/wv/B4H9AAH/BwdL/wv/B48H/gAA/weHS/8L/wdfB/8IAf8Hx0v/E/8HgANT/xP/B4AHU/8T/wfAD1P/E/8HwB9T/xP/B/A/U/8T/wfwf1P/E/8H+P9T/xf8/1P9+UkFTVEVSRU5EDQpFTkQNCn5DUkVBVEU7Rk9STS0wOzUxDQpTQ0FMRTtET1Q7MjAzOzIwMw0KSVNFVDsnVVRGOCcNClJGV1RBRzsxNjtQQw0KMTY7SDsqMjQwMCoNClNUT1ANClJGV1RBRzs2NDtFUEMNCjY0O0g7KjRENTAyRDMwMzAzNDMxMzMqDQpTVE9QDQpGT05UO0ZBQ0UgOTIyNTA7Qk9MRCAwO1NMQU5UIDANCkFMUEhBDQpJTlY7UE9JTlQ7OTM7NzMxOzc7NzsiMS4wMTAiDQpJTlY7UE9JTlQ7OTM7Nzg0Ozc7NzsiRy5XIDoiDQpJTlY7UE9JTlQ7NjY7Nzg0Ozc7NzsiTi5XdCA6Ig0KSU5WO1BPSU5UOzkzOzY0Nzs3Ozc7IjE0S1Q6Ig0KSU5WO1BPSU5UOzY2OzczMTs3Ozc7IjAuOTYwIg0KSU5WO1BPSU5UOzk7NjQ0Ozc7NzsiREVTSVJFIg0KSU5WO1BPSU5UOzExNDs0NzU7Nzs3OyI0Ni8wLjYyMCINCklOVjtQT0lOVDsxMTQ7NTA1Ozc7NzsiVEQ6Ig0KSU5WO1BPSU5UOzM2OzY0NDs3Ozc7IlNUSyINCklOVjtQT0lOVDs5Mzs1MDI7Nzs3OyIyMjgzMjQiDQpJTlY7UE9JTlQ7OTM7NTk0Ozc7NzsiUCINCklOVjtQT0lOVDsxMTg7NjQ0Ozc7NzsiKEEpIg0KSU5WO1BPSU5UOzExNDs3ODQ7Nzs3OyI2MTM0NjQiDQpJTlY7UE9JTlQ7NDE7Nzg0Ozc7NzsiRGlhLld0IDoiDQpJTlY7UE9JTlQ7MTg7Nzg0Ozc7NzsiU3QuV3QgOiINCklOVjtQT0lOVDs0MTs3MTQ7Nzs3OyIwLjAwMSINCklOVjtQT0lOVDsxNzs3MzE7Nzs3OyIwLjAwMSINCklOVjtQT0lOVDs2Njs2NDQ7Nzs3OyJNUC0wMDQxMyINClNUT1ANCkxPR08NCjE1OzMxMDtMT0dPLTANClNUT1ANCkVORA0KfkVYRUNVVEU7Rk9STS0wOzENCjx4cG1sPjwvcGFnZT48L3hwbWw+DQp+Tk9STUFMDQp+REVMRVRFIEZPUk07Rk9STS0wDQp+REVMRVRFIExPR087TE9HTy0wDQo=";

const loadLS000677TemplateForPrn = () => {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = require('fs');
    const path = require('path');
    const filePath = path.join(process.cwd(), 'public/Oswal_Image_New03.prn');
    return prnBytesToString(new Uint8Array(fs.readFileSync(filePath)));
  }
  return '';
};

// LS000677 (Oswal Jewellers) — layout from public/Oswal_Image_New03.prn (logo placement preset in file).
export const applyLS000677DynamicTemplate = (template, item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const { epcBits, pcValue, epcHex } = resolveLS000677EpcMemory(itemCode);
  const grossWt = formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt);
  const netWt = formatWeight3(item.NetWt ?? item.NetWeight ?? item.netwt);
  const diamondWt = resolveLS000677DiamondWt(item);
  const stoneWt = formatWeight3(
    item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? 0
  );

  let prn = template;
  prn = prn.replace('16;H;*2400*', `16;H;${pcValue}`);
  prn = prn.replace('RFWTAG;64;EPC', `RFWTAG;${epcBits};EPC`);
  prn = prn.replace('64;H;*4D502D3030343133*', `${epcBits};H;*${epcHex}*`);
  prn = replaceLS000677Field(prn, '93;731', '1.010', grossWt);
  prn = replaceLS000677Field(prn, '68;731', '0.960', netWt);
  prn = replaceLS000677Field(prn, '41;714', '0.001', diamondWt);
  prn = replaceLS000677Field(prn, '17;731', '0.001', stoneWt);
  prn = replaceLS000677Field(prn, '93;647', '14KT:', resolveLS000677Purity(item));
  prn = replaceLS000677Field(prn, '93;594', 'P', '');
  prn = replaceLS000677Field(prn, '93;502', 'YES', resolveLS000677Description(item));
  prn = replaceLS000677Field(prn, '114;475', '46/0.620', resolveLS000677Td(item));
  prn = replaceLS000677Field(prn, '9;644', 'DESIRE', firstFilledText(item.ProductName, item.CategoryName));
  prn = replaceLS000677Field(prn, '36;644', 'STK', firstFilledText(item.CategoryName, item.Category));
  prn = replaceLS000677Field(prn, '118;644', '(A)', resolveLS000677SizeMark(item));
  prn = replaceLS000677Field(prn, '114;784', '613464', resolveLS000677Hallmark(item));
  prn = replaceLS000677Field(prn, '68;644', 'MP-00413', itemCode);
  return prn;
};

const generateLS000677Prn = (item) => {
  if (isLS000677KundanBanglesItem(item)) {
    const kundanTemplate = loadLS000677KundanTemplateForPrn();
    if (!kundanTemplate) {
      throw new Error(
        'LS000677 Kundan Bangles PRN template could not be loaded. Use OswalDiamond2.prn from the label screen.'
      );
    }
    return applyLS000677KundanDynamicTemplate(kundanTemplate, item);
  }

  if (isLS000677DiamondGoldCategory(item)) {
    const diamondTemplate = loadLS000677DiamondTemplateForPrn();
    if (!diamondTemplate) {
      throw new Error(
        'LS000677 Diamond Gold PRN template could not be loaded. Use OswalDiamondNew01.prn from the label screen.'
      );
    }
    return applyLS000677DiamondGoldDynamicTemplate(diamondTemplate, item);
  }

  const template = loadLS000677TemplateForPrn();
  if (!template) {
    throw new Error(
      'LS000677 PRN template could not be loaded. Use Oswal_Image_New03.prn from the label screen.'
    );
  }
  return applyLS000677DynamicTemplate(template, item);
};

const normalizeLS000677Category = (item) =>
  String(item?.CategoryName || item?.Category || item?.category || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

export const isLS000677DiamondGoldCategory = (item) =>
  normalizeLS000677Category(item) === 'DIAMOND GOLD';

const normalizeLS000677ItemName = (item) =>
  String(
    item?.ProductName ||
      item?.ItemName ||
      item?.itemName ||
      item?.Product ||
      item?.product_name ||
      item?.Item_Name ||
      ''
  )
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');

export const isLS000677KundanBanglesItem = (item) =>
  normalizeLS000677ItemName(item) === 'KUNDAN BANGLES';

const firstLS000677DiamondRow = (item) => {
  if (Array.isArray(item?.Diamonds) && item.Diamonds[0]) return item.Diamonds[0];
  if (Array.isArray(item?.diamonds) && item.diamonds[0]) return item.diamonds[0];
  return null;
};

const resolveLS000677DiamondGoldEpcMemory = (itemCode) => resolveLS000677EpcMemory(itemCode);

const formatLS000677DiamondGoldWeight5 = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0.00000';
  return n.toFixed(5);
};

const formatLS000677DiamondGoldMrp = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return '0';
  const n = parseFloat(raw.replace(/,/g, ''));
  if (Number.isNaN(n)) return raw;
  return Math.round(n).toLocaleString('en-US');
};

const isLS000677YesFlag = (value) => {
  const text = String(value ?? '').trim().toUpperCase();
  return text === 'YES' || text === 'Y' || text === 'TRUE' || text === '1';
};

const isLS000677NoFlag = (value) => {
  const text = String(value ?? '').trim().toUpperCase();
  return text === 'NO' || text === 'N' || text === 'FALSE' || text === '0';
};

const isLS000677DiamondGoldHuidFlag = (value) => {
  const text = String(value ?? '').trim();
  if (!text) return false;
  return isLS000677YesFlag(text) || isLS000677NoFlag(text) || /^huid\.?(yes|no)?$/i.test(text);
};

const resolveLS000677DiamondGoldHuidLine = (item) => {
  const purity = firstFilledText(item.PurityName, item.Purity, item.purity);
  const huidCode = firstFilledText(item.HUIDCode, item.HUID, item.huid, item.huidCode);
  if (isLS000677NoFlag(purity) || isLS000677NoFlag(huidCode)) return 'HUID.NO';
  const hmValue = firstFilledText(item.Description, item.description, item.HUIDDescription, item.huidDescription);
  if (
    isLS000677YesFlag(purity) ||
    isLS000677YesFlag(huidCode) ||
    /HUID/i.test(purity) ||
    Boolean(huidCode) ||
    Boolean(hmValue)
  ) {
    return 'HUID.YES';
  }
  return 'HUID.NO';
};

// Center of the Diamond Gold label prints metal purity, not the HUID description.
const resolveLS000677DiamondGoldPurityLine = (item) => {
  const purity = firstFilledText(item.PurityName, item.Purity, item.purity, item.purity_id);
  if (purity && !isLS000677DiamondGoldHuidFlag(purity)) return purity;
  return firstFilledText(item.DesignName, item.Design, item.design, item.design_id);
};

const resolveLS000677DiamondGoldHuidPrintLine = (item) => {
  const description = resolveLS000677DiamondGoldHm(item);
  if (description) return `HUID.${description}`;
  return resolveLS000677DiamondGoldHuidLine(item);
};

const resolveLS000677DiamondGoldCertificate = (item) => {
  const diamond = firstLS000677DiamondRow(item);
  return firstFilledText(
    item.DiamondCertificate,
    item.Certificate,
    item.certificate,
    item.DiaCertificates,
    diamond?.DiamondCertificate,
    diamond?.Certificate
  );
};

const resolveLS000677DiamondGoldCertLine = (item) => {
  const certificate = resolveLS000677DiamondGoldCertificate(item);
  if (isLS000677NoFlag(certificate)) return 'CER.NO';
  if (certificate) return 'CER.YES';
  return 'CER.NO';
};

const resolveLS000677DiamondGoldColourLine = (item) => {
  const diamond = firstLS000677DiamondRow(item);
  const colour = firstFilledText(
    item.DiamondColour,
    item.DiamondColor,
    item.diamondColour,
    diamond?.DiamondColour,
    diamond?.DiamondColor
  );
  return colour ? `CLR.${colour}` : 'CLR.';
};

// HM is stored in Description / HUID description for Diamond Gold.
const resolveLS000677DiamondGoldHm = (item) =>
  firstFilledText(item.Description, item.description, item.HUIDDescription, item.huidDescription);

const replaceLS000677InvPointValue = (prn, point, nextValue) =>
  prn.replace(
    new RegExp(`(INV;POINT;${point};\\d+;\\d+;")([^"]*)(")`),
    `$1${prnQuote(nextValue)}$3`
  );

const loadLS000677DiamondTemplateForPrn = () => {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = require('fs');
    const path = require('path');
    const filePath = path.join(process.cwd(), 'public/OswalDiamondNew01.prn');
    return prnBytesToString(new Uint8Array(fs.readFileSync(filePath)));
  }
  return '';
};

// LS000677 Diamond Gold — layout from public/OswalDiamondNew01.prn.
// Gold Wt is stored in HallmarkAmount; HM / HUID description is stored in Description.
// Center prints purity. If Description is filled, print it after HUID. and skip YES.
// If Description is empty, print HUID.YES or HUID.NO.
// St Wt prints between D.Wt and N.Wt.
export const applyLS000677DiamondGoldDynamicTemplate = (template, item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const { epcBits, pcValue, epcHex } = resolveLS000677DiamondGoldEpcMemory(itemCode);
  const grossWt = formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt);
  const netWt = formatWeight3(item.NetWt ?? item.NetWeight ?? item.netwt);
  const diamondWt = formatLS000677DiamondGoldWeight5(
    item.DiamondWt ?? item.DiamondWeight ?? item.diamondweight ?? item.TotalDiamondWeight ?? 0
  );
  const stoneWt = formatWeight3(
    item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? 0
  );
  const mrp = formatLS000677DiamondGoldMrp(item.MRP ?? item.mrp ?? item.Mrp ?? 0);

  let prn = template;
  prn = prn.replace(/16;H;\*[0-9A-F]+\*/i, `16;H;${pcValue}`);
  prn = prn.replace(/RFWTAG;\d+;EPC\r?\n\d+;H;\*[0-9A-F]+\*/, `RFWTAG;${epcBits};EPC\r\n${epcBits};H;*${epcHex}*`);
  prn = replaceLS000677InvPointValue(prn, '117;781', itemCode);
  prn = replaceLS000677InvPointValue(prn, '93;719', grossWt);
  prn = replaceLS000677InvPointValue(prn, '63;719', diamondWt);
  prn = replaceLS000677InvPointValue(prn, '38;719', stoneWt);
  prn = replaceLS000677InvPointValue(prn, '14;719', netWt);
  prn = replaceLS000677InvPointValue(prn, '111;514', resolveLS000677DiamondGoldHuidPrintLine(item));
  prn = replaceLS000677InvPointValue(prn, '82;514', resolveLS000677DiamondGoldCertLine(item));
  prn = replaceLS000677InvPointValue(prn, '52;514', resolveLS000677DiamondGoldColourLine(item));
  prn = replaceLS000677InvPointValue(prn, '14;449', mrp);
  prn = replaceLS000677InvPointValue(prn, '14;621', resolveLS000677DiamondGoldPurityLine(item));
  return prn;
};

const firstLS000677StoneRow = (item) => {
  if (Array.isArray(item?.Stones) && item.Stones[0]) return item.Stones[0];
  if (Array.isArray(item?.stones) && item.stones[0]) return item.stones[0];
  return null;
};

const formatLS000677KundanMrp = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return '0';
  const n = parseFloat(raw.replace(/,/g, ''));
  if (Number.isNaN(n)) return raw;
  return Number.isInteger(n) ? String(n) : String(n);
};

const resolveLS000677KundanHuid = (item) =>
  firstFilledText(item.HUIDCode, item.HUID, item.huid, item.huidCode, item.Description, item.description);

const resolveLS000677KundanHuidLine = (item) => {
  const huid = resolveLS000677KundanHuid(item);
  if (!huid) return 'HUID:';
  return /^HUID:/i.test(huid) ? huid : `HUID:${huid}`;
};

const resolveLS000677KundanOr = (item) => {
  const stone = firstLS000677StoneRow(item);
  return firstFilledText(
    item.OR,
    item.Or,
    item.or,
    item.OtherRemark,
    item.StoneDescription,
    stone?.StoneDescription,
    stone?.Description,
    stone?.description
  );
};

const resolveLS000677KundanOrLine = (item) => {
  const value = resolveLS000677KundanOr(item);
  if (!value) return 'o.r.';
  return /^o\.r\./i.test(value) ? value : `o.r.${value}`;
};

const resolveLS000677KundanItemName = (item) =>
  firstFilledText(
    item.ProductName,
    item.ItemName,
    item.itemName,
    item.Product,
    item.product_name,
    'KUNDAN BANGLES'
  );

const loadLS000677KundanTemplateForPrn = () => {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = require('fs');
    const path = require('path');
    const filePath = path.join(process.cwd(), 'public/OswalDiamond2.prn');
    return prnBytesToString(new Uint8Array(fs.readFileSync(filePath)));
  }
  return '';
};

// LS000677 Kundan Bangles — layout from public/OswalDiamond2.prn.
// Used only when Item Name is KUNDAN BANGLES. Other LS000677 labels stay unchanged.
export const applyLS000677KundanDynamicTemplate = (template, item) => {
  const itemCode = String(item.ItemCode || item.RFIDCode || '').trim();
  const { epcBits, pcValue, epcHex } = resolveLS000677EpcMemory(itemCode);
  const grossWt = formatWeight3(item.GrossWt ?? item.GrossWeight ?? item.grosswt);
  const lessWt = formatWeight3(
    item.TotalStoneWeight ?? item.StoneWt ?? item.stonewt ?? item.StoneWeight ?? item.LessWt ?? 0
  );
  const netWt = formatWeight3(item.NetWt ?? item.NetWeight ?? item.netwt);
  const purity = firstFilledText(item.PurityName, item.Purity, item.purity, item.purity_id);
  const mrp = formatLS000677KundanMrp(item.MRP ?? item.mrp ?? item.Mrp ?? 0);

  let prn = template;
  prn = prn.replace(/16;H;\*[0-9A-F]+\*/i, `16;H;${pcValue}`);
  prn = prn.replace(/RFWTAG;\d+;EPC\r?\n\d+;H;\*[0-9A-F]+\*/, `RFWTAG;${epcBits};EPC\r\n${epcBits};H;*${epcHex}*`);
  prn = replaceLS000677InvPointValue(prn, '117;781', itemCode);
  prn = replaceLS000677InvPointValue(prn, '93;719', grossWt);
  prn = replaceLS000677InvPointValue(prn, '63;719', lessWt);
  prn = replaceLS000677InvPointValue(prn, '33;719', netWt);
  prn = replaceLS000677InvPointValue(prn, '117;514', `St Rt : ${mrp}`);
  prn = replaceLS000677InvPointValue(prn, '93;514', resolveLS000677KundanOrLine(item));
  prn = replaceLS000677InvPointValue(prn, '69;514', resolveLS000677KundanHuidLine(item));
  prn = replaceLS000677InvPointValue(prn, '45;514', resolveLS000677KundanItemName(item));
  prn = replaceLS000677InvPointValue(prn, '14;621', purity);
  return prn;
};

const amiraSources = (item) =>
  [item, item?.ProductDetails, item?.productDetails, item?.StockDetails].filter(Boolean);

const amiraField = (item, keys) => {
  let zero = '';
  for (const source of amiraSources(item)) {
    for (const key of keys) {
      const value = source?.[key];
      if (value === undefined || value === null) continue;
      const text = String(value).trim();
      if (!text) continue;
      if (/^0+(\.0+)?$/.test(text)) {
        if (!zero) zero = text;
        continue;
      }
      return text;
    }
  }
  return zero;
};

const amiraWeight = (item, keys) => {
  const text = amiraField(item, keys);
  if (!text) return '0.00';
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text;
  return Number(text).toFixed(2);
};

const amiraAmount = (item, keys) => {
  const text = amiraField(item, keys);
  if (!text) return '0';
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text;
  const n = Number(text);
  return Number.isInteger(n) ? String(n) : String(parseFloat(n.toFixed(2)));
};

// LS000736 (Amira) — layout from public/AmiraNew01.prn.
// Values come from the stock columns in the client's field map:
// Itemcode, purity, grosswt, netwt, stonewt, diamondweight,
// description, product_code, product_id, HallmarkAmount, design_id, MRP.
const generateLS000736Prn = (item) => {
  const itemCode = amiraField(item, ['ItemCode', 'Itemcode', 'RFIDCode']);
  const purity = amiraField(item, ['PurityName', 'Purity', 'purity', 'purity_id']);
  const grossWt = amiraWeight(item, ['GrossWt', 'GrossWeight', 'grosswt']);
  const netWt = amiraWeight(item, ['NetWt', 'NetWeight', 'netwt']);
  const colourStoneWt = amiraWeight(item, ['StoneWt', 'TotalStoneWeight', 'stonewt', 'StoneWeight']);
  const diamondWt = amiraWeight(item, ['DiamondWt', 'TotalDiamondWeight', 'diamondweight', 'DiamondWeight']);
  const fineWt = amiraWeight(item, ['Description', 'description']);
  const motiWt = amiraWeight(item, ['ProductCode', 'product_code', 'productCode', 'Productcode']);
  const potWt = amiraWeight(item, ['MRP', 'Mrp', 'mrp', 'MRPAmount']);
  const waxWt = amiraWeight(item, ['DesignName', 'Design', 'design_id', 'DesignId']);
  const jadai = amiraAmount(item, ['HallmarkAmount', 'HallmarkAmt', 'hallmarkAmount', 'hallmarkAmt']);
  const extra = amiraAmount(item, ['ProductName', 'Product', 'product_id', 'ProductId']);
  const { epcBits, pcValue, epcHex } = resolveLS000680EpcMemory(itemCode);

  return `<xpml><page quantity='0' pitch='18.0 mm'></xpml>!PTX_SETUP
ENGINE-WIDTH;3941:LENGTH;710:MIRROR;0.
PTX_END
~PAPER;ROTATE 0
~CONFIG
UPC DESCENDERS;0
END
~PAPER;LABELS 2;MEDIA 1
~PAPER;FEED SHIFT 0;INTENSITY 15;SPEED IPS 2;SLEW IPS 2;TYPE 0
~PAPER;CUT 0;PAUSE 0;TEAR 0
~CONFIG
CHECK DYNAMIC BCD;0
SLASH ZERO;0
UPPERCASE;0
AUTO WRAP;0
HOST FORM LENGTH;1
END
<xpml></page></xpml><xpml><page quantity='1' pitch='18.0 mm'></xpml>~CREATE;FORM-0;51
SCALE;DOT;203;203
ISET;'UTF8'
RFWTAG;16;PC
16;H;${pcValue}
STOP
RFWTAG;${epcBits};EPC
${epcBits};H;*${epcHex}*
STOP
FONT;FACE 92250;BOLD 0;SLANT 0
ALPHA
INV;POINT;124;789;7;7;"${prnQuote(itemCode)}"
INV;POINT;97;789;7;7;"G.WT -"
INV;POINT;98;702;7;7;"${grossWt}"
INV;POINT;100;645;7;7;"gms"
INV;POINT;75;789;7;7;"N.WT -"
INV;POINT;75;702;7;7;"${netWt}"
INV;POINT;77;645;7;7;"gms"
INV;POINT;53;789;7;7;"D.WT -"
INV;POINT;53;704;7;7;"${diamondWt}"
INV;POINT;55;648;7;7;"cts"
INV;POINT;31;789;7;7;"FWT -"
INV;POINT;31;704;7;7;"${fineWt}"
INV;POINT;31;647;7;7;"cts"
INV;POINT;8;788;7;7;"C.ST.WT -"
INV;POINT;9;704;7;7;"${colourStoneWt}"
INV;POINT;8;642;7;7;"cts"
INV;POINT;124;697;7;7;"${prnQuote(purity)}"
INV;POINT;110;518;7;7;"Pot WT -"
INV;POINT;86;518;7;7;"Moti WT -"
INV;POINT;41;520;7;7;"Wax WT -"
INV;POINT;16;519;7;7;"Extra -"
INV;POINT;65;520;7;7;"Jadai -"
INV;POINT;111;431;7;7;"${potWt}"
INV;POINT;112;369;7;7;"cts"
INV;POINT;87;431;7;7;"${motiWt}"
INV;POINT;88;368;7;7;"cts"
INV;POINT;65;409;7;7;"${jadai}"
INV;POINT;66;368;7;7;"pcs"
INV;POINT;41;429;7;7;"${waxWt}"
INV;POINT;41;360;7;7;"gms"
INV;POINT;16;433;7;7;"${extra}"
INV;POINT;15;360;7;7;"Rs"
STOP
END
~EXECUTE;FORM-0;1
<xpml></page></xpml>
~NORMAL
~DELETE FORM;FORM-0
`;
};

// prnToBytes stores one byte per character. ^CI28 reads UTF-8, and £ is C2 A3.
const ZEBRA_UTF8_POUND = '\u00C2\u00A3';

const zplText = (value) =>
  String(value ?? '')
    .replace(/[\r\n^~\\]/g, ' ')
    .trim();

const pickText = (item, keys) => {
  for (const key of keys) {
    const text = zplText(item?.[key]);
    if (text) return text;
  }
  return '';
};

const diamourDiamondRows = (item) => {
  if (Array.isArray(item?.Diamonds) && item.Diamonds.length) return item.Diamonds;
  if (Array.isArray(item?.diamonds) && item.diamonds.length) return item.diamonds;
  return [];
};

const diamourRowWeight = (row) =>
  row?.DiamondWeight ?? row?.TotalDiamondWeight ?? row?.diamondWeight ?? '';

const formatDiamourCt = (value, withSpace) => {
  const n = parseFloat(value);
  const amount = Number.isNaN(n) ? '0.00' : n.toFixed(2);
  return withSpace ? `${amount} ct` : `${amount}ct`;
};

const formatDiamourPrice = (value) => {
  const n = parseFloat(value);
  const amount = Number.isNaN(n) ? '0.00' : n.toFixed(2);
  return `${ZEBRA_UTF8_POUND} ${amount}`;
};

const resolveDiamourCentreWeight = (item) => {
  const row = diamourDiamondRows(item)[0];
  const fromRow = row ? diamourRowWeight(row) : '';
  if (String(fromRow ?? '').trim()) return fromRow;
  return item?.DiamondWt ?? item?.TotalDiamondWeight ?? item?.DiamondWeight ?? item?.diamondweight ?? 0;
};

const resolveDiamourSideWeight = (item) => {
  const rows = diamourDiamondRows(item);
  if (rows.length > 1) {
    return rows.slice(1).reduce((total, row) => total + (parseFloat(diamourRowWeight(row)) || 0), 0);
  }
  const named = pickText(item, ['SideDiamondWt', 'SideDiamondWeight', 'sideDiamondWt', 'SmallDiamondWt']);
  if (named) return named;
  return item?.StoneWt ?? item?.TotalStoneWeight ?? item?.stonewt ?? item?.StoneWeight ?? 0;
};

const resolveDiamourColourClarity = (item) => {
  const row = diamourDiamondRows(item)[0];
  const colour = pickText(item, ['DiamondColour', 'DiamondColor', 'diamondColour'])
    || zplText(row?.DiamondColour || row?.DiamondColor);
  const clarity = pickText(item, ['DiamondClarity', 'diamondClarity'])
    || zplText(row?.DiamondClarity);
  if (colour && clarity && !colour.toUpperCase().includes(clarity.toUpperCase())) {
    return `${colour}-${clarity}`;
  }
  return colour || clarity;
};

const resolveDiamourCertificate = (item) => {
  const row = diamourDiamondRows(item)[0];
  return (
    pickText(item, ['DiamondCertificate', 'CertificateNumber', 'CertificateNo', 'CertNo', 'Certificate'])
    || pickText(row, ['DiamondCertificate', 'Certificate', 'CertificateNo', 'CertNo'])
  );
};

// Zebra ^RFW — same rules as client encoder: ASCII hex, pad to 16-bit words, PC = words << 11.
const resolveDiamourEpc = (itemCode) => {
  let epcHex = stringToHex(zplText(itemCode)).replace(/[^0-9A-F]/gi, '');
  if (!epcHex) {
    return { pcHex: '1800', byteCount: 6, epcHex: '000000000000' };
  }
  if (epcHex.length % 4 !== 0) {
    const remainder = epcHex.length % 4;
    const padLength = 4 - remainder;
    epcHex = epcHex.padStart(epcHex.length + padLength, '0');
  }
  const epcWords = epcHex.length / 4;
  const pcHex = (epcWords << 11).toString(16).padStart(4, '0');
  return {
    pcHex,
    byteCount: epcHex.length / 2,
    epcHex: epcHex.toLowerCase(),
  };
};

// LS000726 (Diamour) — layout from public/Diamour01 1.prn.
// ItemCode, ProductCode, DiamondWt, DiamondColour + DiamondClarity,
// DiamondCertificate, PurityName, StoneWt (side diamonds), MRP.
const generateLS000726Prn = (item) => {
  const itemCode = pickText(item, ['ItemCode', 'Itemcode', 'RFIDCode']);
  const priceTag = pickText(item, ['ProductCode', 'product_code', 'productCode', 'DesignName', 'Design', 'SKU', 'sku']);
  const diamondWt = formatDiamourCt(resolveDiamourCentreWeight(item), false);
  const colourClarity = resolveDiamourColourClarity(item);
  const certificate = resolveDiamourCertificate(item);
  const metal = pickText(item, ['PurityName', 'Purity', 'purity', 'MetalName', 'metalName']);
  const sideDiamond = formatDiamourCt(resolveDiamourSideWeight(item), true);
  const sellingPrice = formatDiamourPrice(
    item?.MRP ?? item?.Mrp ?? item?.mrp ?? item?.Price ?? item?.SellingPrice ?? item?.TagPrice ?? 0
  );
  const { pcHex, byteCount, epcHex } = resolveDiamourEpc(itemCode);

  return `^XA
~TA000
~JSN
^LT0
^MNW
^MTT
^PON
^PMN
^LH0,0
^JMA
^PR4,4
~SD25
^JUS
^LRN
^CI27
^PA0,1,1,0
^XZ
^XA
^MMT
^PW791
^LL484
^LS0
^FT642,223^A0N,29,28^FH\\^CI28^FD${priceTag}^FS^CI27
^FT538,259^A0N,29,28^FH\\^CI28^FD${diamondWt}^FS^CI27
^FT642,259^A0N,29,28^FH\\^CI28^FD${colourClarity}^FS^CI27
^FT538,298^A0N,29,28^FH\\^CI28^FD${certificate}^FS^CI27
^FT547,376^A0N,29,28^FH\\^CI28^FD${metal}^FS^CI27
^FT545,416^A0N,29,28^FH\\^CI28^FDS/D^FS^CI27
^FT597,416^A0N,29,28^FH\\^CI28^FD${sideDiamond}^FS^CI27
^FT544,452^A0N,29,28^FH\\^CI28^FD${sellingPrice}^FS^CI27
^FT538,223^A0N,29,28^FH\\^CI28^FD${itemCode}^FS^CI27
^RFW,H,1,2,1^FD${pcHex}^FS
^RFW,H,2,${byteCount},1^FD${epcHex}^FS
^PQ1,0,1,Y
^XZ
`;
};

export const prnBytesToString = (bytes) => {
  const hasUtf8Bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  let content = '';
  for (let i = hasUtf8Bom ? 3 : 0; i < bytes.length; i++) {
    content += String.fromCharCode(bytes[i]);
  }
  return content;
};

const formatSmpHariWeight = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '0.000';
  return n.toFixed(3);
};

const formatSmpHariStoneWeight = (value) => {
  const n = parseFloat(value);
  if (Number.isNaN(n)) return '';
  return n.toFixed(2);
};

const smpHariStoneAbbrev = (name) => {
  const text = String(name || '').trim().toUpperCase();
  if (!text) return '';
  if (text.length <= 3) return text;
  const known = {
    RUBY: 'RB',
    EMERALD: 'EM',
    DIAMOND: 'DI',
    CHALCEDONY: 'CH',
    SAPPHIRE: 'SA',
    PEARL: 'PE',
  };
  if (known[text]) return known[text];
  return text.slice(0, 2);
};

const smpHariPick = (item, keys) => {
  for (const key of keys) {
    const value = item?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }
  return '';
};

const buildSmpHariStoneLine = (pieces, code, weight) => ({
  pieces: String(pieces ?? '').trim(),
  code: `${String(code || '').trim()} :`.replace(/\s+:/, ' :'),
  weight: formatSmpHariStoneWeight(weight),
});

/** Label order: Ruby, Emerald, Chakri — matches SMPHariPrint.prn and the client Excel (RUBY / EMERALD / CHAKRI). */
const resolveSmpHariStones = (item) => {
  const fromExcelColumns = [
    buildSmpHariStoneLine(
      smpHariPick(item, ['RubyPcs', 'RPcs', 'R_PCS', 'RPCS', 'rubyPcs']),
      'RB',
      smpHariPick(item, ['Ruby', 'RubyWt', 'ruby', 'rubyWt'])
    ),
    buildSmpHariStoneLine(
      smpHariPick(item, ['EmeraldPcs', 'EPcs', 'E_PCS', 'EPCS', 'emeraldPcs']),
      'EM',
      smpHariPick(item, ['Emerald', 'EmeraldWt', 'emerald', 'emeraldWt'])
    ),
    buildSmpHariStoneLine(
      smpHariPick(item, ['ChakriPcs', 'CkPcs', 'CK_PCS', 'CKPCS', 'chakriPcs']),
      'CH',
      smpHariPick(item, ['Chakri', 'ChakriWt', 'chakri', 'chakriWt'])
    ),
  ];
  const hasExcelStone = fromExcelColumns.some((line) => line.pieces || line.weight);
  if (hasExcelStone) return fromExcelColumns;

  const list = Array.isArray(item?.Stones) ? item.Stones : (Array.isArray(item?.stones) ? item.stones : []);
  return list.slice(0, 3).map((row) => ({
    pieces: String(row?.StonePieces ?? row?.stonePieces ?? '').trim(),
    code: `${smpHariStoneAbbrev(row?.StoneName ?? row?.stoneName ?? '')} :`,
    weight: formatSmpHariStoneWeight(row?.StoneWeight ?? row?.stoneWeight ?? row?.TotalStoneWeight),
  }));
};

const replaceSmpHariZplField = (prn, x, y, sampleValue, nextValue) => {
  const safe = String(nextValue ?? '').replace(/[\^~\\]/g, ' ').trim();
  return prn.replace(
    `^FT${x},${y}^A0N,29,28^FH\\^CI28^FD${sampleValue}^FS^CI27`,
  `^FT${x},${y}^A0N,29,28^FH\\^CI28^FD${safe}^FS^CI27`
  ).replace(
    `^FT${x},${y}^A0N,29,33^FH\\^CI28^FD${sampleValue}^FS^CI27`,
    `^FT${x},${y}^A0N,29,33^FH\\^CI28^FD${safe}^FS^CI27`
  );
};

const SMP_HARI_DEFAULT_STORE_NAME = '01 NAVYA';

// LS000456 (SMP Hari) — layout from public/SMPHariPrint.prn.
export const applyLS000456DynamicTemplate = (template, item) => {
  const productCode = zplText(item?.ProductCode ?? item?.product_code ?? item?.productCode);
  const vendor = zplText(item?.VendorName ?? item?.Vendor ?? item?.vendor_id ?? item?.VendorId);
  const grossWt = formatSmpHariWeight(item?.GrossWt ?? item?.GrossWeight ?? item?.grosswt);
  const netWt = formatSmpHariWeight(item?.NetWt ?? item?.NetWeight ?? item?.netwt);
  const tagNumber = zplText(
    smpHariPick(item, [
      'Description',
      'description',
      'TagNos',
      'TagNo',
      'TAGNOS',
      'TagNumber',
      'tagNumber',
      'RFIDCode',
      'RFIDNumber',
      'HallmarkAmount',
    ])
  );
  const purity = zplText(item?.PurityName ?? item?.Purity ?? item?.purity);
  const itemCode = zplText(item?.ItemCode ?? item?.Itemcode ?? item?.RFIDCode);
  const storeName = zplText(SMP_HARI_DEFAULT_STORE_NAME);

  let prn = template;
  prn = replaceSmpHariZplField(prn, 19, 46, 'PLN', productCode);
  prn = replaceSmpHariZplField(prn, 92, 46, 'SMP', vendor);
  prn = replaceSmpHariZplField(prn, 92, 91, '36.640', grossWt);
  prn = replaceSmpHariZplField(prn, 92, 137, '33.570', netWt);
  prn = replaceSmpHariZplField(prn, 19, 180, '28820', tagNumber);
  prn = replaceSmpHariZplField(prn, 118, 180, '22K', purity);
  prn = replaceSmpHariZplField(prn, 234, 180, 'PLN05411', itemCode);
  prn = replaceSmpHariZplField(prn, 625, 195, '01 NAVYA', storeName);
  prn = prn.replace('^FH\\^FDLA,PLN05411^FS', `^FH\\^FDLA,${itemCode}^FS`);

  const stoneRows = [
    { y: 52, piecesX: 513, codeX: 566, weightX: 627, sample: { pieces: '123', code: 'RB :', weight: '11.02' } },
    { y: 96, piecesX: 522, codeX: 563, weightX: 632, sample: { pieces: '22', code: 'EM :', weight: '3.53' } },
    { y: 144, piecesX: 522, codeX: 563, weightX: 632, sample: { pieces: '33', code: 'CH :', weight: '8.04' } },
  ];
  const stones = resolveSmpHariStones(item);
  stoneRows.forEach((row, index) => {
    const stone = stones[index] || { pieces: '', code: '', weight: '' };
    prn = replaceSmpHariZplField(prn, row.piecesX, row.y, row.sample.pieces, stone.pieces);
    prn = replaceSmpHariZplField(prn, row.codeX, row.y, row.sample.code, stone.code);
    prn = replaceSmpHariZplField(prn, row.weightX, row.y, row.sample.weight, stone.weight);
  });

  const epcItemCode = String(item?.ItemCode ?? item?.Itemcode ?? item?.RFIDCode ?? '').trim();
  const { pcHex, byteCount, epcHex } = resolveDiamourEpc(epcItemCode);
  const rfidWrite = `^RFW,H,1,2,1^FD${pcHex}^FS\n^RFW,H,2,${byteCount},1^FD${epcHex}^FS\n`;
  if (prn.includes('^PQ1,0,1,Y')) {
    prn = prn.replace('^PQ1,0,1,Y', `${rfidWrite}^PQ1,0,1,Y`);
  } else {
    prn = `${prn.trimEnd()}\n${rfidWrite}^PQ1,0,1,Y\n^XZ\n`;
  }

  return prn;
};

const loadSmpHariTemplateForPrn = () => {
  if (typeof process !== 'undefined' && process.versions?.node) {
    const fs = require('fs');
    const path = require('path');
    const filePath = path.join(process.cwd(), 'public/SMPHariPrint.prn');
    return prnBytesToString(new Uint8Array(fs.readFileSync(filePath)));
  }
  return '';
};

export const applyLS000728DynamicTemplate = (template, item) => {
  const itemCode = String(item?.ItemCode || item?.RFIDCode || '').trim();
  const grossWeight = String(item?.GrossWt ?? item?.GrossWeight ?? item?.grosswt ?? item?.TWt ?? '0').trim();
  const diamondWeight = String(item?.TotalDiamondWeight ?? item?.DiamondWt ?? item?.DiamondWeight ?? item?.diamondwt ?? '0').trim();
  const itemCodeHex = Array.from(itemCode, (character) =>
    character.charCodeAt(0).toString(16).padStart(2, '0')
  ).join('');

  return template
    .replace(/SM001/g, itemCode)
    .replace('^FD5.00^FS', `^FD${grossWeight}^FS`)
    .replace('^FD0.002^FS', `^FD${diamondWeight}^FS`)
    .replace('^FD534d303031^FS', `^FD${itemCodeHex}^FS`);
};

// Main function to generate client-specific PRN
export const generateClientPrn = (item, clientCode) => {
  const rawCode = (clientCode || '').trim().toUpperCase();
  const code = rawCode === '533' ? 'LS000533' : rawCode;
  switch (code) {
    case 'LS000224':
      return generateLS000224Prn(item);
    case 'LS000428':
      return generateLS000428Prn(item);
    case 'LS000431':
      return generateLS000431Prn(item);
    case 'LS000488':
      return generateLS000488Prn(item);
    case 'LS000533':
      return resolveLS000533PrnVariant(item) === 'stone'
        ? generateLS000533StonePrn(item)
        : generateLS000533Prn(item);
    case 'LS000544':
      return generateLS000544Prn(item);
    case 'LS000551':
      return generateLS000551Prn(item);
    case 'LS000606':
      return generateLS000606Prn(item);
    case 'LS000680':
      return generateLS000680Prn(item);
    case 'LS000677':
      return generateLS000677Prn(item);
    case 'LS000726':
      return generateLS000726Prn(item);
    case 'LS000456': {
      const template = loadSmpHariTemplateForPrn();
      if (!template) {
        throw new Error('LS000456 PRN template could not be loaded. Use SMPHariPrint.prn from the label screen.');
      }
      return applyLS000456DynamicTemplate(template, item);
    }
    case 'LS000736':
      return generateLS000736Prn(item);
    case 'LS000443':
      // Check category for LS000443 - Gold, Silver, or Diamond
      // Also check ProductId for category detection
      const category = item.Category || item.CategoryName || item.ProductId || '';
      const categoryUpper = category.toUpperCase();

      if (categoryUpper === 'GOLD' || categoryUpper.includes('GOLD')) {
        return generateLS000443GoldPrn(item);
      } else if (categoryUpper === 'SILVER' || categoryUpper.includes('SILVER')) {
        return generateLS000443SilverPrn(item);
      } else if (categoryUpper === 'DIAMOND' || categoryUpper.includes('DIAMOND')) {
        return generateLS000443DiamondPrn(item);
      } else {
        throw new Error(`PRN template for client ${code} is only available for Gold, Silver, or Diamond category. Current category: ${category || 'N/A'}`);
      }
    default:
      throw new Error(`PRN template not configured for client code: ${code}`);
  }
};
