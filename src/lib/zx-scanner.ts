import { BarcodeFormat, DecodeHintType } from "@zxing/library";
import { BrowserMultiFormatReader } from "@zxing/browser";

/**
 * Builds a configured ZXing multi-format reader supporting QR codes and
 * Code 128/EAN/UPC plant barcodes.
 */
export function createDualCodeReader(): BrowserMultiFormatReader {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.QR_CODE,
    BarcodeFormat.CODE_128,
    BarcodeFormat.EAN_13,
    BarcodeFormat.EAN_8,
    BarcodeFormat.UPC_A,
    BarcodeFormat.CODE_39,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints);
}

/**
 * Decodes a QR code or barcode directly from a selected or captured image file.
 */
export async function decodeCodeFromImageFile(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const reader = createDualCodeReader();
    const result = await reader.decodeFromImageUrl(objectUrl);
    return result.getText();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
