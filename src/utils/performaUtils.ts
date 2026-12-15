/**
 * Extract the leading numeric value from strings like "10 Pkts", "100 pcs", "1 Box", or "250".
 */
export const parseNumericFromText = (raw?: string | number | null): number => {
  if (raw === undefined || raw === null) return 0;
  const match = String(raw).trim().match(/(\d+(?:\.\d+)?)/);
  return match ? parseFloat(match[1]) : 0;
};

/**
 * Shared line-item formula for Particular and Performa:
 *   Total Amount = Per Piece Rate * Pieces per Case * Number of Cases
 *
 * Where:
 *   - Per Piece Rate  = Rate / numeric(Rate Per), or Rate when Rate Per has no numeric quantity
 *   - Pieces per Case = numeric(Case Contents), falling back to pktPerUnit (default 1)
 *   - Number of Cases = Cases (requiredCases)
 */
export const calculatePerformaLineAmount = (
  rateVal: string | number | undefined,
  ratePerVal: string | undefined,
  caseContentsVal: string | undefined,
  casesVal: string | number | undefined,
  fallbackPktUnit?: string | number
): string => {
  const rawRate = parseFloat(String(rateVal ?? '')) || 0;
  const ratePerQty = parseNumericFromText(ratePerVal);
  const perPieceRate = ratePerQty > 0 ? rawRate / ratePerQty : rawRate;

  const caseContentsQty = parseNumericFromText(caseContentsVal);
  const fallbackPieces = parseFloat(String(fallbackPktUnit ?? '')) || 1;
  const piecesPerCase = caseContentsQty > 0 ? caseContentsQty : (fallbackPieces > 0 ? fallbackPieces : 1);

  const numberOfCases = parseFloat(String(casesVal ?? '')) || 0;
  return (perPieceRate * piecesPerCase * numberOfCases).toFixed(2);
};

/**
 * Moves cursor focus back to the product input element by its Autocomplete id after a row is added.
 */
export const focusProductInput = (inputId: string) => {
  requestAnimationFrame(() => {
    (document.getElementById(inputId) as HTMLInputElement | null)?.focus();
  });
};

/**
 * Creates a key-down handler that invokes `onSubmit` when the user presses Enter.
 */
export const onEnterKey = (onSubmit: () => void) => (e: { key: string; preventDefault: () => void }) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    onSubmit();
  }
};
