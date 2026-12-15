/**
 * ESC/POS Thermal Receipt Printer Command Generator
 * Supports 2-inch (58mm / 32 columns) and 3-inch (80mm / 48 columns) printers
 * Auto-adapts font sizing, word wrapping, tabular alignments, and totals
 */

export interface ReceiptItem {
  name: string;
  variationLabel?: string;
  qty: number;
  unit?: string;
  price: number;
  total: number;
  note?: string;
  manufacturingDescription?: string;
  packingDescription?: string;
  isFestivalBox?: boolean;
  festivalBoxDetails?: any;
}

export interface ReceiptData {
  storeName?: string;
  storeTagline?: string;
  storeAddress?: string;
  storePhone?: string;
  storeEmail?: string;
  storeGst?: string;
  storeFssai?: string;
  storeWebsite?: string;
  billNo: string;
  dateStr?: string;
  timeStr?: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerAddress?: string;
  orderType?: string;
  orderStatus?: string;
  paymentMode?: string;
  paymentStatus?: string;
  splitCash?: number;
  splitUpi?: number;
  cashGiven?: number;
  balanceReturn?: number;
  slot?: string;
  deliveryDate?: string;
  deliveryTime?: string;
  deliveryAddress?: string;
  isCustomisation?: boolean;
  customisationDetails?: {
    noOfBoxes?: number;
    boxType?: string;
    boxPrice?: number;
    hasShrink?: boolean;
    shrinkType?: string;
    shrinkPrice?: number;
    hasSticker?: boolean;
    stickerType?: string;
    stickerPrice?: number;
    selectedSweets?: Array<{
      itemName?: string;
      name?: string;
      count?: number;
      weight?: number;
      unit?: string;
      manufacturingDescription?: string;
      packingDescription?: string;
      note?: string;
    }>;
    remarks?: string;
  };
  items: ReceiptItem[];
  subtotal: number;
  tax?: number;
  cgstPercent?: number;
  sgstPercent?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  taxableAmount?: number;
  taxType?: 'inclusive' | 'exclusive';
  discount?: number;
  roundOff?: number;
  boxCharges?: number;
  boxDetails?: string;
  stickerCharges?: number;
  shrinkCharges?: number;
  packetCharges?: number;
  packingCharges?: number;
  additionalCharges?: number;
  transportCharges?: number;
  grandTotal: number;
  receivedAmount?: number;
  creditAmount?: number;
  advanceAmount?: number;
  balanceAmount?: number;
  remarks?: string;
  footerNote?: string;
  cashierName?: string;
}

/**
 * Strips UTF-8 emojis and special multi-byte symbols to prevent ESC/POS corruptions
 */
export function cleanAscii(str: string): string {
  if (!str) return '';
  return str
    .replace(/₹/g, 'Rs.')
    .replace(/[•●]/g, '-')
    // Strip multi-byte emojis
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}\u{1F900}-\u{1F9FF}\u{1FA70}-\u{1FAFF}]/gu, '')
    // Strip other non-printable / high Unicode chars
    .replace(/[^\x20-\x7E\r\n\t]/g, '')
    .trim();
}

/**
 * Word wrap helper that breaks strings cleanly at word boundaries
 */
export function wrapText(text: string, maxWidth: number): string[] {
  if (!text) return [];
  const words = text.toString().trim().split(/\s+/);
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    if (!currentLine) {
      if (word.length > maxWidth) {
        for (let i = 0; i < word.length; i += maxWidth) {
          lines.push(word.substring(i, i + maxWidth));
        }
      } else {
        currentLine = word;
      }
    } else if (currentLine.length + 1 + word.length <= maxWidth) {
      currentLine += ' ' + word;
    } else {
      lines.push(currentLine);
      if (word.length > maxWidth) {
        for (let i = 0; i < word.length; i += maxWidth) {
          if (i + maxWidth < word.length) {
            lines.push(word.substring(i, i + maxWidth));
          } else {
            currentLine = word.substring(i);
          }
        }
      } else {
        currentLine = word;
      }
    }
  }
  if (currentLine) {
    lines.push(currentLine);
  }
  return lines;
}

export class EscPosBuilder {
  private buffer: number[] = [];
  private paperWidth: '58mm' | '80mm';

  constructor(paperWidth: '58mm' | '80mm' = '80mm') {
    this.paperWidth = paperWidth;
  }

  // Column width helper (58mm = 32 cols, 80mm = 48 cols)
  public get maxColumns(): number {
    return this.paperWidth === '58mm' ? 32 : 48;
  }

  // Initialize printer
  public init(): EscPosBuilder {
    this.buffer.push(0x1b, 0x40); // ESC @
    this.alignLeft();
    return this;
  }

  // Character Code Page (CP437 default)
  public setCodePage(page: number = 0): EscPosBuilder {
    this.buffer.push(0x1b, 0x74, page);
    return this;
  }

  // Text Alignment
  public alignLeft(): EscPosBuilder {
    this.buffer.push(0x1b, 0x61, 0x00);
    return this;
  }

  public alignCenter(): EscPosBuilder {
    this.buffer.push(0x1b, 0x61, 0x01);
    return this;
  }

  public alignRight(): EscPosBuilder {
    this.buffer.push(0x1b, 0x61, 0x02);
    return this;
  }

  // Text Styling
  public bold(enable: boolean = true): EscPosBuilder {
    this.buffer.push(0x1b, 0x45, enable ? 0x01 : 0x00);
    return this;
  }

  public doubleSize(enable: boolean = true): EscPosBuilder {
    this.buffer.push(0x1d, 0x21, enable ? 0x11 : 0x00); // GS ! 0x11 = double width & height
    return this;
  }

  public doubleHeight(enable: boolean = true): EscPosBuilder {
    this.buffer.push(0x1d, 0x21, enable ? 0x01 : 0x00); // GS ! 0x01 = double height only
    return this;
  }

  public doubleWidth(enable: boolean = true): EscPosBuilder {
    this.buffer.push(0x1d, 0x21, enable ? 0x10 : 0x00); // GS ! 0x10 = double width only
    return this;
  }

  public underline(mode: 0 | 1 | 2 = 0): EscPosBuilder {
    this.buffer.push(0x1b, 0x2d, mode);
    return this;
  }

  // Line Feeds & Spacing
  public feed(lines: number = 1): EscPosBuilder {
    for (let i = 0; i < lines; i++) {
      this.buffer.push(0x0a); // LF
    }
    return this;
  }

  // Append raw text (auto-sanitized for ESC/POS printer code pages)
  public text(str: string): EscPosBuilder {
    const safeStr = cleanAscii(str);
    const encoder = new TextEncoder();
    const encoded = encoder.encode(safeStr);
    for (let i = 0; i < encoded.length; i++) {
      this.buffer.push(encoded[i]);
    }
    return this;
  }

  public textLine(str: string = ''): EscPosBuilder {
    this.text(str);
    this.buffer.push(0x0a);
    return this;
  }

  // Centered text with automatic word wrapping
  public textLineCentered(str: string): EscPosBuilder {
    const lines = wrapText(str, this.maxColumns);
    for (const l of lines) {
      const pad = Math.max(0, Math.floor((this.maxColumns - l.length) / 2));
      this.textLine(' '.repeat(pad) + l);
    }
    return this;
  }

  // Left-aligned text with automatic word wrapping
  public textLineWrapped(str: string, indent: number = 0): EscPosBuilder {
    const lines = wrapText(str, this.maxColumns - indent);
    const padStr = ' '.repeat(indent);
    for (const l of lines) {
      this.textLine(padStr + l);
    }
    return this;
  }

  // Draw clean divider line
  public drawLine(char: string = '-'): EscPosBuilder {
    const line = char.repeat(this.maxColumns);
    return this.textLine(line);
  }

  // Draw 2-column key-value row with automatic right alignment & clean overflow handling
  public row2(left: string, right: string): EscPosBuilder {
    const cols = this.maxColumns;
    if (left.length + right.length + 1 <= cols) {
      const spaceCount = cols - left.length - right.length;
      return this.textLine(left + ' '.repeat(spaceCount) + right);
    } else {
      // If combined length overflows, print left on first line and right-aligned right on second line
      this.textLine(left);
      const pad = Math.max(0, cols - right.length);
      return this.textLine(' '.repeat(pad) + right);
    }
  }

  // Cut Paper
  public cut(partial: boolean = false): EscPosBuilder {
    this.feed(3);
    this.buffer.push(0x1d, 0x56, partial ? 0x01 : 0x00);
    return this;
  }

  // Sound Buzzer / Beep
  public beep(times: number = 1): EscPosBuilder {
    this.buffer.push(0x1b, 0x42, Math.min(times, 5), 0x02);
    return this;
  }

  // Open Cash Drawer
  public openCashDrawer(): EscPosBuilder {
    this.buffer.push(0x1b, 0x70, 0x00, 0x19, 0xfa);
    return this;
  }

  // Return Uint8Array bytes
  public toUint8Array(): Uint8Array {
    return new Uint8Array(this.buffer);
  }
}

/**
 * Generate a complete Test Print ESC/POS receipt
 */
export function generateTestReceipt(paperWidth: '58mm' | '80mm' = '80mm'): Uint8Array {
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });

  const builder = new EscPosBuilder(paperWidth);
  const is2Inch = paperWidth === '58mm';

  builder.init().bold(true);

  // Use doubleHeight (single-width, double-height) so it stays cleanly on ONE line
  builder.doubleHeight(true).textLineCentered('PATTABIRAM SWEETS').doubleHeight(false);

  builder
    .bold(false)
    .textLineCentered('Traditional Taste of Tradition')
    .textLineCentered(`Thermal Test (${is2Inch ? '2 Inch / 58mm' : '3 Inch / 80mm'})`)
    .drawLine('=')
    .alignLeft()
    .textLine(`Date: ${dateStr} ${timeStr}`)
    .textLine(`Port: Web USB / Bluetooth BLE`)
    .textLine(`Status: Ready & Online`)
    .drawLine('-');

  if (is2Inch) {
    // 2-inch clean header
    builder.bold(true).row2('ITEM / QTY', 'AMOUNT').bold(false).drawLine('-');
    
    // Sample items in 2-line layout
    builder.textLine('Pattabiram Special Halwa');
    builder.row2('  1 Kg @ Rs.480.00', 'Rs.480.00');

    builder.textLine('Kaju Katli (Pure Ghee)');
    builder.row2('  500 g @ Rs.900.00', 'Rs.450.00');

    builder.textLine('Butter Murukku Mixture');
    builder.row2('  250 g @ Rs.440.00', 'Rs.110.00');
  } else {
    // 3-inch 4-column layout
    builder.bold(true);
    const hName = 'ITEM DESCRIPTION'.padEnd(24).substring(0, 24);
    const hQty = 'QTY'.padStart(8).substring(0, 8);
    const hRate = 'RATE'.padStart(7).substring(0, 7);
    const hTotal = 'TOTAL'.padStart(9).substring(0, 9);
    builder.textLine(`${hName}${hQty}${hRate}${hTotal}`).bold(false).drawLine('-');

    const r1N = 'Special Halwa'.padEnd(24).substring(0, 24);
    const r1Q = '1.00 Kg'.padStart(8).substring(0, 8);
    const r1R = '480.00'.padStart(7).substring(0, 7);
    const r1T = '480.00'.padStart(9).substring(0, 9);
    builder.textLine(`${r1N}${r1Q}${r1R}${r1T}`);

    const r2N = 'Kaju Katli'.padEnd(24).substring(0, 24);
    const r2Q = '500 g'.padStart(8).substring(0, 8);
    const r2R = '900.00'.padStart(7).substring(0, 7);
    const r2T = '450.00'.padStart(9).substring(0, 9);
    builder.textLine(`${r2N}${r2Q}${r2R}${r2T}`);
  }

  builder
    .drawLine('-')
    .row2('Sub Total:', 'Rs.1040.00')
    .row2('GST (5% Included):', 'Rs.52.00')
    .drawLine('=')
    .bold(true);

  if (is2Inch) {
    builder.doubleHeight(true).row2('NET TOTAL:', 'Rs.1040.00').doubleHeight(false);
  } else {
    builder.doubleHeight(true).row2('NET TOTAL AMOUNT:', 'Rs.1040.00').doubleHeight(false);
  }

  builder
    .bold(false)
    .drawLine('=')
    .alignCenter()
    .bold(true)
    .textLineCentered('*** HARDWARE TEST PASSED ***')
    .bold(false)
    .textLineCentered('Powered by Pattabiram Software')
    .feed(2)
    .cut()
    .beep(1);

  return builder.toUint8Array();
}

/**
 * Generate formatted ESC/POS bytes from bill data
 * Auto-scales cleanly for 2-inch (58mm) and 3-inch (80mm) widths
 */
export function generateReceiptEscPos(
  data: ReceiptData,
  paperWidth: '58mm' | '80mm' = '80mm'
): Uint8Array {
  const builder = new EscPosBuilder(paperWidth);
  const is2Inch = paperWidth === '58mm';

  const now = new Date();
  const dateStr =
    data.dateStr ||
    now.toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  const timeStr =
    data.timeStr ||
    now.toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

  // 1. STORE HEADER (ALL CENTER ALIGNED)
  builder.init().bold(true);

  const storeName = cleanAscii(data.storeName || 'PATTABIRAM SWEETS');
  const maxDoubleHeightLength = is2Inch ? 24 : 36;
  if (storeName.length <= maxDoubleHeightLength) {
    builder.doubleHeight(true).textLineCentered(storeName).doubleHeight(false);
  } else {
    builder.textLineCentered(storeName);
  }

  builder.bold(false);

  if (data.storeTagline) {
    builder.textLineCentered(cleanAscii(data.storeTagline));
  }
  if (data.storeAddress) {
    builder.textLineCentered(cleanAscii(data.storeAddress));
  }
  if (data.storePhone) {
    builder.textLineCentered(cleanAscii(`Ph: ${data.storePhone}`));
  }
  if (data.storeGst) {
    builder.textLineCentered(cleanAscii(`GSTIN: ${data.storeGst}`));
  }
  if (data.storeFssai) {
    builder.textLineCentered(cleanAscii(`FSSAI: ${data.storeFssai}`));
  }

  // Bill & Date on clean divider
  builder.drawLine('-');
  builder.textLineCentered(`Bill: ${cleanAscii(data.billNo)}  |  ${dateStr} ${timeStr}`);
  builder.drawLine('-');

  // 1.5. CUSTOMER DETAILS
  const custName = cleanAscii(data.customerName || '');
  const custPhone = cleanAscii(data.customerPhone || '');
  const custEmail = cleanAscii(data.customerEmail || '');
  const custAddr = cleanAscii(data.customerAddress || data.deliveryAddress || '');

  if (custName || (custPhone && custPhone !== '-') || custEmail || custAddr) {
    builder.alignLeft();
    if (custName) {
      builder.bold(true).textLineWrapped(`Customer: ${custName}`).bold(false);
    }
    if (custPhone && custPhone !== '-') {
      builder.textLineWrapped(`Phone: ${custPhone}`);
    }
    if (custEmail) {
      builder.textLineWrapped(`Email: ${custEmail}`);
    }
    if (custAddr) {
      builder.textLineWrapped(`Address: ${custAddr}`);
    }
    builder.drawLine('-');
  }

  // 2. SELECTED ITEMS
  const formatItemPrice = (val: number): string => val.toFixed(2).replace(/\.00$/, '');
  const getEscPosVariationLabel = (item: ReceiptItem): string => {
    if (item.variationLabel) return cleanAscii(item.variationLabel);
    const sv = (item as any).selectedVariations;
    if (Array.isArray(sv) && sv.length > 0) {
      return cleanAscii(
        sv
          .filter((x: any) => x?.variationName && x?.value)
          .map((x: any) => `${x.variationName}: ${x.value}`)
          .join(', ')
      );
    }
    return '';
  };

  if (is2Inch) {
    // 2-inch Table Header: 2-line layout
    builder.bold(true).row2('ITEM / QTY & RATE', 'TOTAL').bold(false).drawLine('-');

    data.items.forEach((item) => {
      const varLabel = getEscPosVariationLabel(item);
      const cleanName = cleanAscii(item.name) + (varLabel ? ` (${varLabel})` : '');
      builder.textLineWrapped(cleanName);
      const unitStr = item.unit ? ` ${cleanAscii(item.unit)}` : '';
      const priceStr = item.price > 0 ? ` @ Rs.${formatItemPrice(item.price)}` : '';
      const qtyLine = `  ${item.qty}${unitStr}${priceStr}`;
      const totalStr = `Rs.${item.total.toFixed(2)}`;
      builder.row2(qtyLine, totalStr);
    });
  } else {
    // 3-inch (80mm) Table Header: 4-column layout (22 + 8 + 8 + 10 = 48 columns)
    builder.bold(true);
    const hName = 'ITEM DESCRIPTION'.padEnd(22).substring(0, 22);
    const hQty = 'QTY'.padStart(8).substring(0, 8);
    const hRate = 'RATE'.padStart(8).substring(0, 8);
    const hTotal = 'TOTAL'.padStart(10).substring(0, 10);
    builder.textLine(`${hName}${hQty}${hRate}${hTotal}`).bold(false).drawLine('-');

    data.items.forEach((item) => {
      const varLabel = getEscPosVariationLabel(item);
      const cleanName = cleanAscii(item.name) + (varLabel ? ` (${varLabel})` : '');
      const unitStr = item.unit ? ` ${cleanAscii(item.unit)}` : '';
      const qtyText = `${item.qty}${unitStr}`;
      const rateText = item.price > 0 ? formatItemPrice(item.price) : '—';
      const totalText = item.total.toFixed(2);

      const colQ = qtyText.padStart(8).substring(0, 8);
      const colR = rateText.padStart(8).substring(0, 8);
      const colT = totalText.padStart(10).substring(0, 10);

      if (cleanName.length > 22) {
        builder.textLineWrapped(cleanName);
        const padSpace = ' '.repeat(22);
        builder.textLine(`${padSpace}${colQ}${colR}${colT}`);
      } else {
        const colN = cleanName.padEnd(22).substring(0, 22);
        builder.textLine(`${colN}${colQ}${colR}${colT}`);
      }
    });
  }

  // 3. BELOW ITEMS: SUB TOTAL, DISCOUNT, GRAND TOTAL, RECEIVED AMOUNT, PAYMENT STATUS
  builder.drawLine('-');

  const subtotalVal = data.taxableAmount && data.taxableAmount > 0
    ? data.taxableAmount
    : (data.subtotal > 0 ? data.subtotal : data.grandTotal);
  builder.row2('Sub Total:', `Rs.${subtotalVal.toFixed(2)}`);

  if (data.discount && data.discount > 0) {
    builder.row2('Discount:', `-Rs.${data.discount.toFixed(2)}`);
  }

  builder.bold(true);
  builder.doubleHeight(true).row2('Grand Total:', `Rs.${data.grandTotal.toFixed(2)}`).doubleHeight(false);
  builder.bold(false);

  const receivedVal = data.receivedAmount !== undefined
    ? data.receivedAmount
    : (data.advanceAmount !== undefined ? data.advanceAmount : data.grandTotal);
  builder.row2('Received Amount:', `Rs.${receivedVal.toFixed(2)}`);

  const balanceVal = data.balanceAmount !== undefined
    ? data.balanceAmount
    : Math.max(0, data.grandTotal - receivedVal);
  if (balanceVal > 0.01) {
    builder.bold(true).row2('Balance Due:', `Rs.${balanceVal.toFixed(2)}`).bold(false);
  }

  const statusStr = data.paymentStatus
    ? data.paymentStatus
    : (balanceVal <= 0.01 && receivedVal > 0 ? 'Paid' : (receivedVal > 0 ? 'Partial' : 'Pending'));
  const payModeStr = data.paymentMode ? ` (${data.paymentMode})` : '';
  builder.row2('Payment Status:', `${statusStr}${payModeStr}`);

  // 4. TAX BREAKDOWN: INCLUSIVE OF ALL TAXES CGST VALUE, SGST VALUE, AND TOTAL TAX IN GRAND TOTAL
  builder.drawLine('-');

  const cgstPct = data.cgstPercent !== undefined ? data.cgstPercent : 2.5;
  const sgstPct = data.sgstPercent !== undefined ? data.sgstPercent : 2.5;
  let cgstVal = data.cgstAmount ?? 0;
  let sgstVal = data.sgstAmount ?? 0;
  let totalTax = (data.tax && data.tax > 0) ? data.tax : (cgstVal + sgstVal);

  if (cgstVal === 0 && sgstVal === 0 && totalTax > 0) {
    cgstVal = totalTax / 2;
    sgstVal = totalTax / 2;
  }

  if (totalTax === 0 && data.grandTotal > 0) {
    const baseAmount = data.grandTotal / (1 + (cgstPct + sgstPct) / 100);
    totalTax = data.grandTotal - baseAmount;
    cgstVal = totalTax / 2;
    sgstVal = totalTax / 2;
  }

  builder.textLineCentered('Inclusive of all taxes:');
  builder.row2(`CGST (${cgstPct}%):`, `Rs.${cgstVal.toFixed(2)}`);
  builder.row2(`SGST (${sgstPct}%):`, `Rs.${sgstVal.toFixed(2)}`);
  builder.bold(true).textLineCentered(`Total Tax in Grand Total: Rs.${totalTax.toFixed(2)}`).bold(false);

  // 5. FOOTER
  builder.drawLine('-');
  builder
    .textLineCentered(cleanAscii(data.footerNote || 'Thank you for choosing Pattabiram Sweets!'))
    .textLineCentered('Visit Again!')
    .feed(3)
    .cut();

  return builder.toUint8Array();
}
