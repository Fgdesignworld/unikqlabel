import jsPDF, { GState } from 'jspdf';

type RGB = [number, number, number];

interface InvoiceBundleComponent {
    productName: string;
    variantLabel?: string | null;
    qtyPerBundle: number;
    totalQty?: number;
}

interface InvoiceItem {
    name: string;
    weight?: string;
    size?: string;
    color?: string;
    quantity: number;
    price: number;
    originalPrice?: number;
    discountPercent?: number;
    image?: string;
    isBundle?: boolean;
    bundleComponents?: InvoiceBundleComponent[];
}

interface CustomerDetails {
    name: string;
    phone: string;
    address: string;
    city: string;
    pincode: string;
}

interface InvoiceProps {
    items: InvoiceItem[];
    customerDetails?: CustomerDetails;
    customer?: CustomerDetails;
    subtotal: number;
    delivery: number | string;
    discount?: number;
    couponCode?: string | null;
    total: number;
    date: string;
    settings?: {
        site_name?: string;
        logo_url?: string | null;
        whatsapp?: string | null;
        phone?: string | null;
        currency_symbol?: string;
        theme_color?: string | null;
    };
}

interface LoadedImage {
    dataUrl: string;
    format: 'PNG' | 'JPEG';
    width: number;
    height: number;
}

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN_X = 12;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 186mm
const BOTTOM_LIMIT = 280;

function parseHexColor(color: string | null | undefined, fallback: RGB = [217, 119, 6]): RGB {
    if (!color) return fallback;
    const raw = color.trim().replace(/^#/, '');
    const hex = raw.length === 3
        ? raw.split('').map(c => c + c).join('')
        : raw;
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) return fallback;
    return [
        parseInt(hex.slice(0, 2), 16),
        parseInt(hex.slice(2, 4), 16),
        parseInt(hex.slice(4, 6), 16),
    ];
}

function resolveLogoUrl(rawUrl: string | null | undefined): string | null {
    if (!rawUrl) return null;
    if (rawUrl.startsWith('http') || rawUrl.startsWith('data:')) return rawUrl;
    if (rawUrl.startsWith('/') && !rawUrl.startsWith('/api')) return `/api${rawUrl}`;
    return rawUrl;
}

async function loadRasterImage(
    url: string | null | undefined,
    options: { squareCover?: number; maxWidth?: number; format: 'PNG' | 'JPEG' },
    cache: Map<string, LoadedImage | null>
): Promise<LoadedImage | null> {
    if (!url) return null;
    const cacheKey = `${url}|${options.squareCover || 0}|${options.maxWidth || 0}|${options.format}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey) ?? null;

    const result = await new Promise<LoadedImage | null>((resolve) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        const timer = window.setTimeout(() => resolve(null), 4000);

        img.onload = () => {
            window.clearTimeout(timer);
            try {
                const natW = img.naturalWidth || img.width;
                const natH = img.naturalHeight || img.height;
                if (!natW || !natH) {
                    resolve(null);
                    return;
                }

                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                if (!ctx) {
                    resolve(null);
                    return;
                }

                if (options.squareCover) {
                    const size = options.squareCover;
                    canvas.width = size;
                    canvas.height = size;
                    ctx.fillStyle = '#ffffff';
                    ctx.fillRect(0, 0, size, size);

                    const scale = Math.max(size / natW, size / natH);
                    const drawW = natW * scale;
                    const drawH = natH * scale;
                    ctx.drawImage(img, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);
                } else {
                    const maxW = options.maxWidth || 360;
                    const scale = Math.min(1, maxW / natW);
                    canvas.width = Math.max(1, Math.round(natW * scale));
                    canvas.height = Math.max(1, Math.round(natH * scale));
                    if (options.format === 'JPEG') {
                        ctx.fillStyle = '#ffffff';
                        ctx.fillRect(0, 0, canvas.width, canvas.height);
                    }
                    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                }

                const mime = options.format === 'PNG' ? 'image/png' : 'image/jpeg';
                const dataUrl = canvas.toDataURL(mime, options.format === 'JPEG' ? 0.85 : undefined);
                resolve({
                    dataUrl,
                    format: options.format,
                    width: canvas.width,
                    height: canvas.height,
                });
            } catch {
                resolve(null);
            }
        };

        img.onerror = () => {
            window.clearTimeout(timer);
            resolve(null);
        };

        img.src = url;
    });

    cache.set(cacheKey, result);
    return result;
}

/** Width of the vector ₹ glyph in mm for a given font size in pt. */
function rupeeWidth(fontSizePt: number): number {
    return fontSizePt * 0.21;
}

/** Draw a crisp vector ₹ glyph at baseline (x, y) using the active text color. */
function drawRupeeGlyph(pdf: jsPDF, x: number, y: number, fontSizePt: number, color: RGB): void {
    const h = fontSizePt * 0.255;
    const w = rupeeWidth(fontSizePt);
    const lw = Math.max(0.18, fontSizePt * 0.025);

    pdf.saveGraphicsState();
    pdf.setDrawColor(...color);
    pdf.setLineWidth(lw);
    pdf.setLineCap('round');
    pdf.setLineJoin('round');

    const yTop = y - h;
    const yMid = y - h * 0.66;
    const yCurveEnd = y - h * 0.34;

    // Top & middle horizontal bars
    pdf.line(x, yTop, x + w, yTop);
    pdf.line(x, yMid, x + w, yMid);

    // Bowl curve connecting top bar down to mid-lower stem
    pdf.lines(
        [
            [w * 0.42, 0, w * 0.48, h * 0.34, w * 0.48, h * 0.34],
            [0, h * 0.22, -w * 0.16, h * 0.32, -w * 0.46, h * 0.32],
        ],
        x + w * 0.22,
        yTop,
        [1, 1],
        'S',
        false
    );

    // Diagonal tail from lower bowl to bottom-right
    pdf.line(x + w * 0.16, yCurveEnd, x + w * 0.78, y);
    pdf.restoreGraphicsState();
}

function rupeeAdvance(fontSizePt: number): number {
    return rupeeWidth(fontSizePt) + 0.35;
}

function measureRichText(pdf: jsPDF, text: string, fontSizePt: number): number {
    if (!text.includes('₹')) return pdf.getTextWidth(text);
    const parts = text.split('₹');
    let width = 0;
    parts.forEach((part, idx) => {
        if (part) width += pdf.getTextWidth(part);
        if (idx < parts.length - 1) width += rupeeAdvance(fontSizePt);
    });
    return width;
}

/**
 * Draw text that may contain '₹' (unsupported by jsPDF built-in fonts)
 * by rendering the currency symbol as crisp vector strokes inline with real PDF text.
 */
function drawRichText(
    pdf: jsPDF,
    text: string,
    x: number,
    y: number,
    opts: { align?: 'left' | 'center' | 'right'; color?: RGB; fontSize?: number; strikethrough?: boolean } = {}
): number {
    const color: RGB = opts.color || [0, 0, 0];
    const fontSize = opts.fontSize || pdf.getFontSize();
    const align = opts.align || 'left';
    const totalW = measureRichText(pdf, text, fontSize);

    let curX = x;
    if (align === 'center') curX = x - totalW / 2;
    else if (align === 'right') curX = x - totalW;

    const startX = curX;
    pdf.setTextColor(...color);

    if (!text.includes('₹')) {
        pdf.text(text, curX, y);
    } else {
        const parts = text.split('₹');
        parts.forEach((part, idx) => {
            if (part) {
                pdf.text(part, curX, y);
                curX += pdf.getTextWidth(part);
            }
            if (idx < parts.length - 1) {
                drawRupeeGlyph(pdf, curX, y, fontSize, color);
                curX += rupeeAdvance(fontSize);
            }
        });
    }

    if (opts.strikethrough) {
        const strikeY = y - fontSize * 0.11;
        pdf.setDrawColor(...color);
        pdf.setLineWidth(0.28);
        pdf.line(startX - 0.5, strikeY, startX + totalW + 0.5, strikeY);
    }

    return totalW;
}

function drawPageChrome(pdf: jsPDF, siteName: string): void {
    // Top accent bar matching linear-gradient(90deg, #d97706, #b45309, #78350f)
    const segW = PAGE_W / 3;
    pdf.setFillColor(217, 119, 6);
    pdf.rect(0, 0, segW, 2.8, 'F');
    pdf.setFillColor(180, 83, 9);
    pdf.rect(segW, 0, segW, 2.8, 'F');
    pdf.setFillColor(120, 53, 15);
    pdf.rect(segW * 2, 0, segW, 2.8, 'F');

    // Subtle diagonal watermark
    pdf.saveGraphicsState();
    pdf.setGState(new GState({ opacity: 0.035 }));
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(54);
    pdf.setTextColor(217, 119, 6);
    pdf.text(siteName.toUpperCase(), PAGE_W / 2, 175, { align: 'center', angle: 30 });
    pdf.restoreGraphicsState();
}

function drawCompactContinuationHeader(
    pdf: jsPDF,
    siteName: string,
    invoiceNumber: string,
    date: string,
    themeRgb: RGB,
    pageNum: number
): number {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(0, 0, 0);
    pdf.text(siteName, MARGIN_X, 14);

    pdf.setFontSize(12);
    pdf.setTextColor(...themeRgb);
    pdf.text('INVOICE', PAGE_W - MARGIN_X, 14, { align: 'right' });

    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8.5);
    pdf.setTextColor(85, 85, 85);
    pdf.text(`No: ${invoiceNumber}  |  Date: ${date}  |  Page ${pageNum}`, PAGE_W - MARGIN_X, 19.5, { align: 'right' });

    return 26;
}

function drawTableHeader(pdf: jsPDF, y: number): number {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(8);
    pdf.setTextColor(0, 0, 0);

    pdf.text('NO.', MARGIN_X + 2, y);
    pdf.text('ITEM DETAILS', MARGIN_X + 12, y);
    pdf.text('VARIANT', MARGIN_X + 104, y, { align: 'center' });
    pdf.text('QTY', MARGIN_X + 126, y, { align: 'center' });
    pdf.text('RATE', MARGIN_X + 148, y, { align: 'center' });
    pdf.text('TOTAL', MARGIN_X + 174, y, { align: 'center' });

    pdf.setDrawColor(26, 26, 26);
    pdf.setLineWidth(0.5);
    pdf.line(MARGIN_X, y + 3, PAGE_W - MARGIN_X, y + 3);

    return y + 5;
}

function readDomSettings(elementId: string, props: InvoiceProps) {
    const el = document.getElementById(elementId);
    const ds = el?.dataset;
    return {
        siteName: props.settings?.site_name || ds?.siteName || 'Deepthi Living',
        logoUrl: resolveLogoUrl(props.settings?.logo_url ?? ds?.logoUrl),
        whatsapp: props.settings?.whatsapp || props.settings?.phone || ds?.whatsapp || '+91 949 420 3632',
        currency: props.settings?.currency_symbol || ds?.currency || '₹',
        themeColor: props.settings?.theme_color || ds?.themeColor || '#d97706',
    };
}

export const generateInvoice = async (
    elementId: string,
    invoiceNumber: string,
    showDownload: boolean = true,
    props: InvoiceProps
): Promise<Blob | null> => {
    try {
        const {
            items = [],
            subtotal = 0,
            delivery = 0,
            discount = 0,
            couponCode = null,
            total = 0,
            date,
        } = props;
        const customerDetails = props.customerDetails || props.customer || {
            name: '',
            phone: '',
            address: '',
            city: '',
            pincode: '',
        };

        const cfg = readDomSettings(elementId, props);
        const themeRgb = parseHexColor(cfg.themeColor, [217, 119, 6]);
        const imgCache = new Map<string, LoadedImage | null>();

        // Preload logo + all unique item thumbnails in parallel
        const [logoImg, ...itemImages] = await Promise.all([
            loadRasterImage(cfg.logoUrl, { maxWidth: 360, format: 'PNG' }, imgCache),
            ...items.map(item =>
                loadRasterImage(item.image, { squareCover: 120, format: 'JPEG' }, imgCache)
            ),
        ]);

        const pdf = new jsPDF('p', 'mm', 'a4');
        pdf.setProperties({
            title: `Invoice ${invoiceNumber}`,
            creator: cfg.siteName,
        });

        let pageNum = 1;
        drawPageChrome(pdf, cfg.siteName);

        // ── Page 1 Header ────────────────────────────────────────────────────
        let y = 12;
        if (logoImg) {
            const maxLogoW = 58;
            const maxLogoH = 18;
            const ratio = Math.min(maxLogoW / logoImg.width, maxLogoH / logoImg.height);
            const drawW = logoImg.width * ratio;
            const drawH = logoImg.height * ratio;
            pdf.addImage(logoImg.dataUrl, logoImg.format, MARGIN_X, y, drawW, drawH);
        } else {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(22);
            pdf.setTextColor(0, 0, 0);
            pdf.text(cfg.siteName, MARGIN_X, y + 8);
        }

        // Right invoice metadata
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(19);
        pdf.setTextColor(...themeRgb);
        pdf.text('INVOICE', PAGE_W - MARGIN_X, y + 6, { align: 'right' });

        pdf.setFontSize(9.5);
        pdf.setTextColor(51, 51, 51);
        const noLabel = 'No: ';
        const noVal = String(invoiceNumber);
        const noValW = pdf.getTextWidth(noVal);
        pdf.setFont('helvetica', 'normal');
        pdf.text(noVal, PAGE_W - MARGIN_X, y + 12.5, { align: 'right' });
        pdf.setFont('helvetica', 'bold');
        pdf.text(noLabel, PAGE_W - MARGIN_X - noValW, y + 12.5, { align: 'right' });

        const dateLabel = 'Date: ';
        const dateVal = String(date || '');
        pdf.setFont('helvetica', 'normal');
        const dateValW = pdf.getTextWidth(dateVal);
        pdf.text(dateVal, PAGE_W - MARGIN_X, y + 17.5, { align: 'right' });
        pdf.setFont('helvetica', 'bold');
        pdf.text(dateLabel, PAGE_W - MARGIN_X - dateValW, y + 17.5, { align: 'right' });

        y = 38;

        // ── Details Section (Billed To + Store Info) ─────────────────────────
        const boxW = 114;
        const innerW = boxW - 12;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9.5);
        const addrLines: string[] = pdf.splitTextToSize(customerDetails.address || '', innerW);
        const lineH = 4.3;
        const boxH = Math.max(30, 22 + addrLines.length * lineH + 6);

        pdf.setFillColor(253, 248, 240); // #fdf8f0
        pdf.setDrawColor(254, 226, 179); // #fee2b3
        pdf.setLineWidth(0.35);
        pdf.roundedRect(MARGIN_X, y, boxW, boxH, 3, 3, 'FD');

        let by = y + 6.5;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(180, 83, 9); // #b45309
        pdf.text('BILLED TO', MARGIN_X + 6, by);

        by += 6;
        pdf.setFontSize(12.5);
        pdf.setTextColor(0, 0, 0);
        pdf.text(customerDetails.name || '', MARGIN_X + 6, by);

        by += 5;
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(9.5);
        pdf.setTextColor(68, 68, 68);
        pdf.text(`+91 ${customerDetails.phone || ''}`, MARGIN_X + 6, by);

        by += 5.5;
        addrLines.forEach(line => {
            pdf.text(line, MARGIN_X + 6, by);
            by += lineH;
        });
        pdf.text(`${customerDetails.city || ''} - ${customerDetails.pincode || ''}`, MARGIN_X + 6, by);

        // Store Info right column
        const storeX = MARGIN_X + boxW + 12;
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(7.5);
        pdf.setTextColor(153, 153, 153);
        pdf.text('STORE INFO', storeX, y + 6.5);

        pdf.setFontSize(10.5);
        pdf.setTextColor(0, 0, 0);
        pdf.text(cfg.siteName, storeX, y + 12.5);

        pdf.setFontSize(9.5);
        pdf.setTextColor(...themeRgb);
        pdf.text(`WA: ${cfg.whatsapp}`, storeX, y + 18);

        y += boxH + 12;

        // ── Products Table ───────────────────────────────────────────────────
        y = drawTableHeader(pdf, y);

        const itemTextMaxW = 58; // Keeps >=6mm safe gutter before VARIANT column (MARGIN_X + 104)

        items.forEach((item, idx) => {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(10);
            const nameLines: string[] = pdf.splitTextToSize(item.name || '', itemTextMaxW);

            const compLines: string[] = [];
            if (item.bundleComponents && item.bundleComponents.length > 0) {
                pdf.setFont('helvetica', 'normal');
                pdf.setFontSize(7.5);
                item.bundleComponents.forEach(c => {
                    const label = `- ${c.productName}${c.variantLabel ? ` (${c.variantLabel})` : ''} x${c.totalQty ?? c.qtyPerBundle}`;
                    const wrapped: string[] = pdf.splitTextToSize(label, itemTextMaxW);
                    compLines.push(...wrapped);
                });
            }

            const compLineH = 3.5;
            const compTopGap = compLines.length > 0 ? 1.8 : 0;
            const contentBlockH = nameLines.length * 4.4 + compTopGap + compLines.length * compLineH;
            const rowH = Math.max(16, 6 + contentBlockH + 4);

            if (y + rowH > BOTTOM_LIMIT - 8) {
                pdf.addPage();
                pageNum++;
                drawPageChrome(pdf, cfg.siteName);
                y = drawCompactContinuationHeader(pdf, cfg.siteName, invoiceNumber, date, themeRgb, pageNum);
                y = drawTableHeader(pdf, y);
            }

            const centerY = y + rowH / 2 + 1;

            // Row number
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(9.5);
            pdf.setTextColor(0, 0, 0);
            pdf.text(String(idx + 1), MARGIN_X + 2, centerY);

            // Thumbnail
            const thumbX = MARGIN_X + 12;
            const thumbSize = 11.5;
            const thumbY = y + (rowH - thumbSize) / 2;
            pdf.setFillColor(255, 255, 255);
            pdf.setDrawColor(254, 226, 179);
            pdf.setLineWidth(0.3);
            pdf.roundedRect(thumbX, thumbY, thumbSize, thumbSize, 1.8, 1.8, 'FD');

            const thumbImg = itemImages[idx];
            if (thumbImg) {
                pdf.addImage(thumbImg.dataUrl, thumbImg.format, thumbX + 0.4, thumbY + 0.4, thumbSize - 0.8, thumbSize - 0.8);
            }

            // Item name (+ clean bulleted bundle component lines)
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(10);
            pdf.setTextColor(0, 0, 0);
            const nameStartY = y + (rowH - contentBlockH) / 2 + 3.2;
            nameLines.forEach((line, li) => {
                pdf.text(line, thumbX + thumbSize + 4, nameStartY + li * 4.4);
            });
            if (compLines.length > 0) {
                pdf.setFont('helvetica', 'normal');
                pdf.setFontSize(7.5);
                pdf.setTextColor(85, 85, 85);
                const compStartY = nameStartY + nameLines.length * 4.4 + 1.4;
                compLines.forEach((cl, ci) => {
                    pdf.text(cl, thumbX + thumbSize + 4, compStartY + ci * compLineH);
                });
            }

            // Variant
            const variantX = MARGIN_X + 104;
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(8.5);
            if (item.size && item.color) {
                const sizeText = item.size;
                const colorText = ` / ${item.color}`;
                const totalVarW = pdf.getTextWidth(sizeText) + pdf.getTextWidth(colorText);
                const startVarX = variantX - totalVarW / 2;
                pdf.setTextColor(180, 83, 9);
                pdf.text(sizeText, startVarX, centerY);
                pdf.setTextColor(71, 85, 105);
                pdf.text(colorText, startVarX + pdf.getTextWidth(sizeText), centerY);
            } else if (item.size) {
                pdf.setTextColor(180, 83, 9);
                pdf.text(item.size, variantX, centerY, { align: 'center' });
            } else if (item.color) {
                pdf.setTextColor(71, 85, 105);
                pdf.text(item.color, variantX, centerY, { align: 'center' });
            } else {
                pdf.setTextColor(170, 170, 170);
                pdf.text('-', variantX, centerY, { align: 'center' });
            }

            // Quantity
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(9.5);
            pdf.setTextColor(0, 0, 0);
            pdf.text(String(item.quantity), MARGIN_X + 126, centerY, { align: 'center' });

            // Rate
            const rateX = MARGIN_X + 148;
            if (item.originalPrice && item.originalPrice > item.price) {
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(7.5);
                drawRichText(pdf, `${cfg.currency}${item.originalPrice}`, rateX, centerY - 2.3, {
                    align: 'center',
                    color: [239, 68, 68],
                    fontSize: 7.5,
                    strikethrough: true,
                });
                pdf.setFontSize(10.5);
                drawRichText(pdf, `${cfg.currency}${item.price}`, rateX, centerY + 2.3, {
                    align: 'center',
                    color: themeRgb,
                    fontSize: 10.5,
                });
            } else {
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(10.5);
                drawRichText(pdf, `${cfg.currency}${item.price}`, rateX, centerY, {
                    align: 'center',
                    color: themeRgb,
                    fontSize: 10.5,
                });
            }

            // Total
            const totalX = MARGIN_X + 174;
            const lineTotal = item.price * item.quantity;
            if (item.originalPrice && item.originalPrice > item.price) {
                const saved = Math.round((item.originalPrice - item.price) * item.quantity);
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(10.5);
                drawRichText(pdf, `${cfg.currency}${lineTotal}`, totalX, centerY - 1.4, {
                    align: 'center',
                    color: [0, 0, 0],
                    fontSize: 10.5,
                });
                pdf.setFontSize(7.5);
                drawRichText(pdf, `SAVE ${cfg.currency}${saved}`, totalX, centerY + 2.8, {
                    align: 'center',
                    color: [16, 185, 129],
                    fontSize: 7.5,
                });
            } else {
                pdf.setFont('helvetica', 'bold');
                pdf.setFontSize(10.5);
                drawRichText(pdf, `${cfg.currency}${lineTotal}`, totalX, centerY, {
                    align: 'center',
                    color: [0, 0, 0],
                    fontSize: 10.5,
                });
            }

            // Row divider
            pdf.setDrawColor(240, 240, 240);
            pdf.setLineWidth(0.25);
            pdf.line(MARGIN_X, y + rowH, PAGE_W - MARGIN_X, y + rowH);

            y += rowH;
        });

        // ── Summary & Footer ─────────────────────────────────────────────────
        const totalSaved = items.reduce((sum, item) => {
            if (item.originalPrice && item.originalPrice > item.price) {
                return sum + Math.round((item.originalPrice - item.price) * item.quantity);
            }
            return sum;
        }, 0);

        const neededFooterBlock = 72;
        if (y + neededFooterBlock > BOTTOM_LIMIT) {
            pdf.addPage();
            pageNum++;
            drawPageChrome(pdf, cfg.siteName);
            y = drawCompactContinuationHeader(pdf, cfg.siteName, invoiceNumber, date, themeRgb, pageNum);
        } else {
            y += 10;
        }

        const sumX = PAGE_W - MARGIN_X - 76;
        const sumRightX = PAGE_W - MARGIN_X - 3;
        const sumLeftX = sumX + 3;

        // Subtotal
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(75, 85, 99);
        pdf.text('Subtotal', sumLeftX, y);
        drawRichText(pdf, `${cfg.currency}${subtotal}`, sumRightX, y, {
            align: 'right',
            color: [0, 0, 0],
            fontSize: 10,
        });
        y += 8;

        // Product Discount Saved
        if (totalSaved > 0) {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(10);
            pdf.setTextColor(220, 38, 38);
            pdf.text('Discount Saved', sumLeftX, y);
            drawRichText(pdf, `-${cfg.currency}${totalSaved}`, sumRightX, y, {
                align: 'right',
                color: [220, 38, 38],
                fontSize: 10,
            });
            y += 8;
        }

        // Coupon
        if (discount > 0) {
            pdf.setFont('helvetica', 'bold');
            pdf.setFontSize(10);
            pdf.setTextColor(16, 185, 129);
            pdf.text(`Coupon${couponCode ? ` (${couponCode})` : ''}`, sumLeftX, y);
            drawRichText(pdf, `-${cfg.currency}${discount}`, sumRightX, y, {
                align: 'right',
                color: [16, 185, 129],
                fontSize: 10,
            });
            y += 8;
        }

        // Delivery
        const deliveryStr = typeof delivery === 'string' ? delivery : `${cfg.currency}${delivery}`;
        const isFreeDelivery = typeof delivery === 'string' && (delivery.includes('Free') || delivery.includes('0'));
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10);
        pdf.setTextColor(75, 85, 99);
        pdf.text('Delivery', sumLeftX, y);

        const deliveryColor: RGB = isFreeDelivery ? [16, 185, 129] : [0, 0, 0];
        const delLines: string[] = pdf.splitTextToSize(deliveryStr, 46);
        delLines.forEach((line, li) => {
            drawRichText(pdf, line, sumRightX, y + li * 4.5, {
                align: 'right',
                color: deliveryColor,
                fontSize: 9.5,
            });
        });
        y += Math.max(1, delLines.length) * 4.5 + 3;

        // Dashed separator
        pdf.setDrawColor(229, 231, 235);
        pdf.setLineWidth(0.3);
        pdf.setLineDashPattern([1.5, 1.5], 0);
        pdf.line(sumX, y, PAGE_W - MARGIN_X, y);
        pdf.setLineDashPattern([], 0);
        y += 5;

        // Total Amount black pill
        pdf.setFillColor(0, 0, 0);
        pdf.roundedRect(sumX, y, 76, 11.5, 3, 3, 'F');
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9.5);
        pdf.setTextColor(255, 255, 255);
        pdf.text('Total Amount', sumX + 5, y + 7.2);

        pdf.setFontSize(15);
        drawRichText(pdf, `${cfg.currency}${total}`, PAGE_W - MARGIN_X - 5, y + 7.6, {
            align: 'right',
            color: [251, 191, 36], // #fbbf24
            fontSize: 15,
        });

        // ── Footer ───────────────────────────────────────────────────────────
        const footerY = Math.min(BOTTOM_LIMIT - 8, y + 24);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(10.5);
        pdf.setTextColor(0, 0, 0);
        pdf.text('Thank you for your order!', PAGE_W / 2, footerY, { align: 'center' });

        const prefix = 'Our team will contact you soon for payment details. For queries, WhatsApp: ';
        const waText = cfg.whatsapp;
        pdf.setFontSize(8.5);
        pdf.setFont('helvetica', 'normal');
        const prefixW = pdf.getTextWidth(prefix);
        pdf.setFont('helvetica', 'bold');
        const waW = pdf.getTextWidth(waText);
        const startFooterX = (PAGE_W - (prefixW + waW)) / 2;

        pdf.setFont('helvetica', 'normal');
        pdf.setTextColor(102, 102, 102);
        pdf.text(prefix, startFooterX, footerY + 5.5);

        pdf.setFont('helvetica', 'bold');
        pdf.setTextColor(...themeRgb);
        pdf.text(waText, startFooterX + prefixW, footerY + 5.5);

        if (showDownload) {
            pdf.save(`Invoice_KK_${invoiceNumber}.pdf`);
        }

        return pdf.output('blob');
    } catch (error) {
        console.error('Failed to generate invoice:', error);
        return null;
    }
};
